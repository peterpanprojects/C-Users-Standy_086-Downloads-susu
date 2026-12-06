import React, { useState } from 'react';
import { useSusu } from '../../context/SusuContext';
import { formatShortDate, getDayOfWeekShort, formatDateStr } from '../../utils/dates';
import { CheckCircle2, ArrowRight } from 'lucide-react';
import { PaystackModal } from '../../components/member/PaystackModal';
import { getSlotDailyAmount } from '../../utils/rotation';
import { getFrequencyLabel, getUpcomingDailyDates } from '../../utils/cycles';

export const MemberPayPage: React.FC = () => {
  const { activeMemberId, members, memberSlots, group, payments } = useSusu();
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);

  const currentMember = members.find((m) => m.id === activeMemberId) || members[0];

  if (!currentMember || !group) {
    return (
      <div style={{ maxWidth: '640px', margin: '3rem auto', textAlign: 'center' }}>
        <div className="card" style={{ padding: '3rem 2rem' }}>
          <h2>No Member or Circle Selected</h2>
          <p style={{ color: 'var(--color-slate-600)', marginTop: '0.5rem' }}>
            No active member account or group found. Please join a Susu group to make contributions.
          </p>
        </div>
      </div>
    );
  }

  const personSlots = memberSlots.filter((slot) => slot.memberId === currentMember.id && slot.groupId === group.id && slot.status !== 'defaulted');

  const todayStr = formatDateStr(new Date());
  const scheduledDates = getUpcomingDailyDates(group, todayStr, 7);
  const getDayDue = (date: string) => personSlots
    .filter((slot) => !payments.some((payment) =>
      payment.status === 'paid' &&
      payment.paymentDate === date &&
      (payment.slotId === slot.id || (!payment.slotId && personSlots.length === 1 && payment.memberId === currentMember.id))
    ))
    .reduce((total, slot) => total + getSlotDailyAmount(group, slot, date), 0);
  const handleSelectDay = (dStr: string) => {
    if (getDayDue(dStr) <= 0) return;
    if (selectedDates.includes(dStr)) {
      setSelectedDates(selectedDates.filter((d) => d !== dStr));
    } else {
      setSelectedDates([...selectedDates, dStr]);
    }
  };

  const handlePaySelected = () => {
    if (selectedDates.length === 0) {
      alert('Please select at least one day to pay.');
      return;
    }
    setPayModalOpen(true);
  };

  const handleSelectAllDue = () => {
    setSelectedDates(scheduledDates.filter((date) => getDayDue(date) > 0));
  };

  const totalAmountToPay = selectedDates.reduce((total, date) => total + getDayDue(date), 0);

  return (
    <div style={{ maxWidth: '640px', margin: '0 auto' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '2rem' }}>Pay Contribution</h1>
        <p style={{ color: 'var(--color-slate-600)', fontSize: '0.9rem' }}>
          Contributions follow this group&apos;s {getFrequencyLabel(group.contributionFrequency).toLowerCase()} cycle. Each slot&apos;s full cycle amount is split across every day until the next cycle. This list previews the next 7 days.
        </p>
      </div>

      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h3 style={{ fontSize: '1.15rem' }}>Select Daily Contributions</h3>
          <button className="btn-outline" style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }} onClick={handleSelectAllDue}>
            Select All Due
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginBottom: '1.5rem' }}>
          {scheduledDates.map((dStr) => {
            const amountDue = getDayDue(dStr);
            const hasInstallment = personSlots.some((slot) => getSlotDailyAmount(group, slot, dStr) > 0);
            const isPaid = personSlots.length > 0 && hasInstallment && amountDue === 0;
            const noInstallmentDue = !hasInstallment;
            const isSelected = selectedDates.includes(dStr);

            return (
              <div
                key={dStr}
                style={{
                  background: isPaid ? 'var(--color-slate-100)' : isSelected ? 'var(--color-gold-100)' : '#fff',
                  border: isSelected ? '2px solid var(--color-gold-500)' : '1px solid var(--color-slate-200)',
                  borderRadius: 'var(--radius-md)',
                  padding: '0.85rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: isPaid || noInstallmentDue ? 'default' : 'pointer'
                }}
                onClick={() => !isPaid && !noInstallmentDue && handleSelectDay(dStr)}
              >
                <div>
                  <strong style={{ fontSize: '0.95rem', color: 'var(--color-emerald-950)' }}>
                    {getDayOfWeekShort(dStr)}, {formatShortDate(dStr)}
                  </strong>
                  {dStr === todayStr && (
                    <span className="status-pill current" style={{ marginLeft: '0.5rem', fontSize: '0.65rem' }}>
                      Today
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ fontWeight: 700, color: 'var(--color-emerald-800)' }}>
                    {group.currency}{Math.max(0, amountDue).toFixed(2)}
                  </span>
                  {isPaid ? (
                    <span className="status-pill paid"><CheckCircle2 size={12} /> Paid</span>
                  ) : noInstallmentDue ? (
                    <span className="status-pill pending">No installment due</span>
                  ) : (
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      style={{ width: '18px', height: '18px', accentColor: 'var(--color-gold-500)' }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ background: 'var(--color-slate-100)', padding: '1rem', borderRadius: 'var(--radius-md)', marginBottom: '1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span style={{ fontSize: '0.8rem', color: 'var(--color-slate-600)' }}>Selected ({selectedDates.length} days):</span>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--color-emerald-950)' }}>
              {group.currency}{totalAmountToPay.toFixed(2)}
            </div>
          </div>

          <button
            className="btn-gold"
            disabled={selectedDates.length === 0}
            onClick={handlePaySelected}
            style={{ padding: '0.85rem 1.5rem', fontSize: '1rem' }}
          >
            Pay {group.currency}{totalAmountToPay.toFixed(2)} with Paystack <ArrowRight size={18} />
          </button>
        </div>
      </div>

      <PaystackModal
        isOpen={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        selectedDates={selectedDates}
        memberId={currentMember.id}
      />
    </div>
  );
};
