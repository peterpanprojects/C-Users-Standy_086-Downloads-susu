import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AgentAccount, AgentPaymentConfig, AppNotification, DailyPayment, FeedPost, GroupMember, LiveSupportConfig, MemberSlot, MemberSlotDraft, SuperAdminPaymentConfig, SusuGroup } from '../types/susu';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey && !supabaseUrl.includes('your-project'));
let supabaseInstance: SupabaseClient | null = null;
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? (supabaseInstance ??= createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } }))
  : null;

export interface DatabaseState {
  group: SusuGroup | null; groups?: SusuGroup[]; members: GroupMember[]; payments: DailyPayment[];
  memberSlots: MemberSlot[];
  posts: FeedPost[]; agentAccount: AgentAccount | null; agents?: AgentAccount[];
  agentPaymentConfig: AgentPaymentConfig | null; agentPaymentConfigs?: Record<string, AgentPaymentConfig>;
  platformPaymentConfig: SuperAdminPaymentConfig | null; liveSupportConfig: LiveSupportConfig | null; notifications: AppNotification[];
  agentMessages?: any[];
}

function hasSubmittedKyc(kycData: any): boolean {
  const parsedKyc = typeof kycData === 'string'
    ? (() => {
        try { return JSON.parse(kycData); } catch { return null; }
      })()
    : kycData;
  return Boolean(
    parsedKyc?.submittedAt ||
    (parsedKyc?.fullName?.trim() && parsedKyc?.idCardNumber?.trim() && parsedKyc?.digitalAddress?.trim())
  );
}

export function mapAgentAccount(row: any): AgentAccount {
  let kycData = row.kyc_data;
  if (typeof kycData === 'string') {
    try { kycData = JSON.parse(kycData); } catch {}
  }
  return {
    id: row.id,
    firstName: row.first_name,
    surname: row.surname,
    email: row.email,
    phone: row.phone || '',
    avatarUrl: row.avatar_url || '',
    isOtpVerified: Boolean(row.is_otp_verified),
    isKycSubmitted: Boolean(row.is_kyc_submitted || hasSubmittedKyc(kycData)),
    isActivated: Boolean(row.is_activated || row.activation_paid_at || row.activation_tx_ref),
    activationFeeAmount: Number(row.activation_fee_amount || 150),
    activationPaidAt: row.activation_paid_at,
    activationTxRef: row.activation_tx_ref,
    adminApprovalStatus: row.admin_approval_status || 'none',
    adminApprovedAt: row.admin_approved_at,
    adminReviewNotes: row.admin_review_notes,
    licenseNumber: row.license_number || '',
    kycData
  };
}

let agentWriteQueue: Promise<void> = Promise.resolve();

function saveAgentAccounts(agents: AgentAccount[], userIds: Record<string, string> = {}): Promise<void> {
  const write = agentWriteQueue.then(async () => {
    if (!supabase) throw new Error('Supabase is not configured.');
    if (!agents.length) return;

    const { data: existingRows, error: fetchError } = await supabase
      .from('agent_accounts')
      .select('id, user_id, is_kyc_submitted, is_activated, activation_paid_at, activation_tx_ref, admin_approval_status, admin_approved_at, admin_review_notes, kyc_data')
      .in('id', agents.map(agent => agent.id));
    if (fetchError) throw new Error(`Failed to check existing agent data: ${fetchError.message}`);

    const existingById = new Map((existingRows || []).map((row: any) => [row.id, row]));
    const rows = agents.map(agent => {
      const existing = existingById.get(agent.id) as any;
      const existingKycSubmitted = Boolean(existing?.is_kyc_submitted || hasSubmittedKyc(existing?.kyc_data));
      const agentKycSubmitted = Boolean(agent.isKycSubmitted || hasSubmittedKyc(agent.kycData));
      const preserveExistingKyc = existingKycSubmitted && !agentKycSubmitted;
      const existingActivated = Boolean(existing?.is_activated || existing?.activation_paid_at || existing?.activation_tx_ref);
      const existingReviewStatus = ['verified', 'rejected'].includes(existing?.admin_approval_status)
        ? existing.admin_approval_status
        : null;
      const preserveExistingReview = Boolean(existingReviewStatus && agent.adminApprovalStatus !== existingReviewStatus);

      return {
        id: agent.id,
        user_id: userIds[agent.id] || existing?.user_id,
        first_name: agent.firstName,
        surname: agent.surname,
        email: agent.email,
        phone: agent.phone,
        is_otp_verified: agent.isOtpVerified,
        is_kyc_submitted: agentKycSubmitted || existingKycSubmitted,
        is_activated: Boolean(agent.isActivated || existingActivated),
        activation_fee_amount: agent.activationFeeAmount,
        activation_paid_at: agent.activationPaidAt || existing?.activation_paid_at,
        activation_tx_ref: agent.activationTxRef || existing?.activation_tx_ref,
        admin_approval_status: preserveExistingReview ? existingReviewStatus : agent.adminApprovalStatus,
        admin_approved_at: preserveExistingReview ? existing.admin_approved_at : (agent.adminApprovedAt || existing?.admin_approved_at),
        admin_review_notes: preserveExistingReview ? existing.admin_review_notes : (agent.adminReviewNotes || existing?.admin_review_notes),
        license_number: agent.licenseNumber || '',
        ...((preserveExistingKyc ? existing.kyc_data : agent.kycData || existing?.kyc_data)
          ? { kyc_data: preserveExistingKyc ? existing.kyc_data : agent.kycData || existing?.kyc_data }
          : {})
      };
    });

    const { error } = await supabase.from('agent_accounts').upsert(rows, { onConflict: 'id' });
    if (error) throw new Error(`Failed to save agent accounts: ${error.message}`);

    const submittedAgents = agents.filter(agent =>
      agent.isKycSubmitted || hasSubmittedKyc(agent.kycData)
    );
    if (submittedAgents.length) {
      const { data: savedRows, error: verifyError } = await supabase
        .from('agent_accounts')
        .select('id, is_kyc_submitted, kyc_data')
        .in('id', submittedAgents.map(agent => agent.id));
      if (verifyError) throw new Error(`KYC was sent but could not be verified in Supabase: ${verifyError.message}`);

      const savedById = new Map((savedRows || []).map((row: any) => [row.id, row]));
      for (const agent of submittedAgents) {
        const saved = savedById.get(agent.id) as any;
        if (!saved || !(saved.is_kyc_submitted || hasSubmittedKyc(saved.kyc_data))) {
          throw new Error(`Supabase did not confirm the KYC submission for ${agent.email}. Please retry and contact support if it continues.`);
        }
      }
    }
  });

  agentWriteQueue = write.then(() => undefined, () => undefined);
  return write;
}

export function validateDatabaseIntegrity(state: Partial<DatabaseState>): { valid: boolean; error?: string } {
  if (state.group && state.group.fixedDailyAmount <= 0) return { valid: false, error: 'fixedDailyAmount must be > 0' };
  return { valid: true };
}

async function requestAgentActivation(body: Record<string, string>): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch('/api/paystack/activation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message = result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
        ? result.error
        : 'Unable to complete agent activation payment.';
      throw new Error(message);
    }
    if (!result || typeof result !== 'object') {
      throw new Error('Paystack returned an invalid activation response.');
    }
    return result as Record<string, unknown>;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('Agent activation checkout timed out. Check your payment status before trying again.');
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export const DatabaseService = {
  async initializeAgentActivation(agentId: string, paymentMethod: 'momo' | 'card'): Promise<string> {
    const result = await requestAgentActivation({
      action: 'initialize',
      agentId,
      paymentMethod
    });
    if (typeof result.authorizationUrl !== 'string') {
      throw new Error('Paystack did not return a checkout address.');
    }
    const checkoutUrl = new URL(result.authorizationUrl);
    if (checkoutUrl.origin !== 'https://checkout.paystack.com') {
      throw new Error('Paystack returned an invalid checkout address.');
    }
    return checkoutUrl.toString();
  },

  async completeAgentActivation(reference: string): Promise<{ agentId: string; reference: string }> {
    const result = await requestAgentActivation({ action: 'verify', reference });
    if (typeof result.agentId !== 'string' || typeof result.reference !== 'string') {
      throw new Error('Paystack returned an invalid activation confirmation.');
    }
    return { agentId: result.agentId, reference: result.reference };
  },

  async initializePaystackRedirect(memberId: string, groupId: string, dates: string[], slotIds: string[]): Promise<string> {
    const response = await fetch('/api/paystack/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'initialize', memberId, groupId, dates, slotIds })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error || 'Unable to start Paystack checkout.');
    if (typeof result?.authorizationUrl !== 'string') {
      throw new Error('Paystack did not return a checkout address.');
    }
    const checkoutUrl = new URL(result.authorizationUrl);
    if (checkoutUrl.origin !== 'https://checkout.paystack.com') {
      throw new Error('Paystack returned an invalid checkout address.');
    }
    return checkoutUrl.toString();
  },

  async completePaystackRedirect(reference: string): Promise<{ reference: string; paidDates: string[]; paidAt: string; memberId: string; groupId: string }> {
    const response = await fetch('/api/paystack/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify', reference })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error || 'Unable to confirm this Paystack payment.');
    return result;
  },

  async loadMemberPayments(memberId: string): Promise<DailyPayment[]> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { data, error } = await supabase
      .from('daily_payments')
      .select('*')
      .eq('member_id', memberId)
      .order('payment_date', { ascending: true });
    if (error) throw new Error(`Failed to refresh member contributions: ${error.message}`);
    return (data || []).map((payment: any) => ({
      id: payment.id,
      groupId: payment.group_id,
      memberId: payment.member_id,
      slotId: payment.slot_id || undefined,
      paymentDate: payment.payment_date,
      amount: Number(payment.amount),
      platformFee: Number(payment.platform_fee || 0),
      status: payment.status,
      paymentMethod: payment.payment_method,
      paystackReference: payment.paystack_reference,
      paidAt: payment.paid_at
    }));
  },

  async loadAgents(): Promise<AgentAccount[]> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { data, error } = await supabase
      .from('agent_accounts')
      .select('*');
    if (error) throw new Error(`Failed to load agent applications: ${error.message}`);
    return (data || [])
      .sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .map(mapAgentAccount);
  },

  async submitAgentKyc(agent: AgentAccount): Promise<AgentAccount> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const write = agentWriteQueue.then(async (): Promise<AgentAccount> => {
      const { data, error } = await supabase
        .from('agent_accounts')
        .update({
          is_kyc_submitted: true,
          kyc_data: agent.kycData,
          admin_approval_status: 'pending_admin_approval',
          admin_approved_at: null,
          admin_review_notes: null,
          license_number: agent.licenseNumber || ''
        })
        .eq('id', agent.id)
        .select('*')
        .single();
      if (error) throw new Error(`Failed to save KYC submission: ${error.message}`);
      const savedAgent = mapAgentAccount(data);
      if (!savedAgent.isKycSubmitted) {
        throw new Error('Supabase did not confirm the KYC submission. Please retry.');
      }
      return savedAgent;
    });
    agentWriteQueue = write.then(() => undefined, () => undefined);
    return write;
  },

  async loadState(): Promise<DatabaseState> {
    if (supabase) {
      try {
        const [
          groupsRes,
          membersRes,
          memberSlotsRes,
          paymentsRes,
          postsRes,
          agentRes,
          paymentConfigsRes,
          liveConfigRes,
          notifsRes,
          agentMessagesRes
        ] = await Promise.all([
          supabase.from('susu_groups').select('*').order('created_at', { ascending: false }),
          supabase.from('group_members').select('*').order('position_in_rotation', { ascending: true }),
          supabase.from('member_slots').select('*').order('payout_week', { ascending: true }),
          supabase.from('daily_payments').select('*'),
          supabase.from('feed_posts').select('*').order('created_at', { ascending: false }),
          supabase.from('agent_accounts').select('id, first_name, surname, email, phone, is_otp_verified, is_kyc_submitted, is_activated, activation_fee_amount, activation_paid_at, activation_tx_ref, admin_approval_status, admin_approved_at, admin_review_notes, license_number, kyc_data, created_at').order('created_at', { ascending: false }),
          supabase.from('payment_configs').select('*'),
          supabase.from('live_support_configs').select('*').limit(1).maybeSingle(),
          supabase.from('notifications').select('*').order('created_at', { ascending: false }),
          supabase.from('agent_messages').select('*').order('created_at', { ascending: true })
        ]);

        if (memberSlotsRes.error) {
          throw new Error(`Failed to load member slots: ${memberSlotsRes.error.message}. Apply the member slots migration and retry.`);
        }

        const groupsList: SusuGroup[] = (groupsRes.data || []).map((g: any) => ({
          id: g.id, name: g.name, agentId: g.agent_id, fixedDailyAmount: Number(g.fixed_daily_amount),
          currency: g.currency, cycleStartDate: g.cycle_start_date, startDate: g.start_date || g.cycle_start_date,
          contributionFrequency: g.contribution_frequency || 'weekly',
          contributionIntervalDays: Number(g.contribution_interval_days ?? 7),
          contributionDays: g.contribution_days || [],
          payoutFrequency: g.payout_frequency || g.contribution_frequency || 'weekly',
          payoutIntervalDays: Number(g.payout_interval_days ?? g.contribution_interval_days ?? 7),
          payoutDays: g.payout_days || g.contribution_days || [],
          contributionTime: g.contribution_time || undefined,
          status: g.status, createdAt: g.created_at, paystackPublicKey: g.paystack_public_key || ''
        }));

        let platformPaymentConfig: SuperAdminPaymentConfig | null = null;
        const superAdminRow = (paymentConfigsRes.data || []).find((r: any) => r.entity_type === 'super_admin');
        if (superAdminRow?.config) {
          const cfg = superAdminRow.config as any;
          platformPaymentConfig = {
            provider: cfg.provider || 'paystack',
            paymentMode: cfg.paymentMode || cfg.environment || 'live',
            gatewayStatus: cfg.gatewayStatus || 'active',
            storeCheckoutType: cfg.storeCheckoutType || 'Direct online payments',
            publicKey: cfg.publicKey || cfg.masterPublicKey || '',
            enableDirectStoreProcessing: cfg.enableDirectStoreProcessing ?? true,
            minResellerTopUp: cfg.minResellerTopUp ?? 10,
            activeGateway: cfg.provider || 'paystack',
            environment: cfg.environment || (cfg.paymentMode as any) || 'live',
            masterPublicKey: cfg.masterPublicKey || cfg.publicKey || '',
            webhookUrl: cfg.webhookUrl || '',
            enableMultiGatewayFallback: false,
            fallbackGateway: 'none',
            globalPlatformFeePercent: cfg.globalPlatformFeePercent ?? cfg.commission_percent ?? 2,
            minTransactionFee: 0.5,
            agentActivationFee: cfg.agentActivationFee || 150,
            platformTreasuryAccount: cfg.platformTreasuryAccount || '',
            settlementMode: 'automatic_cron',
            payoutDisbursementMethod: 'paystack_transfers',
            emergencyPayoutFreeze: false,
            supportedCurrencies: ['GH₵', '₦', '$', '£'],
            baseCurrency: 'GH₵',
            maxDailyTransactionLimit: 10000,
            maxPoolKycThreshold: 50000,
            enforceHmacSignatures: true,
            webhookIpWhitelist: ''
          } as SuperAdminPaymentConfig;
        }

        let agentPaymentConfigs: Record<string, AgentPaymentConfig> = {};
        let agentPaymentConfig: AgentPaymentConfig | null = null;
        (paymentConfigsRes.data || []).forEach((r: any) => {
          if (r.config && typeof r.entity_type === 'string' && r.entity_type.startsWith('agent_')) {
            const agentIdFromRow = r.entity_id || r.entity_type.replace('agent_', '');
            const cfg = r.config as any;
            const parsed = {
              momoNumber: cfg.momoNumber || cfg.momo_number || '',
              momoName: cfg.momoName || cfg.momoAccountName || cfg.momo_name || '',
              momoAccountName: cfg.momoAccountName || cfg.momoName || cfg.momo_name || '',
              subaccountCode: cfg.subaccountCode || cfg.subaccount_code || cfg.subaccount || '',
              isConnected: Boolean(cfg.subaccountCode || cfg.subaccount_code || cfg.subaccount || cfg.momoNumber),
              provider: cfg.provider || 'paystack',
              payoutMethod: cfg.payoutMethod || 'momo',
              momoProvider: cfg.momoProvider || 'MTN',
              bankName: cfg.bankName || '',
              bankAccountNumber: cfg.bankAccountNumber || '',
              bankAccountName: cfg.bankAccountName || '',
              allowPaystackOnline: cfg.allowPaystackOnline ?? true,
              agentCommissionPercent: cfg.agentCommissionPercent ?? 1.5,
              dailyCutoffTime: cfg.dailyCutoffTime || '',
            } as unknown as AgentPaymentConfig;
            agentPaymentConfigs[agentIdFromRow] = parsed;
          }
        });

        if (!agentPaymentConfig) {
          const vals = Object.values(agentPaymentConfigs);
          if (vals.length === 1) agentPaymentConfig = vals[0] as AgentPaymentConfig;
        }

        const mappedMembers: GroupMember[] = (membersRes.data || []).map((m: any) => ({
          id: m.id,
          groupId: m.group_id,
          userId: m.user_id,
          name: m.name,
          email: m.email,
          phone: m.phone,
          avatarUrl: m.avatar_url || '',
          inviteStatus: m.invite_status,
          inviteToken: m.invite_token,
          uniqueCode: m.unique_code,
          joinedAt: m.joined_at,
          positionInRotation: m.position_in_rotation,
          reliabilityScore: m.reliability_score,
          slotLocked: m.slot_locked ?? (m.invite_status === 'active')
        }));
        const mappedMemberSlots: MemberSlot[] = (memberSlotsRes.data || []).map((slot: any) => ({
          id: slot.id,
          memberId: slot.member_id,
          groupId: slot.group_id,
          slotName: slot.slot_name,
          amountPerCycle: Number(slot.amount_per_cycle ?? slot.amount_per_week),
          payoutCycleNumber: Number(slot.payout_cycle_number ?? slot.payout_week),
          amountPerWeek: Number(slot.amount_per_cycle ?? slot.amount_per_week),
          payoutWeek: Number(slot.payout_cycle_number ?? slot.payout_week),
          status: slot.status,
          createdAt: slot.created_at
        }));

        return {
          group: groupsList[0] || null,
          groups: groupsList,
          members: mappedMembers,
          memberSlots: mappedMemberSlots,
          payments: (paymentsRes.data || []).map((p: any) => ({ id: p.id, groupId: p.group_id, memberId: p.member_id, slotId: p.slot_id || undefined, paymentDate: p.payment_date, amount: Number(p.amount), platformFee: Number(p.platform_fee || 0), status: p.status, paymentMethod: p.payment_method, paystackReference: p.paystack_reference, paidAt: p.paid_at })),
          posts: (postsRes.data || []).map((post: any) => ({
            id: post.id,
            authorName: post.author_name,
            authorRole: post.author_role,
            title: post.title,
            body: post.body,
            publishedAt: post.published_at,
            visibility: post.visibility,
            likesCount: post.likes_count,
            pinned: Boolean(post.pinned)
          })),
          agents: (agentRes.data || []).map(mapAgentAccount),
          agentAccount: null,
          agentPaymentConfig: agentPaymentConfig,
          agentPaymentConfigs: agentPaymentConfigs,
          platformPaymentConfig,
          liveSupportConfig: liveConfigRes.data ? ({
            provider: liveConfigRes.data.provider || 'rezolv',
            enabled: liveConfigRes.data.enabled,
            apiKey: liveConfigRes.data.api_key || '',
            welcomeMessage: liveConfigRes.data.welcome_message || '',
            autoReply: liveConfigRes.data.auto_reply
          } as LiveSupportConfig) : null,
          notifications: (notifsRes.data as any) || [],
          agentMessages: (agentMessagesRes.data || []).map((message: any) => ({
            id: message.id,
            agentId: message.agent_id,
            groupId: message.group_id,
            memberId: message.member_id,
            senderRole: 'agent',
            message: message.message,
            createdAt: message.created_at,
            read: Boolean(message.read)
          })),
        } as any;
      } catch (err) {
        console.error('Supabase load failed:', err);
        throw err instanceof Error ? err : new Error('Failed to load Susu data from Supabase.');
      }
    }
    return { group: null, groups: [], members: [], memberSlots: [], payments: [], posts: [], agentAccount: null, agents: [], agentPaymentConfig: null, platformPaymentConfig: null, liveSupportConfig: null, notifications: [] };
  },

  async savePlatformPaymentConfig(config: SuperAdminPaymentConfig): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const publicConfig = {
      ...config,
      publicKey: config.masterPublicKey || config.publicKey || '',
      masterPublicKey: config.masterPublicKey || config.publicKey || ''
    };
    const { error } = await supabase
      .from('payment_configs')
      .upsert({ entity_type: 'super_admin', config: publicConfig }, { onConflict: 'entity_type' });
    if (error) throw new Error(`Failed to save payment configuration: ${error.message}`);
  },

  async savePayments(payments: DailyPayment[]): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');
    if (!payments.length) return;
    const { error } = await supabase.from('daily_payments').upsert(payments.map(payment => ({
      id: payment.id,
      group_id: payment.groupId,
      member_id: payment.memberId,
      slot_id: payment.slotId || null,
      payment_date: payment.paymentDate,
      amount: payment.amount,
      platform_fee: payment.platformFee || 0,
      status: payment.status,
      payment_method: payment.paymentMethod,
      paystack_reference: payment.paystackReference || null,
      paid_at: payment.paidAt || null
    })), { onConflict: 'id' });
    if (error) throw new Error(`Failed to save payment: ${error.message}`);
  },

  async getAgentKyc(agentId: string) {
    if (!supabase) return null;
    const { data } = await supabase.from('agent_accounts').select('kyc_data').eq('id', agentId).maybeSingle();
    return (data as any)?.kyc_data || null;
  },

  async getAgentAccount(agentId: string): Promise<AgentAccount> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { data, error } = await supabase
      .from('agent_accounts')
      .select('*')
      .eq('id', agentId)
      .single();
    if (error) throw new Error(`Failed to load agent account: ${error.message}`);
    return mapAgentAccount(data);
  },

  async setAgentKycReview(
    agentId: string,
    status: 'verified' | 'rejected',
    notes: string
  ): Promise<AgentAccount> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const write = agentWriteQueue.then(async (): Promise<AgentAccount> => {
      const { data: currentRow, error: fetchError } = await supabase
        .from('agent_accounts')
        .select('*')
        .eq('id', agentId)
        .single();
      if (fetchError) throw new Error(`Failed to load agent account: ${fetchError.message}`);
      const agent = mapAgentAccount(currentRow);
      if (!agent.isKycSubmitted) throw new Error('This agent has not submitted KYC yet.');

      const licenseNumber = status === 'verified'
        ? agent.licenseNumber && !agent.licenseNumber.includes('Pending')
          ? agent.licenseNumber
          : `SUSU-AGT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`
        : agent.licenseNumber || '';
      const { data, error } = await supabase
        .from('agent_accounts')
        .update({
          is_kyc_submitted: true,
          admin_approval_status: status,
          admin_approved_at: status === 'verified' ? new Date().toISOString() : null,
          admin_review_notes: notes,
          license_number: licenseNumber
        })
        .eq('id', agentId)
        .select('*')
        .single();
      if (error) throw new Error(`Failed to save KYC ${status} decision: ${error.message}`);
      return mapAgentAccount(data);
    });
    agentWriteQueue = write.then(() => undefined, () => undefined);
    return write;
  },

  async saveAgentAccount(agent: AgentAccount, userId?: string): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');
    await saveAgentAccounts([agent], userId ? { [agent.id]: userId } : {});
  },

  async persistState(state: DatabaseState): Promise<void> {
    const integrity = validateDatabaseIntegrity(state);
    if (!integrity.valid) throw new Error(integrity.error);
    if (!supabase) return;
    try {
      if (state.groups?.length) {
        const { error } = await supabase.from('susu_groups').upsert(state.groups.map(g => ({
          id: g.id,
          name: g.name,
          agent_id: g.agentId,
          fixed_daily_amount: g.fixedDailyAmount,
          currency: g.currency,
          cycle_start_date: g.cycleStartDate,
          start_date: g.startDate || g.cycleStartDate,
          contribution_frequency: g.contributionFrequency || 'weekly',
          contribution_interval_days: g.contributionIntervalDays ?? 7,
          contribution_days: g.contributionDays || [],
          payout_frequency: g.payoutFrequency || g.contributionFrequency || 'weekly',
          payout_interval_days: g.payoutIntervalDays ?? g.contributionIntervalDays ?? 7,
          payout_days: g.payoutDays || g.contributionDays || [],
          contribution_time: g.contributionTime || null,
          status: g.status,
          paystack_public_key: (g as any).paystackPublicKey || ''
        })), { onConflict: 'id' });
        if (error) throw new Error(`Failed to sync groups (${error.code || 'Supabase'}): ${error.message}`);
      }
      if (state.agents?.length) {
        await saveAgentAccounts(state.agents);
      }
      if (state.members?.length) {
        const { error } = await supabase.from('group_members').upsert(state.members.map(m => ({
          id: m.id,
          group_id: m.groupId,
          user_id: m.userId,
          name: m.name,
          email: m.email,
          phone: m.phone,
          invite_status: m.inviteStatus,
          invite_token: m.inviteToken,
          unique_code: m.uniqueCode,
          joined_at: m.joinedAt,
          position_in_rotation: m.positionInRotation,
          reliability_score: (m as any).reliabilityScore || 100
        })), { onConflict: 'id' });
        if (error) throw new Error(`Failed to sync members (${error.code || 'Supabase'}): ${error.message}`);
      }
      if (state.payments?.length) {
        const { error } = await supabase.from('daily_payments').upsert(state.payments.map(p => ({
          id: p.id,
          group_id: p.groupId,
          member_id: p.memberId,
          slot_id: p.slotId || null,
          payment_date: p.paymentDate,
          amount: p.amount,
          platform_fee: p.platformFee || 0,
          status: p.status,
          payment_method: p.paymentMethod,
          paystack_reference: p.paystackReference,
          paid_at: p.paidAt
        })), { onConflict: 'id' });
        if (error) throw new Error(`Failed to sync payments (${error.code || 'Supabase'}): ${error.message}`);
      }
      if (state.posts?.length) await supabase.from('feed_posts').upsert(state.posts.map(post => ({
        id: post.id,
        group_id: null,
        author_name: post.authorName,
        author_role: post.authorRole,
        title: post.title,
        body: post.body,
        published_at: post.publishedAt,
        visibility: post.visibility,
        likes_count: post.likesCount
      })), { onConflict: 'id' });

      if (state.liveSupportConfig) {
        const existing = await supabase.from('live_support_configs').select('id').limit(1).maybeSingle();
        if (existing.error) throw new Error(`Failed to load live support config (${existing.error.code || 'Supabase'}): ${existing.error.message}`);
        const { error } = await supabase.from('live_support_configs').upsert({
          ...(existing.data?.id ? { id: existing.data.id } : {}),
          provider: (state.liveSupportConfig as any).provider || 'rezolv',
          enabled: (state.liveSupportConfig as any).enabled ?? true,
          api_key: (state.liveSupportConfig as any).apiKey || '',
          welcome_message: (state.liveSupportConfig as any).welcomeMessage || '',
          auto_reply: (state.liveSupportConfig as any).autoReply ?? true
        }, { onConflict: 'id' });
        if (error) throw new Error(`Failed to sync live support config (${error.code || 'Supabase'}): ${error.message}`);
      }

      if (state.agentMessages?.length) await supabase.from('agent_messages').upsert(state.agentMessages.map((message: any) => ({
        id: message.id,
        agent_id: message.agentId,
        group_id: message.groupId,
        member_id: message.memberId,
        message: message.message,
        read: Boolean(message.read),
        created_at: message.createdAt
      })), { onConflict: 'id' });

      if (state.platformPaymentConfig) {
        const cfg = state.platformPaymentConfig as any;
        await supabase.from('payment_configs').upsert({
          entity_type: 'super_admin',
          config: {
            provider: cfg.provider,
            paymentMode: cfg.paymentMode,
            gatewayStatus: cfg.gatewayStatus,
            publicKey: cfg.masterPublicKey || cfg.publicKey,
            masterPublicKey: cfg.masterPublicKey || cfg.publicKey,
            environment: cfg.environment,
            platformTreasuryAccount: cfg.platformTreasuryAccount,
            globalPlatformFeePercent: cfg.globalPlatformFeePercent,
            agentActivationFee: cfg.agentActivationFee
          }
        }, { onConflict: 'entity_type' });
      }

      const buildAgentConfig = (cfg: any) => ({
        momoNumber: cfg.momoNumber || '',
        momoName: cfg.momoName || cfg.momoAccountName || '',
        momoAccountName: cfg.momoAccountName || cfg.momoName || '',
        subaccountCode: cfg.subaccountCode || cfg.subaccount || '',
        payoutMethod: cfg.payoutMethod || 'momo',
        momoProvider: cfg.momoProvider || 'MTN',
        bankName: cfg.bankName || '',
        bankAccountNumber: cfg.bankAccountNumber || '',
        bankAccountName: cfg.bankAccountName || '',
        allowPaystackOnline: cfg.allowPaystackOnline ?? true,
        agentCommissionPercent: cfg.agentCommissionPercent ?? 1.5,
        dailyCutoffTime: cfg.dailyCutoffTime || '',
        provider: 'paystack',
        isConnected: true,
      });

      if (state.agentPaymentConfigs) {
        for (const [agentId, cfg] of Object.entries(state.agentPaymentConfigs)) {
          if (!agentId) continue;
          const { error } = await supabase.from('payment_configs').upsert({
            entity_type: `agent_${agentId}`,
            config: buildAgentConfig(cfg as any)
          }, { onConflict: 'entity_type' });
          if (error) console.warn('Save agentPaymentConfigs failed:', error.message);
        }
      }

      const agentIdToSave = state.agentAccount?.id || (state.agents?.[0] as any)?.id || '';
      let resolvedId = agentIdToSave;
      if (resolvedId && resolvedId.includes('@')) {
        const found = (state.agents || []).find((a: any) => a.email?.toLowerCase() === resolvedId.toLowerCase());
        if (found) resolvedId = found.id;
      }
      if (state.agentPaymentConfig && resolvedId && !resolvedId.includes('@')) {
        const { error } = await supabase.from('payment_configs').upsert({
          entity_type: `agent_${resolvedId}`,
          config: buildAgentConfig(state.agentPaymentConfig as any)
        }, { onConflict: 'entity_type' });
        if (error) console.warn('Save agentPaymentConfig failed:', error.message);
      }
    } catch (err) { console.error('Supabase state sync failed:', err); }
  },

  async createGroup(newGroup: SusuGroup): Promise<void> {
    if (!supabase) throw new Error('Supabase not configured');
    const currentAgentId = newGroup.agentId || '';
    if (currentAgentId.includes('@')) throw new Error('Agent ID is email, not UUID. Login again.');
    const { error } = await supabase.from('susu_groups').insert({
      id: newGroup.id,
      name: newGroup.name,
      agent_id: currentAgentId || null,
      fixed_daily_amount: newGroup.fixedDailyAmount,
      currency: newGroup.currency,
      cycle_start_date: newGroup.cycleStartDate,
      start_date: newGroup.startDate || newGroup.cycleStartDate,
      contribution_frequency: newGroup.contributionFrequency || 'weekly',
      contribution_interval_days: newGroup.contributionIntervalDays ?? 7,
      contribution_days: newGroup.contributionDays || [],
      payout_frequency: newGroup.payoutFrequency || newGroup.contributionFrequency || 'weekly',
      payout_interval_days: newGroup.payoutIntervalDays ?? newGroup.contributionIntervalDays ?? 7,
      payout_days: newGroup.payoutDays || newGroup.contributionDays || [],
      contribution_time: newGroup.contributionTime || null,
      status: newGroup.status,
      paystack_public_key: (newGroup as any).paystackPublicKey || ''
    });
    if (error) throw error;
  },

  async addMember(member: GroupMember): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.from('group_members').insert({
      id: member.id,
      group_id: member.groupId,
      user_id: member.userId || member.id,
      name: member.name,
      email: member.email || '',
      phone: member.phone || '',
      invite_status: member.inviteStatus || 'active',
      invite_token: member.inviteToken || null,
      unique_code: member.uniqueCode || null,
      joined_at: member.joinedAt || new Date().toISOString(),
      position_in_rotation: member.positionInRotation ?? 0,
      reliability_score: (member as any).reliabilityScore ?? 100,
    });
    if (error) {
      console.error('addMember failed:', error);
      throw error;
    }
  },
  async addMemberSlots(memberId: string, groupId: string, slots: MemberSlotDraft[]): Promise<MemberSlot[]> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const rows = slots.map((slot) => ({
      member_id: memberId,
      group_id: groupId,
      slot_name: slot.slotName.trim(),
      amount_per_cycle: slot.amountPerCycle,
      payout_cycle_number: slot.payoutCycleNumber,
      amount_per_week: slot.amountPerCycle,
      payout_week: slot.payoutCycleNumber,
      status: 'active'
    }));
    const { data, error } = await supabase.from('member_slots').insert(rows).select('*');
    if (error) throw new Error(`Failed to save member slots: ${error.message}`);
    if (!data || data.length !== rows.length) {
      throw new Error('Supabase did not confirm every requested member slot.');
    }
    return (data || []).map((slot: any) => ({
      id: slot.id,
      memberId: slot.member_id,
      groupId: slot.group_id,
      slotName: slot.slot_name,
      amountPerCycle: Number(slot.amount_per_cycle ?? slot.amount_per_week),
      payoutCycleNumber: Number(slot.payout_cycle_number ?? slot.payout_week),
      amountPerWeek: Number(slot.amount_per_cycle ?? slot.amount_per_week),
      payoutWeek: Number(slot.payout_cycle_number ?? slot.payout_week),
      status: slot.status,
      createdAt: slot.created_at
    }));
  },
  async updateMemberSlotStatus(slotId: string, status: MemberSlot['status']): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.from('member_slots').update({ status }).eq('id', slotId);
    if (error) throw new Error(`Failed to update payout slot: ${error.message}`);
  },
  async updateMemberSlotPayoutCycle(slotId: string, groupId: string, memberId: string, cycleNumber: number): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { data, error } = await supabase
      .from('member_slots')
      .update({ payout_cycle_number: cycleNumber, payout_week: cycleNumber })
      .eq('id', slotId)
      .eq('group_id', groupId)
      .eq('member_id', memberId)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(`Failed to update payout cycle: ${error.message}`);
    if (!data) throw new Error('The selected payout slot could not be found. Refresh the invitation and try again.');
  },
  async deleteMember(memberId: string): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.from('group_members').delete().eq('id', memberId);
    if (error) throw new Error(`Failed to remove incomplete member record: ${error.message}`);
  },
  async deleteAgent(agentId: string): Promise<void> { if (supabase) await supabase.from('agent_accounts').delete().eq('id', agentId); },
  async deleteGroup(groupId: string): Promise<void> { if (supabase) { await supabase.from('susu_groups').delete().eq('id', groupId); await supabase.from('group_members').delete().eq('group_id', groupId); } },
  async purgeDatabase(): Promise<void> {
    if (supabase) {
      try {
        await supabase.from('daily_payments').delete().neq('id', '_never_matches_');
        await supabase.from('group_members').delete().neq('id', '_never_matches_');
        await supabase.from('susu_groups').delete().neq('id', '_never_matches_');
        await supabase.from('agent_accounts').delete().neq('id', '_never_matches_');
      } catch (err) { console.error('Supabase purge failed:', err); }
    }
  }
};