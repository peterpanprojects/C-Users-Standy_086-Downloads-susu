import React, { useEffect, useState } from 'react';
import { useSusu } from '../../context/SusuContext';
import { X, CheckCircle, Banknote, Calendar } from 'lucide-react';
import { getSlotDailyAmount } from '../../utils/rotation';
import { getScheduleDescription } from '../../utils/cycles';

interface ManualPayModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMemberId?: string;
  defaultDateStr?: string;
}

export const ManualPayModal: React.FC<ManualPayModalProps> = ({
  isOpen,
  onClose,
  defaultMemberId,
  defaultDateStr
}) => {
  const { members, memberSlots, payments, markCashPayment, group, agentPaymentConfig } = useSusu();
  const groupMembers = group ? members.filter((m) => m.groupId === group.id) : [];
  const [selectedMemberId, setSelectedMemberId] = useState(defaultMemberId || groupMembers[0]?.id || '');
  const [dateStr, setDateStr] = useState(defaultDateStr || new Date().toISOString().split('T')[0]);
  const [note, setNote] = useState('Collected physical cash in-person');
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const personSlots = memberSlots.filter((slot) => slot.memberId === selectedMemberId && slot.groupId === group?.id && slot.status !== 'defaulted');

  useEffect(() => {
    setSelectedMemberId(defaultMemberId || groupMembers[0]?.id || '');
  }, [defaultMemberId, group?.id]);

  useEffect(() => {
    if (isOpen && defaultDateStr) setDateStr(defaultDateStr);
  }, [isOpen, defaultDateStr]);

  useEffect(() => {
    setSelectedSlotIds(group ? personSlots
      .filter((slot) => !payments.some((payment) =>
        payment.paymentDate === dateStr &&
        payment.status === 'paid' &&
        (payment.slotId === slot.id || (!payment.slotId && personSlots.length === 1 && payment.memberId === selectedMemberId))
      ) && getSlotDailyAmount(group, slot, dateStr) > 0)
      .map((slot) => slot.id) : []);
    setErrorMessage('');
  }, [selectedMemberId, dateStr, memberSlots, payments, group]);

  if (!isOpen) return null;

  if (!group) {
    return (
      <div className="modal-overlay">
        <div className="modal-content" style={{ padding: '2rem', textAlign: 'center' }}>
          <h3>No Active Group</h3>
          <p style={{ color: '#666', marginTop: '0.5rem' }}>Please select or create a Susu group first.</p>
          <button className="btn-primary" onClick={onClose} style={{ marginTop: '1rem' }}>Close</button>
        </div>
      </div>
    );
  }

  const isCashDisabled = !agentPaymentConfig.allowCashOverride;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCashDisabled || !selectedMemberId || !selectedSlotIds.length) return;
    setIsSaving(true);
    setErrorMessage('');
    try {
      await markCashPayment(selectedMemberId, dateStr, selectedSlotIds);
      const memName = groupMembers.find((m) => m.id === selectedMemberId)?.name || 'Member';
      const paidAmount = personSlots
        .filter((slot) => selectedSlotIds.includes(slot.id))
        .reduce((total, slot) => total + getSlotDailyAmount(group, slot, dateStr), 0);
      alert(`Marked ${group.currency}${paidAmount.toFixed(2)} daily contribution for ${memName} on ${dateStr}.`);
      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to save this cash payment.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <h3 style={{ fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Banknote color="#E5A93C" size={24} /> Record Manual Cash Payment
          </h3>
          <button onClick={onClose} style={{ background: 'transparent', cursor: 'pointer' }}>
            <X size={20} />
          </button>
        </div>

        {isCashDisabled && (
          <div style={{ background: '#fef3c7', color: '#92400e', padding: '0.75rem', borderRadius: '8px', fontSize: '0.85rem', marginBottom: '1rem', fontWeight: 600 }}>
            ⚠️ Cash Overrides Disabled: Your group is configured to only accept online payments. You can re-enable cash overrides in Agent Payment Config.
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <p style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)', marginBottom: '1.25rem' }}>
            Agent override for physical cash collected outside the Paystack online system.
          </p>

          <div className="form-group">
            <label className="form-label">Select Member</label>
            <select
              className="form-select"
              value={selectedMemberId}
              onChange={(e) => setSelectedMemberId(e.target.value)}
              disabled={isCashDisabled}
              required
            >
              {groupMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.phone || m.email})
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Select slots paid for this day&apos;s installment</label>
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              {personSlots.map((slot) => {
                const isPaid = payments.some((payment) =>
                  payment.paymentDate === dateStr &&
                  payment.status === 'paid' &&
                  (payment.slotId === slot.id || (!payment.slotId && personSlots.length === 1 && payment.memberId === selectedMemberId))
                );
                const dailyAmount = getSlotDailyAmount(group, slot, dateStr);
                const isSelected = selectedSlotIds.includes(slot.id);
                const hasNoInstallment = dailyAmount <= 0;
                return (
                  <label key={slot.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', padding: '0.7rem 0.8rem', border: '1px solid var(--color-slate-200)', borderRadius: '8px', background: isPaid ? 'var(--color-emerald-50)' : '#fff' }}>
                    <span>
                      <input
                        type="checkbox"
                        checked={isPaid || isSelected}
                        disabled={isCashDisabled || isPaid || hasNoInstallment}
                        onChange={() => setSelectedSlotIds((current) => isSelected ? current.filter((id) => id !== slot.id) : [...current, slot.id])}
                        style={{ marginRight: '0.55rem' }}
                      />
                      <strong>{slot.slotName}</strong> · {group.currency}{slot.amountPerCycle.toFixed(2)}/cycle · Payout cycle {slot.payoutCycleNumber}
                    </span>
                    <strong>{isPaid ? 'Paid' : hasNoInstallment ? 'No installment due' : `${group.currency}${dailyAmount.toFixed(2)} today`}</strong>
                  </label>
                );
              })}
              {personSlots.length === 0 && <span style={{ color: 'var(--color-slate-500)', fontSize: '0.85rem' }}>No payable slots found for this member.</span>}
            </div>
            <div style={{ marginTop: '0.65rem', fontWeight: 700, textAlign: 'right' }}>
              Selected total: {group.currency}{personSlots.filter((slot) => selectedSlotIds.includes(slot.id)).reduce((sum, slot) => sum + getSlotDailyAmount(group, slot, dateStr), 0).toFixed(2)}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Payment Date</label>
            <div style={{ position: 'relative' }}>
              <input
                type="date"
                className="form-input"
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                disabled={isCashDisabled}
                required
              />
              <Calendar size={16} style={{ position: 'absolute', right: '12px', top: '14px', color: '#888' }} />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Contribution Amount</label>
            <input
              type="text"
              className="form-input"
              value={`${group.currency} ${personSlots.filter((slot) => selectedSlotIds.includes(slot.id)).reduce((sum, slot) => sum + getSlotDailyAmount(group, slot, dateStr), 0).toFixed(2)} selected daily installment (${getScheduleDescription(group)})`}
              disabled
              style={{ background: 'var(--color-slate-100)', fontWeight: 700 }}
            />
          </div>

          <div className="form-group">
            <label className="form-label">
              Agent Audit Notes {agentPaymentConfig.requireCashReceiptProof && <span style={{ color: '#dc2626' }}>* (Required by Group Policy)</span>}
            </label>
            <input
              type="text"
              className="form-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={isCashDisabled}
              required={agentPaymentConfig.requireCashReceiptProof}
            />
          </div>

          {errorMessage && <div role="alert" style={{ color: '#991b1b', background: '#fee2e2', borderRadius: '8px', padding: '0.75rem', marginTop: '0.75rem' }}>{errorMessage}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem' }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn-gold"
              disabled={isCashDisabled || isSaving || selectedSlotIds.length === 0}
              style={{ opacity: isCashDisabled ? 0.5 : 1, cursor: isCashDisabled ? 'not-allowed' : 'pointer' }}
            >
              <CheckCircle size={16} /> {isSaving ? 'Saving...' : 'Confirm Cash Paid'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

