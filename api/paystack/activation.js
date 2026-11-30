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

function parseSafeInteger(value) {
  const parsed = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(parsed) ? parsed : null;
}

async function initializeActivation(request, response, supabase, secretKey) {
  const { agentId, paymentMethod } = request.body || {};
  if (typeof agentId !== 'string' || !agentId || !['momo', 'card'].includes(paymentMethod)) {
    return response.status(400).json({ error: 'An agent account and valid payment method are required.' });
  }

  const { data: agent, error: agentError } = await supabase
    .from('agent_accounts')
    .select('id, email, is_kyc_submitted, is_activated, activation_fee_amount')
    .eq('id', agentId)
    .maybeSingle();
  if (agentError) throw agentError;
  if (!agent || !agent.is_kyc_submitted) {
    return response.status(404).json({ error: 'A registered agent account could not be found.' });
  }
  if (agent.is_activated) {
    return response.status(409).json({ error: 'This agent account is already activated.' });
  }

  const { data: paymentConfig, error: configError } = await supabase
    .from('payment_configs')
    .select('config')
    .eq('entity_type', 'super_admin')
    .maybeSingle();
  if (configError) throw configError;

  const feeAmount = Number(
    paymentConfig?.config?.agentActivationFee ??
    agent.activation_fee_amount ??
    150
  );
  const amountMinor = Math.round(feeAmount * 100);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error('The configured agent activation fee is invalid.');
  }

  const origin = getRequestOrigin(request);
  const reference = `SUSU-ACT-${randomBytes(16).toString('hex')}`;
  const transaction = await paystackRequest('/transaction/initialize', secretKey, {
    method: 'POST',
    body: JSON.stringify({
      email: agent.email,
      amount: amountMinor,
      currency: 'GHS',
      reference,
      callback_url: `${origin}/agent/activate?activation=return`,
      channels: paymentMethod === 'momo' ? ['mobile_money'] : ['card', 'bank'],
      metadata: {
        susu_activation: {
          version: 1,
          agentId: agent.id,
          amountMinor,
          currency: 'GHS'
        }
      }
    })
  });

  if (
    typeof transaction.authorization_url !== 'string' ||
    !transaction.authorization_url.startsWith('https://checkout.paystack.com/')
  ) {
    throw new Error('Paystack did not provide a valid hosted checkout address.');
  }
  return response.status(200).json({ authorizationUrl: transaction.authorization_url });
}

async function verifyActivation(request, response, supabase, secretKey) {
  const { reference } = request.body || {};
  if (typeof reference !== 'string' || !/^SUSU-ACT-[a-f0-9]{32}$/.test(reference)) {
    return response.status(400).json({ error: 'A valid activation payment reference is required.' });
  }

  const transaction = await paystackRequest(
    `/transaction/verify/${encodeURIComponent(reference)}`,
    secretKey
  );
  if (transaction.status !== 'success' || transaction.reference !== reference) {
    return response.status(409).json({ error: 'Paystack has not confirmed this activation payment.' });
  }

  const intent = parseMetadata(transaction.metadata)?.susu_activation;
  const version = parseSafeInteger(intent?.version);
  const amountMinor = parseSafeInteger(intent?.amountMinor);
  if (
    version !== 1 ||
    typeof intent?.agentId !== 'string' ||
    !intent.agentId ||
    amountMinor === null ||
    amountMinor <= 0 ||
    intent.currency !== 'GHS' ||
    transaction.amount !== amountMinor ||
    transaction.currency !== 'GHS'
  ) {
    return response.status(422).json({ error: 'The Paystack transaction does not match this activation payment.' });
  }

  const { data: agent, error: agentError } = await supabase
    .from('agent_accounts')
    .select('id, is_kyc_submitted, is_activated, activation_tx_ref')
    .eq('id', intent.agentId)
    .maybeSingle();
  if (agentError) throw agentError;
  if (!agent || !agent.is_kyc_submitted) {
    return response.status(404).json({ error: 'The registered agent account for this payment could not be found.' });
  }
  if (agent.is_activated) {
    if (agent.activation_tx_ref === reference) {
      return response.status(200).json({ agentId: agent.id, reference });
    }
    return response.status(409).json({ error: 'This agent account has already been activated.' });
  }

  const { data: updatedAgent, error: updateError } = await supabase
    .from('agent_accounts')
    .update({
      is_activated: true,
      activation_fee_amount: amountMinor / 100,
      activation_paid_at: transaction.paid_at || new Date().toISOString(),
      activation_tx_ref: reference
    })
    .eq('id', agent.id)
    .eq('is_activated', false)
    .select('id')
    .maybeSingle();
  if (updateError) throw updateError;
  if (!updatedAgent) {
    const { data: currentAgent, error: currentAgentError } = await supabase
      .from('agent_accounts')
      .select('is_activated, activation_tx_ref')
      .eq('id', agent.id)
      .maybeSingle();
    if (currentAgentError) throw currentAgentError;
    if (currentAgent?.is_activated && currentAgent.activation_tx_ref === reference) {
      return response.status(200).json({ agentId: agent.id, reference });
    }
    return response.status(409).json({ error: 'This agent account has already been activated.' });
  }

  return response.status(200).json({ agentId: agent.id, reference });
}

export default async function handlePaystackActivation(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).json({ error: 'Method not allowed.' });
  }

  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    return response.status(500).json({ error: 'Server payment processing is not configured.' });
  }

  try {
    getRequestOrigin(request);
    const supabase = getSupabase();
    if (request.body?.action === 'initialize') {
      return await initializeActivation(request, response, supabase, secretKey);
    }
    if (request.body?.action === 'verify') {
      return await verifyActivation(request, response, supabase, secretKey);
    }
    return response.status(400).json({ error: 'A valid activation action is required.' });
  } catch (error) {
    console.error('Paystack activation checkout failed:', error);
    return response.status(502).json({
      error: error instanceof Error ? error.message : 'Paystack activation could not be completed.'
    });
  }
}
