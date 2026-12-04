import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function getSupabase() {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Server payment access is not configured.');
  }
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

function getRequestOrigin(request) {
  const readHeader = value => Array.isArray(value) ? value[0] : value;
  const host = readHeader(request.headers['x-forwarded-host']) || readHeader(request.headers.host);
  const protocol = readHeader(request.headers['x-forwarded-proto']) || (host?.startsWith('localhost') ? 'http' : 'https');
  const origin = request.headers.origin;
  const parsedOrigin = origin ? new URL(origin) : null;
  if (
    !host ||
    !parsedOrigin ||
    parsedOrigin.host !== host ||
    parsedOrigin.protocol !== `${protocol}:` ||
    !['http', 'https'].includes(protocol)
  ) {
    throw new Error('Unable to verify the checkout return address.');
  }
  return parsedOrigin.origin;
}

function normalizeCurrency(currency) {
  if (currency === 'GH₵' || currency === 'GHS') return 'GHS';
  if (currency === '₦' || currency === 'NGN') return 'NGN';
  if (currency === '$' || currency === 'USD') return 'USD';
  if (currency === '£' || currency === 'GBP') return 'GBP';
  return currency;
}

function validPaymentDates(dates) {
  return Array.isArray(dates) &&
    dates.length > 0 &&
    dates.length <= 7 &&
    dates.every(date =>
      typeof date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      Number.isFinite(Date.parse(`${date}T00:00:00.000Z`)) &&
      new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) === date
    ) &&
    new Set(dates).size === dates.length;
}

async function paystackRequest(path, secretKey, options = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000);
  try {
    const result = await fetch(`https://api.paystack.co${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
        ...options.headers
      }
    });
    const payload = await result.json();
    if (!result.ok || payload?.status !== true) {
      throw new Error(payload?.message || 'Paystack could not process this request.');
    }
    return payload.data;
  } finally {
    clearTimeout(timeoutId);
  }
}

function parseMetadata(metadata) {
  if (typeof metadata === 'string') {
    try {
      return JSON.parse(metadata);
    } catch {
      return null;
    }
  }
  return metadata && typeof metadata === 'object' ? metadata : null;
}

function parseMetadataInteger(value) {
  const parsed = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function getDailyAmountMinor(slot, date) {
  const weeklyAmountMinor = Math.round(Number(slot.amount_per_week) * 100);
  const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  const mondayFirstDay = (weekday + 6) % 7;
  const baseAmountMinor = Math.floor(weeklyAmountMinor / 7);
  const extraCentCount = weeklyAmountMinor % 7;
  return baseAmountMinor + (mondayFirstDay < extraCentCount ? 1 : 0);
}

async function initializeCheckout(request, response, supabase, secretKey) {
  const { memberId, groupId, dates } = request.body || {};
  if (
    typeof memberId !== 'string' ||
    typeof groupId !== 'string' ||
    !validPaymentDates(dates)
  ) {
    return response.status(400).json({ error: 'A member, group, and one to seven unique payment dates are required.' });
  }

  const { data: member, error: memberError } = await supabase
    .from('group_members')
    .select('id, group_id, name, email, invite_status')
    .eq('id', memberId)
    .maybeSingle();
  if (memberError) throw memberError;
  if (!member || member.group_id !== groupId || member.invite_status !== 'active') {
    return response.status(404).json({ error: 'An active member in this Susu group could not be found.' });
  }

  const { data: group, error: groupError } = await supabase
    .from('susu_groups')
    .select('id, name, fixed_daily_amount, currency, status')
    .eq('id', groupId)
    .maybeSingle();
  if (groupError) throw groupError;
  if (!group || group.status !== 'active') {
    return response.status(404).json({ error: 'This Susu group is not active.' });
  }

  const requestedSlotIds = request.body?.slotIds;
  if (
    requestedSlotIds !== undefined &&
    (!Array.isArray(requestedSlotIds) ||
      requestedSlotIds.length < 1 ||
      requestedSlotIds.length > 5 ||
      requestedSlotIds.some(id => typeof id !== 'string') ||
      new Set(requestedSlotIds).size !== requestedSlotIds.length)
  ) {
    return response.status(400).json({ error: 'Select one to five valid member slots.' });
  }

  let slotQuery = supabase
    .from('member_slots')
    .select('id, amount_per_week, status')
    .eq('member_id', memberId)
    .eq('group_id', groupId)
    .neq('status', 'defaulted');
  if (requestedSlotIds) slotQuery = slotQuery.in('id', requestedSlotIds);
  const { data: slots, error: slotsError } = await slotQuery;
  if (slotsError) throw slotsError;
  if (!slots?.length || (requestedSlotIds && slots.length !== requestedSlotIds.length)) {
    return response.status(404).json({ error: 'One or more active contribution slots could not be found.' });
  }

  const { data: existingPayments, error: paymentsError } = await supabase
    .from('daily_payments')
    .select('slot_id, payment_date')
    .in('slot_id', slots.map(slot => slot.id))
    .eq('group_id', groupId)
    .eq('status', 'paid')
    .in('payment_date', dates);
  if (paymentsError) throw paymentsError;
  const paidPairs = new Set((existingPayments || []).map(payment => `${payment.slot_id}:${payment.payment_date}`));
  const contributions = slots.flatMap(slot => dates
    .filter(date => !paidPairs.has(`${slot.id}:${date}`))
    .map(date => ({ slotId: slot.id, date, amountMinor: getDailyAmountMinor(slot, date) })));
  if (!contributions.length) {
    return response.status(409).json({ error: 'All selected slot contributions are already paid. Refresh your payment page.' });
  }

  const { data: feeConfig, error: feeConfigError } = await supabase
    .from('payment_configs')
    .select('config')
    .eq('entity_type', 'super_admin')
    .maybeSingle();
  if (feeConfigError) throw feeConfigError;
  const feePercent = Number(feeConfig?.config?.globalPlatformFeePercent ?? feeConfig?.config?.commission_percent ?? 2);
  if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 100) {
    throw new Error('The platform payment fee is invalid.');
  }

  const contributionMinor = contributions.reduce((total, contribution) => total + contribution.amountMinor, 0);
  if (!Number.isSafeInteger(contributionMinor) || contributionMinor <= 0) {
    throw new Error('The selected slot contribution amount is invalid.');
  }
  const feeMinor = Math.round(contributionMinor * feePercent / 100);
  const totalMinor = contributionMinor + feeMinor;
  const currency = normalizeCurrency(group.currency);
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('The group currency is not supported by Paystack.');

  const reference = `SUSU-${randomBytes(16).toString('hex')}`;
  const origin = getRequestOrigin(request);
  const email = member.email?.trim() || 'member@susu.platform';
  const metadata = {
    susu_payment: {
      version: 2,
      memberId,
      groupId,
      contributions,
      slotIds: slots.map(slot => slot.id),
      contributionMinor,
      feeMinor,
      totalMinor,
      currency
    },
    custom_fields: [
      { display_name: 'Susu Group', variable_name: 'susu_group', value: group.name },
      { display_name: 'Member', variable_name: 'susu_member', value: member.name }
    ]
  };
  const transaction = await paystackRequest('/transaction/initialize', secretKey, {
    method: 'POST',
    body: JSON.stringify({
      email,
      amount: totalMinor,
      currency,
      reference,
      callback_url: `${origin}/payment/return`,
      metadata
    })
  });

  if (typeof transaction.authorization_url !== 'string' || !transaction.authorization_url.startsWith('https://checkout.paystack.com/')) {
    throw new Error('Paystack did not provide a valid hosted checkout address.');
  }
  return response.status(200).json({ authorizationUrl: transaction.authorization_url });
}

async function verifyCheckout(request, response, supabase, secretKey, setFailureStage) {
  const { reference } = request.body || {};
  if (typeof reference !== 'string' || !/^SUSU-[a-f0-9]{32}$/.test(reference)) {
    return response.status(400).json({ error: 'A valid payment reference is required.' });
  }

  setFailureStage('paystack_verification');
  const transaction = await paystackRequest(`/transaction/verify/${encodeURIComponent(reference)}`, secretKey);
  if (transaction.status !== 'success' || transaction.reference !== reference) {
    return response.status(409).json({ error: 'Paystack has not confirmed this payment. No contribution was marked as paid.' });
  }
  setFailureStage('metadata_validation');
  const metadata = parseMetadata(transaction.metadata);
  const rawIntent = metadata?.susu_payment;
  const intent = rawIntent && typeof rawIntent === 'object'
    ? {
        ...rawIntent,
        version: parseMetadataInteger(rawIntent.version),
        dailyAmountMinor: parseMetadataInteger(rawIntent.dailyAmountMinor),
        contributions: Array.isArray(rawIntent.contributions)
          ? rawIntent.contributions.map(contribution => ({
              ...contribution,
              amountMinor: parseMetadataInteger(contribution?.amountMinor)
            }))
          : rawIntent.contributions,
        contributionMinor: parseMetadataInteger(rawIntent.contributionMinor),
        feeMinor: parseMetadataInteger(rawIntent.feeMinor),
        totalMinor: parseMetadataInteger(rawIntent.totalMinor)
      }
    : null;
  const mismatchReasons = [];
  if (!intent || typeof intent !== 'object') {
    mismatchReasons.push('checkout_metadata_missing');
  } else {
    if (![1, 2].includes(intent.version)) mismatchReasons.push('metadata_version');
    if (typeof intent.memberId !== 'string' || typeof intent.groupId !== 'string') {
      mismatchReasons.push('metadata_member_group');
    }
    if (intent.version === 1) {
      const hasValidDates = validPaymentDates(intent.dates);
      if (!hasValidDates) mismatchReasons.push('metadata_dates');
      if (!Number.isSafeInteger(intent.dailyAmountMinor) || intent.dailyAmountMinor <= 0) {
        mismatchReasons.push('metadata_amount_fields');
      } else if (
        hasValidDates &&
        intent.totalMinor !== intent.dailyAmountMinor * intent.dates.length + intent.feeMinor
      ) {
        mismatchReasons.push('metadata_total');
      }
    } else if (
      !Array.isArray(intent.contributions) ||
      intent.contributions.length < 1 ||
      intent.contributions.length > 35 ||
      intent.contributions.some(contribution =>
        !contribution ||
        typeof contribution.slotId !== 'string' ||
        typeof contribution.date !== 'string' ||
        !validPaymentDates([contribution.date]) ||
        !Number.isSafeInteger(contribution.amountMinor) ||
        contribution.amountMinor <= 0
      ) ||
      new Set(intent.contributions.map(contribution => `${contribution.slotId}:${contribution.date}`)).size !== intent.contributions.length ||
      !Array.isArray(intent.slotIds) ||
      intent.slotIds.length < 1 ||
      intent.slotIds.length > 5 ||
      intent.slotIds.some(slotId => typeof slotId !== 'string') ||
      new Set(intent.slotIds).size !== intent.slotIds.length ||
      intent.contributions.some(contribution => !intent.slotIds.includes(contribution.slotId)) ||
      !Number.isSafeInteger(intent.contributionMinor) ||
      intent.contributionMinor <= 0
    ) {
      mismatchReasons.push('metadata_contributions');
    }
    if (!Number.isSafeInteger(intent.feeMinor) || intent.feeMinor < 0 || !Number.isSafeInteger(intent.totalMinor)) {
      mismatchReasons.push('metadata_amount_fields');
    } else if (
      intent.version === 2 &&
      intent.totalMinor !== intent.contributionMinor + intent.feeMinor
    ) {
      mismatchReasons.push('metadata_total');
    }
    if (typeof intent.currency !== 'string' || !/^[A-Z]{3}$/.test(intent.currency)) {
      mismatchReasons.push('metadata_currency');
    }
  }
  if (!mismatchReasons.length && transaction.amount !== intent.totalMinor) mismatchReasons.push('amount');
  if (!mismatchReasons.length && transaction.currency !== intent.currency) mismatchReasons.push('currency');
  if (mismatchReasons.length) {
    return response.status(422).json({
      error: 'The Paystack transaction does not match this Susu payment.',
      mismatchReasons
    });
  }

  setFailureStage('member_lookup');
  const { data: member, error: memberError } = await supabase
    .from('group_members')
    .select('id, group_id')
    .eq('id', intent.memberId)
    .maybeSingle();
  if (memberError) throw memberError;
  if (!member || member.group_id !== intent.groupId) {
    return response.status(404).json({ error: 'The member for this payment could not be found.' });
  }

  let slotIds;
  let contributions;
  if (intent.version === 2) {
    slotIds = intent.slotIds;
    const { data: slots, error: slotsError } = await supabase
      .from('member_slots')
      .select('id, amount_per_week, status')
      .eq('member_id', intent.memberId)
      .eq('group_id', intent.groupId)
      .in('id', slotIds)
      .neq('status', 'defaulted');
    if (slotsError) throw slotsError;
    if (!slots || slots.length !== slotIds.length) {
      return response.status(404).json({ error: 'One or more payment slots no longer belong to this member.' });
    }
    const slotsById = new Map(slots.map(slot => [slot.id, slot]));
    contributions = intent.contributions;
    const calculatedContributionMinor = contributions.reduce((total, contribution) => {
      const slot = slotsById.get(contribution.slotId);
      if (!slot || getDailyAmountMinor(slot, contribution.date) !== contribution.amountMinor) {
        return Number.NaN;
      }
      return total + contribution.amountMinor;
    }, 0);
    if (calculatedContributionMinor !== intent.contributionMinor) {
      return response.status(422).json({ error: 'The contribution slot amounts changed after checkout was created.' });
    }
  } else {
    const { data: legacySlots, error: legacySlotsError } = await supabase
      .from('member_slots')
      .select('id')
      .eq('member_id', intent.memberId)
      .eq('group_id', intent.groupId)
      .neq('status', 'defaulted')
      .order('created_at', { ascending: true })
      .limit(1);
    if (legacySlotsError) throw legacySlotsError;
    if (!legacySlots?.length) {
      return response.status(404).json({ error: 'The contribution slot for this payment could not be found.' });
    }
    slotIds = [legacySlots[0].id];
    contributions = intent.dates.map(date => ({
      slotId: legacySlots[0].id,
      date,
      amountMinor: intent.dailyAmountMinor
    }));
  }

  setFailureStage('existing_payment_lookup');
  const { data: existingPayments, error: existingError } = await supabase
    .from('daily_payments')
    .select('slot_id, payment_date, paystack_reference, payment_method')
    .in('slot_id', slotIds)
    .eq('group_id', intent.groupId)
    .eq('status', 'paid')
    .in('payment_date', [...new Set(contributions.map(contribution => contribution.date))]);
  if (existingError) throw existingError;
  const existingByPair = new Map((existingPayments || []).map(payment => [
    `${payment.slot_id}:${payment.payment_date}`,
    payment
  ]));
  const retryHasReferenceAnchor = (existingPayments || []).some(payment => payment.paystack_reference === reference);
  if (contributions.some(contribution => {
    const existing = existingByPair.get(`${contribution.slotId}:${contribution.date}`);
    if (!existing || existing.paystack_reference === reference) return false;
    if (existing.paystack_reference) return true;
    return existing.payment_method !== 'paystack' || !retryHasReferenceAnchor;
  })) {
    return response.status(409).json({ error: 'A selected contribution date has already been paid by another transaction. Contact support before trying again.' });
  }

  const paidAt = transaction.paid_at || new Date().toISOString();
  const platformFee = intent.feeMinor / 100;
  const rows = contributions.map((contribution, index) => ({
    id: `pay-${contribution.slotId}-${contribution.date}`,
    group_id: intent.groupId,
    member_id: intent.memberId,
    slot_id: contribution.slotId,
    payment_date: contribution.date,
    amount: contribution.amountMinor / 100,
    platform_fee: index === 0 ? platformFee : 0,
    status: 'paid',
    payment_method: 'paystack',
    paystack_reference: index === 0 ? reference : null,
    paid_at: paidAt
  }));
  setFailureStage('record_contributions');
  const { error: saveError } = await supabase
    .from('daily_payments')
    .upsert(rows, { onConflict: 'id' });
  if (saveError) {
    console.error('Paystack contribution recording failed:', saveError.code);
    return response.status(502).json({
      error: 'Paystack confirmed the payment, but the contributions could not be recorded.',
      diagnosticCode: 'record_contributions',
      databaseCode: typeof saveError.code === 'string' ? saveError.code : 'unknown'
    });
  }

  return response.status(200).json({
    paidDates: [...new Set(contributions.map(contribution => contribution.date))],
    reference,
    paidAt,
    memberId: intent.memberId,
    groupId: intent.groupId
  });
}

export default async function handlePaystackCheckout(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).json({ error: 'Method not allowed.' });
  }

  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) return response.status(500).json({ error: 'Server payment processing is not configured.' });

  let failureStage = 'request_setup';
  try {
    getRequestOrigin(request);
    const supabase = getSupabase();
    if (request.body?.action === 'initialize') {
      return await initializeCheckout(request, response, supabase, secretKey);
    }
    if (request.body?.action === 'verify') {
      return await verifyCheckout(request, response, supabase, secretKey, stage => {
        failureStage = stage;
      });
    }
    return response.status(400).json({ error: 'A valid checkout action is required.' });
  } catch (error) {
    console.error('Paystack hosted checkout failed:', error);
    return response.status(502).json({
      error: error instanceof Error ? error.message : 'Paystack checkout could not be completed.',
      diagnosticCode: failureStage
    });
  }
}
