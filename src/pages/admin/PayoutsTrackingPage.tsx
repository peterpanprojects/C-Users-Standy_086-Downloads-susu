import React, { useEffect, useState } from 'react';
import { ClipboardCheck, FileCheck2, RefreshCw } from 'lucide-react';
import { useSusu } from '../../context/SusuContext';
import { PayoutDisbursement } from '../../types/susu';
import { createPayoutProofUrl, loadPayoutDisbursements, reviewPayoutProof } from '../../services/payoutProofs';

const ProofLink: React.FC<{ path?: string; fileName?: string }> = ({ path, fileName }) => {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!path) {
      setUrl('');
      return;
    }
    void createPayoutProofUrl(path)
      .then((signedUrl) => { if (active) setUrl(signedUrl); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not open this proof.'); });
    return () => { active = false; };
  }, [path]);

  if (!path) return <span style={{ color: 'var(--color-slate-500)' }}>No file submitted</span>;
  if (error) return <span role="alert" style={{ color: '#b91c1c' }}>{error}</span>;
  if (!url) return <span>Preparing secure file link...</span>;
  return <a href={url} target="_blank" rel="noreferrer">{fileName || 'View proof'}</a>;
};

export const PayoutsTrackingPage: React.FC = () => {
  const { groups, members, memberSlots, agents, activeUser } = useSusu();
  const [records, setRecords] = useState<PayoutDisbursement[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<'all' | 'pending' | 'disputed'>('pending');

  const loadRecords = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      setRecords(await loadPayoutDisbursements());
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not load payout verification records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRecords();
  }, []);

  const handleReview = async (
    record: PayoutDisbursement,
    uploader: 'agent' | 'member',
    status: 'verified' | 'rejected'
  ) => {
    const key = `${record.id}:${uploader}`;
    setSavingKey(key);
    setErrorMessage('');
    try {
      const updated = await reviewPayoutProof(
        record.id,
        uploader,
        status,
        reviewNotes[key] || '',
        activeUser.id
      );
      setRecords((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not save the verification decision.');
    } finally {
      setSavingKey('');
    }
  };

  const visibleRecords = records.filter((record) => {
    if (filter === 'pending') {
      return (record.agentProofPath && record.agentProofReviewStatus === 'not_submitted') ||
        record.agentProofReviewStatus === 'pending' ||
        record.memberProofReviewStatus === 'pending';
    }
    if (filter === 'disputed') return record.memberResponse === 'not_received';
    return true;
  });

  const renderProofReview = (record: PayoutDisbursement, uploader: 'agent' | 'member') => {
    const isAgent = uploader === 'agent';
    const path = isAgent ? record.agentProofPath : record.memberProofPath;
    const fileName = isAgent ? record.agentProofFileName : record.memberProofFileName;
    const storedStatus = isAgent ? record.agentProofReviewStatus : record.memberProofReviewStatus;
    const status = isAgent && path && storedStatus === 'not_submitted' ? 'pending' : storedStatus;
    const note = isAgent ? record.agentProofReviewNote : record.memberProofReviewNote;
    const key = `${record.id}:${uploader}`;
    return (
      <div style={{ padding: '0.8rem', border: '1px solid var(--color-slate-200)', borderRadius: '8px', marginTop: '0.65rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
          <strong>{isAgent ? 'Agent transfer proof' : 'Member receipt / supporting proof'}</strong>
          <span className={`status-pill ${status}`}>{status.replace('_', ' ')}</span>
        </div>
        <div style={{ marginTop: '0.45rem' }}><ProofLink path={path} fileName={fileName} /></div>
        {note && <p style={{ margin: '0.5rem 0 0', fontSize: '0.82rem', color: 'var(--color-slate-600)' }}>Review note: {note}</p>}
        {path && status === 'pending' && (
          <div style={{ marginTop: '0.7rem' }}>
            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.3rem' }}>Review note (optional)</label>
            <textarea
              className="form-input"
              rows={2}
              value={reviewNotes[key] || ''}
              onChange={(event) => setReviewNotes((current) => ({ ...current, [key]: event.target.value }))}
              placeholder="Explain why this proof is accepted or rejected."
            />
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
              <button type="button" className="btn-primary" disabled={savingKey === key} onClick={() => void handleReview(record, uploader, 'verified')}>
                {savingKey === key ? 'Saving...' : 'Verify proof'}
              </button>
              <button type="button" className="btn-outline" disabled={savingKey === key} onClick={() => void handleReview(record, uploader, 'rejected')}>
                Reject proof
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', paddingBottom: '3rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
        <div>
          <span className="badge-member">SUPER ADMIN VERIFICATION</span>
          <h1 style={{ fontSize: '2rem', margin: '0.5rem 0 0.35rem' }}>Payout Receipt Review</h1>
          <p style={{ color: 'var(--color-slate-600)', margin: 0 }}>Review agent transfer receipts and member proof or payout disputes.</p>
        </div>
        <button type="button" className="btn-outline" disabled={loading} onClick={() => void loadRecords()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      <div className="card" style={{ padding: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <ClipboardCheck size={19} color="var(--color-gold-600)" />
            <strong>{visibleRecords.length} payout record{visibleRecords.length === 1 ? '' : 's'}</strong>
          </div>
          <select className="form-select" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} style={{ width: 'auto' }}>
            <option value="pending">Awaiting verification</option>
            <option value="disputed">Member disputes</option>
            <option value="all">All payout records</option>
          </select>
        </div>

        {errorMessage && <div role="alert" style={{ color: '#b91c1c', marginBottom: '1rem' }}>{errorMessage}</div>}
        {loading ? <p>Loading payout records...</p> : visibleRecords.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-slate-500)' }}>
            <FileCheck2 size={30} style={{ margin: '0 auto 0.5rem' }} />
            No payout receipts are waiting in this view.
          </div>
        ) : visibleRecords.map((record) => {
          const member = members.find((item) => item.id === record.memberId);
          const slot = memberSlots.find((item) => item.id === record.slotId);
          const group = groups.find((item) => item.id === record.groupId);
          const agent = agents.find((item) => item.id === record.agentId);
          return (
            <article key={record.id} style={{ border: '1px solid var(--color-slate-200)', borderRadius: '10px', padding: '1rem', marginBottom: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem' }}>{slot?.slotName || 'Payout slot'} — {member?.name || 'Member'}</h3>
                  <div style={{ color: 'var(--color-slate-600)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
                    {group?.name || 'Group'} · Cycle {record.payoutCycleNumber} · Due {record.dueDate}
                  </div>
                  <div style={{ color: 'var(--color-slate-600)', fontSize: '0.85rem' }}>
                    Agent: {agent ? `${agent.firstName} ${agent.surname}`.trim() : 'Agent'} · Payout: {record.currency}{record.transferAmount.toFixed(2)}
                  </div>
                </div>
                <span className={`status-pill ${record.status}`}>{record.status.replace('_', ' ')}</span>
              </div>
              {record.memberResponse && (
                <p style={{ margin: '0.65rem 0 0', fontWeight: 700, color: record.memberResponse === 'received' ? '#047857' : '#b91c1c' }}>
                  Member says: {record.memberResponse === 'received' ? 'Payment received' : 'Payment not received'}
                </p>
              )}
              {renderProofReview(record, 'agent')}
              {renderProofReview(record, 'member')}
            </article>
          );
        })}
      </div>
    </div>
  );
};
