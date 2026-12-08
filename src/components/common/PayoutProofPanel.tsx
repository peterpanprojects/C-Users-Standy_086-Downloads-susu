import React, { useEffect, useState } from 'react';
import { CheckCircle2, FileCheck2, FileImage, Upload } from 'lucide-react';
import { PayoutDisbursement, PayoutProofReviewStatus, PayoutScheduleWeek, SusuGroup } from '../../types/susu';
import {
  createPayoutProofUrl,
  loadPayoutDisbursement,
  submitPayoutResponse,
  uploadPayoutProof
} from '../../services/payoutProofs';

interface PayoutProofPanelProps {
  role: 'agent' | 'member';
  slot: PayoutScheduleWeek;
  group: SusuGroup;
  agentId: string;
  memberCode?: string;
  onBeforeAgentUpload?: () => boolean;
  onAgentProofSaved?: () => Promise<void>;
}

function ReviewStatus({ status }: { status?: PayoutProofReviewStatus }) {
  if (!status || status === 'not_submitted') return <span style={{ color: 'var(--color-slate-500)' }}>Not submitted</span>;
  const colors = {
    pending: '#a16207',
    verified: '#047857',
    rejected: '#b91c1c'
  };
  return <strong style={{ color: colors[status] }}>{status.replace('_', ' ')}</strong>;
}

export const PayoutProofPanel: React.FC<PayoutProofPanelProps> = ({
  role,
  slot,
  group,
  agentId,
  memberCode,
  onBeforeAgentUpload,
  onAgentProofSaved
}) => {
  const [record, setRecord] = useState<PayoutDisbursement | null>(null);
  const [proofUrls, setProofUrls] = useState<{ agent?: string; member?: string }>({});
  const [file, setFile] = useState<File | null>(null);
  const [memberResponse, setMemberResponse] = useState<'received' | 'not_received' | ''>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const canSubmit = slot.status !== 'upcoming' && slot.expectedPoolAmount > 0;
  const agentReviewStatus: PayoutProofReviewStatus = record?.agentProofPath &&
    record.agentProofReviewStatus === 'not_submitted'
    ? 'pending'
    : record?.agentProofReviewStatus || 'not_submitted';

  useEffect(() => {
    let active = true;
    setLoading(true);
    void loadPayoutDisbursement(slot.slotId || '', role === 'member' ? memberCode : undefined)
      .then(async (saved) => {
        if (!active) return;
        setRecord(saved);
        setMemberResponse(saved?.memberResponse || '');
        const [agentUrl, memberUrl] = await Promise.all([
          saved?.agentProofPath ? createPayoutProofUrl(saved.agentProofPath) : Promise.resolve(undefined),
          saved?.memberProofPath ? createPayoutProofUrl(saved.memberProofPath) : Promise.resolve(undefined)
        ]);
        if (active) setProofUrls({ agent: agentUrl, member: memberUrl });
      })
      .catch((error: unknown) => {
        if (active) setErrorMessage(error instanceof Error ? error.message : 'Could not load payout proof details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [slot.slotId, role, memberCode]);

  const handleUpload = async () => {
    if (!file) {
      setErrorMessage('Choose a JPG, PNG, or PDF receipt first.');
      return;
    }
    const response = memberResponse === 'received' || memberResponse === 'not_received'
      ? memberResponse
      : undefined;
    if (role === 'member' && !response) {
      setErrorMessage('Choose whether you received the payout before uploading proof.');
      return;
    }
    if (role === 'agent' && onBeforeAgentUpload && !onBeforeAgentUpload()) return;

    setSaving(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const saved = await uploadPayoutProof(
        slot,
        group,
        agentId,
        role,
        file,
        response,
        role === 'member' ? memberCode : undefined
      );
      setRecord(saved);
      setFile(null);
      let followupWarning = '';
      if (role === 'agent') {
        try {
          await onAgentProofSaved?.();
        } catch (error) {
          followupWarning = `Proof was uploaded, but the payout schedule could not be updated: ${error instanceof Error ? error.message : 'Unknown error.'}`;
        }
      }
      const path = role === 'agent' ? saved.agentProofPath : saved.memberProofPath;
      if (path) {
        try {
          const url = await createPayoutProofUrl(path);
          setProofUrls((current) => ({ ...current, [role]: url }));
        } catch (error) {
          if (!followupWarning) {
            followupWarning = `Proof was saved, but its secure preview could not be loaded: ${error instanceof Error ? error.message : 'Unknown error.'}`;
          }
        }
      }
      setSuccessMessage('Receipt uploaded and submitted for verification.');
      if (followupWarning) setErrorMessage(followupWarning);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not upload the receipt.');
    } finally {
      setSaving(false);
    }
  };

  const handleMemberResponse = async (response: 'received' | 'not_received') => {
    setSaving(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      if (!memberCode) throw new Error('Your member login code is missing. Sign in again and retry.');
      const saved = await submitPayoutResponse(slot, group, agentId, response, memberCode);
      setRecord(saved);
      setMemberResponse(response);
      setSuccessMessage(response === 'received' ? 'Payout marked as received.' : 'Payout issue sent for review.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not save your payout response.');
    } finally {
      setSaving(false);
    }
  };

  const retryAgentPayoutUpdate = async () => {
    setSaving(true);
    setErrorMessage('');
    try {
      await onAgentProofSaved?.();
      setSuccessMessage('Payout schedule updated.');
    } catch (error) {
      setErrorMessage(`The payout schedule could not be updated: ${error instanceof Error ? error.message : 'Unknown error.'}`);
    } finally {
      setSaving(false);
    }
  };

  const proofRow = (label: string, url?: string, fileName?: string, status?: PayoutProofReviewStatus, note?: string) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', padding: '0.5rem 0', borderTop: '1px solid var(--color-slate-200)' }}>
      <div>
        <strong>{label}: </strong>
        {url ? <a href={url} target="_blank" rel="noreferrer">{fileName || 'View receipt'}</a> : <span style={{ color: 'var(--color-slate-500)' }}>No receipt uploaded</span>}
        {note && <div style={{ fontSize: '0.78rem', color: 'var(--color-slate-600)' }}>Review note: {note}</div>}
      </div>
      <ReviewStatus status={status} />
    </div>
  );

  return (
    <section style={{ marginTop: '0.6rem', padding: '0.75rem', border: '1px solid var(--color-slate-200)', borderRadius: '8px', background: 'var(--color-slate-50)', minWidth: '250px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, marginBottom: '0.25rem' }}>
        <FileCheck2 size={16} color="var(--color-gold-600)" /> Payout receipts
      </div>
      {loading ? <small>Loading receipt status...</small> : (
        <>
          {proofRow('Agent proof', proofUrls.agent, record?.agentProofFileName, agentReviewStatus, record?.agentProofReviewNote)}
          {proofRow('Member proof', proofUrls.member, record?.memberProofFileName, record?.memberProofReviewStatus, record?.memberProofReviewNote)}
          {record?.memberResponse && (
            <div style={{ fontSize: '0.82rem', paddingTop: '0.4rem' }}>
              Member response: <strong>{record.memberResponse === 'received' ? 'Received' : 'Not received'}</strong>
            </div>
          )}

          {role === 'agent' && record?.agentProofPath && slot.status !== 'paid_out' && onAgentProofSaved && (
            <button type="button" className="btn-outline" disabled={saving} onClick={() => void retryAgentPayoutUpdate()} style={{ marginTop: '0.5rem' }}>
              Retry payout schedule update
            </button>
          )}

          {!canSubmit ? (
            <small style={{ display: 'block', marginTop: '0.5rem', color: 'var(--color-slate-500)' }}>
              {slot.status === 'upcoming'
                ? `Receipt actions are available on or after the payout due date (${slot.dueDate}).`
                : 'No payout is available for this cycle yet.'}
            </small>
          ) : role === 'agent' ? (
            agentReviewStatus === 'pending' || agentReviewStatus === 'verified' ? (
              <small style={{ display: 'block', marginTop: '0.5rem' }}>
                {agentReviewStatus === 'verified' ? 'Your proof has been verified.' : 'Your proof is awaiting Super Admin review.'}
              </small>
            ) : (
              <div style={{ marginTop: '0.65rem' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.35rem' }}>
                  Upload transfer receipt (JPG, PNG, PDF; max 10 MB)
                </label>
                <input type="file" accept="image/jpeg,image/png,application/pdf" onChange={(event) => setFile(event.target.files?.[0] || null)} />
                <button type="button" className="btn-gold" disabled={saving || !file} onClick={() => void handleUpload()} style={{ marginTop: '0.5rem' }}>
                  <Upload size={15} /> {saving ? 'Uploading...' : 'Upload proof & notify member'}
                </button>
              </div>
            )
          ) : (
            <div style={{ marginTop: '0.65rem' }}>
              {record?.memberProofReviewStatus === 'pending' || record?.memberProofReviewStatus === 'verified' ? (
                <small style={{ display: 'block' }}>
                  {record.memberProofReviewStatus === 'verified' ? 'Your proof has been verified.' : 'Your proof is awaiting Super Admin review.'}
                </small>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <button type="button" className={`role-btn ${memberResponse === 'received' ? 'active' : ''}`} disabled={saving} onClick={() => void handleMemberResponse('received')}>
                      <CheckCircle2 size={14} /> Payment received
                    </button>
                    <button type="button" className={`role-btn ${memberResponse === 'not_received' ? 'active' : ''}`} disabled={saving} onClick={() => void handleMemberResponse('not_received')}>
                      I haven't received it
                    </button>
                  </div>
                  <label style={{ display: 'block', fontSize: '0.8rem', margin: '0.6rem 0 0.35rem' }}>
                    Upload your receipt or supporting proof
                  </label>
                  <input type="file" accept="image/jpeg,image/png,application/pdf" onChange={(event) => setFile(event.target.files?.[0] || null)} />
                  <button type="button" className="btn-gold" disabled={saving || !file || !memberResponse} onClick={() => void handleUpload()} style={{ marginTop: '0.5rem' }}>
                    <FileImage size={15} /> {saving ? 'Uploading...' : 'Upload proof for verification'}
                  </button>
                </>
              )}
            </div>
          )}
        </>
      )}
      {errorMessage && <div role="alert" style={{ color: '#b91c1c', fontSize: '0.82rem', marginTop: '0.5rem' }}>{errorMessage}</div>}
      {successMessage && <div role="status" style={{ color: '#047857', fontSize: '0.82rem', marginTop: '0.5rem' }}>{successMessage}</div>}
    </section>
  );
};
