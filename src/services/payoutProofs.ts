import {
  PayoutDisbursement,
  PayoutProofReviewStatus,
  PayoutScheduleWeek,
  SusuGroup
} from '../types/susu';
import { supabase } from './db';

export const PAYOUT_PROOF_BUCKET = 'payout-proofs';
export const MAX_PAYOUT_PROOF_SIZE = 10 * 1024 * 1024;
const ALLOWED_PROOF_TYPES = new Set(['image/jpeg', 'image/png', 'application/pdf']);

function mapPayoutDisbursement(row: any): PayoutDisbursement {
  return {
    id: row.id,
    groupId: row.group_id,
    agentId: row.agent_id,
    memberId: row.member_id,
    slotId: row.slot_id,
    payoutCycleNumber: Number(row.payout_cycle_number),
    dueDate: row.payout_due_date,
    currency: row.currency,
    poolAmount: Number(row.pool_amount),
    transferAmount: Number(row.transfer_amount),
    status: row.status,
    agentProofPath: row.agent_proof_path || row.proof_path || undefined,
    agentProofFileName: row.agent_proof_file_name || undefined,
    agentProofUploadedAt: row.agent_proof_uploaded_at || undefined,
    agentProofReviewStatus: row.agent_proof_review_status,
    agentProofReviewNote: row.agent_proof_review_note || undefined,
    agentProofReviewedAt: row.agent_proof_reviewed_at || undefined,
    memberProofPath: row.member_proof_path || undefined,
    memberProofFileName: row.member_proof_file_name || undefined,
    memberProofUploadedAt: row.member_proof_uploaded_at || undefined,
    memberProofReviewStatus: row.member_proof_review_status,
    memberProofReviewNote: row.member_proof_review_note || undefined,
    memberProofReviewedAt: row.member_proof_reviewed_at || undefined,
    agentSentAt: row.agent_sent_at || undefined,
    memberResponse: row.member_response || undefined,
    memberRespondedAt: row.member_responded_at || undefined
  };
}

async function ensurePayoutDisbursement(
  slot: PayoutScheduleWeek,
  group: SusuGroup,
  agentId: string
): Promise<PayoutDisbursement> {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!slot.slotId || !slot.memberId || !slot.payoutCycleNumber || !slot.dueDate) {
    throw new Error('This payout slot is missing required schedule details.');
  }
  if (!agentId) throw new Error('The active agent account could not be identified.');

  const { data: existing, error: loadError } = await supabase
    .from('payout_disbursements')
    .select('*')
    .eq('slot_id', slot.slotId)
    .maybeSingle();
  if (loadError) throw new Error(`Could not load payout verification record: ${loadError.message}`);
  if (existing) return mapPayoutDisbursement(existing);

  const { data, error } = await supabase
    .from('payout_disbursements')
    .insert({
      id: crypto.randomUUID(),
      group_id: group.id,
      slot_id: slot.slotId,
      member_id: slot.memberId,
      agent_id: agentId,
      week_number: slot.weekNumber,
      week_start_date: slot.weekStartDate,
      week_end_date: slot.weekEndDate,
      payout_cycle_number: slot.payoutCycleNumber,
      payout_due_date: slot.dueDate,
      currency: group.currency,
      pool_amount: slot.expectedPoolAmount,
      transfer_amount: slot.expectedPoolAmount,
      status: 'awaiting_agent'
    })
    .select('*')
    .single();
  if (error) {
    if (error.code === '23505') {
      const { data: racedRecord, error: racedLoadError } = await supabase
        .from('payout_disbursements')
        .select('*')
        .eq('slot_id', slot.slotId)
        .single();
      if (!racedLoadError && racedRecord) return mapPayoutDisbursement(racedRecord);
    }
    throw new Error(`Could not create payout verification record: ${error.message}`);
  }
  return mapPayoutDisbursement(data);
}

async function getAuthenticatedAgentId(): Promise<string> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify the signed-in agent: ${authError.message}`);
  if (!user) throw new Error('Sign in with your agent account before uploading payout proof.');

  const { data: agent, error: agentError } = await supabase
    .from('agent_accounts')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (agentError) throw new Error(`Could not match your login to an agent profile: ${agentError.message}`);
  if (!agent) throw new Error('Your signed-in account is not linked to an agent profile. Contact the Super Admin.');
  return agent.id;
}

async function savePayoutRecord(
  recordId: string,
  updates: Record<string, unknown>
): Promise<PayoutDisbursement> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('payout_disbursements')
    .update(updates)
    .eq('id', recordId)
    .select('*')
    .single();
  if (error) throw new Error(`Could not save payout verification details: ${error.message}`);
  return mapPayoutDisbursement(data);
}

export async function loadPayoutDisbursement(slotId: string, memberCode?: string): Promise<PayoutDisbursement | null> {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (memberCode) {
    const { data, error } = await supabase.rpc('get_member_payout_disbursement', {
      p_slot_id: slotId,
      p_member_code: memberCode
    });
    if (error) throw new Error(`Could not load payout verification record: ${error.message}`);
    const row = Array.isArray(data) ? data[0] : data;
    return row ? mapPayoutDisbursement(row) : null;
  }
  const { data, error } = await supabase
    .from('payout_disbursements')
    .select('*')
    .eq('slot_id', slotId)
    .maybeSingle();
  if (error) throw new Error(`Could not load payout verification record: ${error.message}`);
  return data ? mapPayoutDisbursement(data) : null;
}

export async function loadPayoutDisbursements(): Promise<PayoutDisbursement[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('payout_disbursements')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw new Error(`Could not load payout proofs: ${error.message}`);
  return (data || []).map(mapPayoutDisbursement);
}

export async function uploadPayoutProof(
  slot: PayoutScheduleWeek,
  group: SusuGroup,
  agentId: string,
  uploader: 'agent' | 'member',
  file: File,
  memberResponse?: 'received' | 'not_received',
  memberCode?: string
): Promise<PayoutDisbursement> {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!ALLOWED_PROOF_TYPES.has(file.type)) throw new Error('Upload a JPG, PNG, or PDF receipt.');
  if (file.size <= 0 || file.size > MAX_PAYOUT_PROOF_SIZE) throw new Error('The receipt must be smaller than 10 MB.');
  if (uploader === 'member' && !memberResponse) throw new Error('Choose whether you received the payout before uploading proof.');

  const verifiedAgentId = uploader === 'agent' ? await getAuthenticatedAgentId() : agentId;
  if (uploader === 'member' && !memberCode) throw new Error('Your member login code is missing. Sign in again and retry.');
  const record = uploader === 'agent'
    ? await ensurePayoutDisbursement(slot, group, verifiedAgentId)
    : await loadPayoutDisbursement(slot.slotId || '', memberCode);
  if (!record) throw new Error('The agent has not submitted this payout yet. Contact your agent.');
  if (uploader === 'agent' && record.agentId !== verifiedAgentId) {
    throw new Error('This payout record is assigned to a different agent account. Ask the Super Admin to correct the payout assignment.');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'receipt';
  const objectPath = `${record.id}/${uploader}/${crypto.randomUUID()}-${safeName}`;
  const { error: uploadError } = await supabase.storage
    .from(PAYOUT_PROOF_BUCKET)
    .upload(objectPath, file, { contentType: file.type, upsert: false });
  if (uploadError) throw new Error(`Could not upload receipt: ${uploadError.message}`);

  const uploadedAt = new Date().toISOString();
  const proofUpdates = uploader === 'agent'
    ? {
        proof_path: objectPath,
        status: 'sent_to_member'
      }
    : {
        member_proof_path: objectPath,
        member_proof_file_name: file.name,
        member_proof_uploaded_at: uploadedAt,
        member_proof_review_status: 'pending',
        member_proof_review_note: null,
        member_proof_reviewed_at: null,
        member_proof_reviewed_by: null,
        member_response: memberResponse,
        member_responded_at: uploadedAt,
        status: memberResponse === 'received' ? 'member_received' : 'member_disputed'
      };

  try {
    if (uploader === 'member') {
      const { data, error } = await supabase.rpc('submit_member_payout_response', {
        p_payout_id: record.id,
        p_member_code: memberCode,
        p_response: memberResponse,
        p_proof_path: objectPath,
        p_proof_file_name: file.name
      });
      if (error) throw new Error(`Could not submit member payout proof: ${error.message}`);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) throw new Error('Supabase did not confirm the member proof submission.');
      return mapPayoutDisbursement(row);
    }
    return await savePayoutRecord(record.id, proofUpdates);
  } catch (error) {
    const { error: removeError } = await supabase.storage.from(PAYOUT_PROOF_BUCKET).remove([objectPath]);
    if (removeError) console.error('Unable to remove an unlinked payout proof:', removeError.message);
    throw error;
  }
}

export async function submitPayoutResponse(
  slot: PayoutScheduleWeek,
  group: SusuGroup,
  agentId: string,
  response: 'received' | 'not_received',
  memberCode: string
): Promise<PayoutDisbursement> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const record = await loadPayoutDisbursement(slot.slotId || '', memberCode);
  if (!record) throw new Error('The agent has not submitted this payout yet. Contact your agent.');
  const { data, error } = await supabase.rpc('submit_member_payout_response', {
    p_payout_id: record.id,
    p_member_code: memberCode,
    p_response: response
  });
  if (error) throw new Error(`Could not save your payout response: ${error.message}`);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Supabase did not confirm your payout response.');
  return mapPayoutDisbursement(row);
}

export async function createPayoutProofUrl(path: string): Promise<string> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.storage.from(PAYOUT_PROOF_BUCKET).createSignedUrl(path, 60 * 60);
  if (error) throw new Error(`Could not open payout proof: ${error.message}`);
  return data.signedUrl;
}

export async function reviewPayoutProof(
  disbursementId: string,
  uploader: 'agent' | 'member',
  status: Exclude<PayoutProofReviewStatus, 'not_submitted' | 'pending'>,
  note: string,
  reviewedBy: string
): Promise<PayoutDisbursement> {
  const prefix = uploader === 'agent' ? 'agent' : 'member';
  const reviewedAt = new Date().toISOString();
  return savePayoutRecord(disbursementId, {
    [`${prefix}_proof_review_status`]: status,
    [`${prefix}_proof_review_note`]: note.trim() || null,
    [`${prefix}_proof_reviewed_at`]: reviewedAt,
    [`${prefix}_proof_reviewed_by`]: reviewedBy
  });
}
