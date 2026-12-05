import React, { useEffect, useState } from 'react';
import { useSusu } from '../../context/SusuContext';
import { X, Send, Copy, Check, Mail, Phone, Key, Plus, Trash2 } from 'lucide-react';
import { MemberSlotDraft } from '../../types/susu';
import { getGroupDefaultCycleAmount } from '../../utils/rotation';

interface InviteMemberModalProps {
  isOpen: boolean;
  onClose: () => void;
  allowGroupSelection?: boolean;
}

function getFirstAvailablePayoutCycle(usedCycles: number[]): number {
  const used = new Set(usedCycles);
  let cycle = 1;
  while (used.has(cycle)) cycle += 1;
  return cycle;
}

export const InviteMemberModal: React.FC<InviteMemberModalProps> = ({ isOpen, onClose, allowGroupSelection = false }) => {
  const { inviteMember, group, groups, memberSlots } = useSusu();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState(group?.id || '');
  const [slots, setSlots] = useState<MemberSlotDraft[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [generatedInvite, setGeneratedInvite] = useState<{ token: string; inviteUrl: string; uniqueCode: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const targetGroup = groups.find((item) => item.id === selectedGroupId) || group;
  const defaultCycleAmount = targetGroup
    ? getGroupDefaultCycleAmount(targetGroup, memberSlots.filter((slot) => slot.groupId === targetGroup.id))
    : 0;
  const usedGroupPayoutWeeks = memberSlots
    .filter((slot) => slot.groupId === targetGroup?.id)
    .map((slot) => slot.payoutCycleNumber);

  useEffect(() => {
    if (group && !selectedGroupId) setSelectedGroupId(group.id);
  }, [group?.id, selectedGroupId]);

  useEffect(() => {
    if (targetGroup) {
      setSlots([{ slotName: '', amountPerCycle: defaultCycleAmount, amountPerWeek: defaultCycleAmount, payoutCycleNumber: getFirstAvailablePayoutCycle(usedGroupPayoutWeeks), payoutWeek: getFirstAvailablePayoutCycle(usedGroupPayoutWeeks) }]);
    }
  }, [targetGroup?.id, defaultCycleAmount]);

  if (!isOpen) return null;

   const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetGroup) {
      alert('Please create or select an active Susu group first.');
      return;
    }
    if (!name || (!email && !phone)) {
      alert('Please provide member name and at least an email or phone number.');
      return;
    }
    setErrorMessage('');
    try {
      const result = await inviteMember(name, email, phone, slots, targetGroup.id);
      setGeneratedInvite(result);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to invite member');
    }
  };

  const handleCopyLink = () => {
    if (!generatedInvite) return;
    navigator.clipboard.writeText(generatedInvite.inviteUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 3000);
  };

  const handleCopyCode = () => {
    if (!generatedInvite) return;
    navigator.clipboard.writeText(generatedInvite.uniqueCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 3000);
  };

  const handleReset = () => {
    setName('');
    setEmail('');
    setPhone('');
    const firstCycle = getFirstAvailablePayoutCycle(usedGroupPayoutWeeks);
    setSlots(targetGroup ? [{ slotName: '', amountPerCycle: defaultCycleAmount, amountPerWeek: defaultCycleAmount, payoutCycleNumber: firstCycle, payoutWeek: firstCycle }] : []);
    setErrorMessage('');
    setGeneratedInvite(null);
    onClose();
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '680px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Key size={20} color="var(--color-gold-600)" />
            <h3 style={{ fontSize: '1.3rem' }}>Invite Member & Generate Unique Code</h3>
          </div>
          <button onClick={handleReset} style={{ background: 'transparent', cursor: 'pointer', border: 'none' }}>
            <X size={20} />
          </button>
        </div>

        {!targetGroup ? (
          <div style={{ textAlign: 'center', padding: '2rem 1rem' }}>
            <p style={{ color: 'var(--color-slate-600)', marginBottom: '1.5rem' }}>
              No active group selected. Please create or select a Susu group before inviting members.
            </p>
            <button className="btn-primary" onClick={onClose}>Close</button>
          </div>
        ) : !generatedInvite ? (
          <form onSubmit={handleSubmit}>
            <div style={{ background: 'var(--color-emerald-50)', border: '1px solid var(--color-emerald-200)', borderRadius: '8px', padding: '0.6rem 0.85rem', marginBottom: '1rem', fontSize: '0.82rem', color: 'var(--color-emerald-950)' }}>
              {allowGroupSelection && groups.length > 1 && (
                <label style={{ display: 'block', marginBottom: '0.5rem' }}>
                  Choose group:
                  <select className="form-select" value={selectedGroupId} onChange={(event) => setSelectedGroupId(event.target.value)} style={{ marginTop: '0.25rem' }}>
                    {groups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
              )}
              Inviting to circle: <strong>{targetGroup.name}</strong> · {targetGroup.currency}{defaultCycleAmount} default per cycle
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)', marginBottom: '1.25rem' }}>
              One person keeps one login, even when they hold multiple slots. Each slot contributes its amount on every scheduled contribution date.
            </p>

            <div className="form-group">
              <label className="form-label">Real Person Name *</label>
              <input
                type="text"
                className="form-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Email Address</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="email"
                  className="form-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Mail size={16} style={{ position: 'absolute', right: '12px', top: '14px', color: '#888' }} />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Phone Number (SMS / WhatsApp)</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="tel"
                  className="form-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <Phone size={16} style={{ position: 'absolute', right: '12px', top: '14px', color: '#888' }} />
              </div>
            </div>

            <div style={{ borderTop: '1px solid var(--color-slate-200)', paddingTop: '1rem', marginTop: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '0.75rem' }}>
                <div>
                  <strong>Member slots</strong>
                  <div style={{ fontSize: '0.78rem', color: 'var(--color-slate-500)' }}>1–5 slots. Each payout cycle can be assigned to only one slot in this group.</div>
                </div>
                <button
                  type="button"
                  className="btn-outline"
                  disabled={slots.length >= 5}
                  onClick={() => setSlots((current) => [...current, {
                    slotName: '',
                    amountPerCycle: current[0]?.amountPerCycle || defaultCycleAmount,
                    amountPerWeek: current[0]?.amountPerCycle || defaultCycleAmount,
                    payoutCycleNumber: getFirstAvailablePayoutCycle([
                      ...usedGroupPayoutWeeks,
                      ...current.map((slot) => slot.payoutCycleNumber)
                    ]),
                    payoutWeek: getFirstAvailablePayoutCycle([
                      ...usedGroupPayoutWeeks,
                      ...current.map((slot) => slot.payoutCycleNumber)
                    ])
                  }])}
                >
                  <Plus size={15} /> Add Another Slot
                </button>
              </div>
              {slots.map((slot, index) => (
                <div key={index} style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 1fr) minmax(120px, 1fr) minmax(100px, 0.7fr) auto', gap: '0.6rem', alignItems: 'end', padding: '0.75rem', marginBottom: '0.5rem', background: 'var(--color-slate-50)', borderRadius: '8px' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Slot Name *</label>
                    <input className="form-input" value={slot.slotName} required maxLength={60} placeholder="e.g. AMA" onChange={(event) => setSlots((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, slotName: event.target.value } : item))} />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Amount / Cycle *</label>
                    <input className="form-input" type="number" min="0.01" step="0.01" required value={slot.amountPerCycle} onChange={(event) => setSlots((current) => current.map((item) => ({ ...item, amountPerCycle: Number(event.target.value), amountPerWeek: Number(event.target.value) })))} />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Payout Cycle *</label>
                    <input className="form-input" type="number" min="1" step="1" required value={slot.payoutCycleNumber} onChange={(event) => setSlots((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, payoutCycleNumber: Number(event.target.value), payoutWeek: Number(event.target.value) } : item))} />
                  </div>
                  {slots.length > 1 && (
                    <button type="button" className="btn-outline" aria-label={`Remove slot ${index + 1}`} onClick={() => setSlots((current) => current.filter((_, itemIndex) => itemIndex !== index))}>
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              ))}
              <div style={{ textAlign: 'right', fontWeight: 700, color: 'var(--color-emerald-800)' }}>
                Total per contribution cycle: {targetGroup.currency}{slots.reduce((total, slot) => total + (Number(slot.amountPerCycle) || 0), 0).toFixed(2)}
              </div>
            </div>

            {errorMessage && <div role="alert" style={{ marginTop: '1rem', padding: '0.75rem', background: '#fee2e2', color: '#991b1b', borderRadius: '8px' }}>{errorMessage}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem' }}>
              <button type="button" className="btn-secondary" onClick={handleReset}>
                Cancel
              </button>
              <button type="submit" className="btn-gold">
                <Send size={16} /> Generate Unique Code & Invite
              </button>
            </div>
          </form>
        ) : (
          <div>
            <div style={{ textAlign: 'center', padding: '0.5rem 0' }}>
              <div
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '50%',
                  background: 'var(--color-emerald-100)',
                  color: 'var(--color-emerald-700)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 0.75rem'
                }}
              >
                <Key size={26} color="var(--color-gold-600)" />
              </div>
              <h4 style={{ fontSize: '1.25rem', marginBottom: '0.25rem', color: 'var(--color-emerald-950)' }}>
                Unique Member Code Generated!
              </h4>
              <p style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)' }}>
                Share this exclusive login code with <strong>{name}</strong>:
              </p>
            </div>

            {/* Unique Code Box */}
            <div
              style={{
                background: 'var(--color-gold-50)',
                border: '2px dashed var(--color-gold-500)',
                borderRadius: '12px',
                padding: '1.25rem',
                textAlign: 'center',
                margin: '1rem 0'
              }}
            >
              <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 800, color: 'var(--color-gold-900)' }}>
                Member Secret Login Code
              </span>
              <div
                style={{
                  fontSize: '2rem',
                  letterSpacing: '4px',
                  fontWeight: 900,
                  color: 'var(--color-emerald-950)',
                  margin: '0.3rem 0 0.5rem',
                  fontFamily: 'monospace'
                }}
              >
                {generatedInvite.uniqueCode}
              </div>
              <button
                className="btn-gold"
                style={{ padding: '0.4rem 1rem', fontSize: '0.82rem', margin: '0 auto' }}
                onClick={handleCopyCode}
              >
                {copiedCode ? <Check size={14} /> : <Copy size={14} />} {copiedCode ? 'Copied Code!' : 'Copy Unique Code'}
              </button>
            </div>

            {/* Direct Link Box */}
            <div
              style={{
                background: 'var(--color-slate-100)',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                marginBottom: '1.25rem'
              }}
            >
              <span
                style={{
                  fontSize: '0.75rem',
                  fontFamily: 'monospace',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {generatedInvite.inviteUrl}
              </span>
              <button
                className="btn-outline"
                style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                onClick={handleCopyLink}
              >
                {copiedLink ? <Check size={12} /> : <Copy size={12} />} {copiedLink ? 'Copied' : 'Copy Link'}
              </button>
            </div>

            <div style={{ fontSize: '0.78rem', color: 'var(--color-emerald-800)', background: 'var(--color-emerald-50)', padding: '0.6rem 0.8rem', borderRadius: '6px', textAlign: 'center' }}>
              ✓ Only <strong>{name}</strong> is authorized to log in using code <strong>{generatedInvite.uniqueCode}</strong>.
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', marginTop: '1.25rem' }}>
              <button className="btn-primary" onClick={handleReset} style={{ width: '100%' }}>
                Done & Return to Members List
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
