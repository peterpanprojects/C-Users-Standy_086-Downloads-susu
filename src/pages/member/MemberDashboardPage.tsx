import React, { useState } from 'react';
import { useSusu } from '../../context/SusuContext';
import { isToday, formatShortDate, getDayOfWeekShort, formatDateStr } from '../../utils/dates';
import { CreditCard, CheckCircle2, Flame, Calendar, Clock, AlertCircle, ArrowRight, ShieldCheck } from 'lucide-react';
import { PaystackModal } from '../../components/member/PaystackModal';
import { getSlotDailyAmount } from '../../utils/rotation';
import { getScheduleDescription, getUpcomingDailyDates, isContributionPaymentDate } from '../../utils/cycles';

interface MemberDashboardPageProps {
  onNavigate: (path: string) => void;
}

export const MemberDashboardPage: React.FC<MemberDashboardPageProps> = ({ onNavigate }) => {
  const { activeUser, activeMemberId, members, memberSlots, group, schedule, payments } = useSusu();
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [selectedDatesToPay, setSelectedDatesToPay] = useState<string[]>([]);

  const currentMember = members.find((m) => m.id === activeMemberId) || members[0];

  if (!currentMember || !group) {
    return (
      <div style={{ maxWidth: '640px', margin: '3rem auto', textAlign: 'center' }}>
        <div className="card" style={{ padding: '3rem 2rem' }}>
          <div style={{ background: 'var(--color-emerald-100)', color: 'var(--color-emerald-800)', width: '60px', height: '60px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.5rem' }}>
            <ShieldCheck size={32} />
          </div>
          <h2 style={{ fontSize: '1.6rem', marginBottom: '0.75rem' }}>No Active Member Enrolled</h2>
          <p style={{ color: 'var(--color-slate-600)', marginBottom: '2rem' }}>
            There are currently no active member accounts or groups found. If you received an invitation link, please use it to register, or contact your Agent Organizer.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem' }}>
            <button className="btn-primary" onClick={() => onNavigate('/login')}>
              Go to Login
            </button>
            <button className="btn-gold" onClick={() => onNavigate('/')}>
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  const personSlots = memberSlots.filter((slot) => slot.memberId === currentMember.id && slot.groupId === group.id && slot.status !== 'defaulted');
  const todayStr = formatDateStr(new Date());
  const dailyContributionDates = getUpcomingDailyDates(group, todayStr, 7);
  const nextContributionDate = dailyContributionDates[0];
  const isSlotPaid = (slotId: string, date: string) => payments.some((payment) =>
    payment.paymentDate === date &&
    payment.status === 'paid' &&
    (payment.slotId === slotId || (!payment.slotId && personSlots.length === 1 && payment.memberId === currentMember.id))
  );
  const getDayDue = (date: string) => personSlots
    .filter((slot) => !isSlotPaid(slot.id, date))
    .reduce((total, slot) => total + getSlotDailyAmount(group, slot, date), 0);
  const payableDate = nextContributionDate;
  const payableAmount = getDayDue(payableDate);
  const hasInstallmentDue = personSlots.some((slot) => getSlotDailyAmount(group, slot, payableDate) > 0);
  const isPayableDatePaid = personSlots.length > 0 && hasInstallmentDue && payableAmount === 0;

  const myPayoutWeeks = schedule.filter((week) => week.memberId === currentMember.id && week.slotId);

  // Streak calculation (count consecutive paid days)
  const memberPayments = payments.filter((p) => p.memberId === currentMember.id && p.status === 'paid');
  const streakCycles = new Set(memberPayments.map((payment) => payment.paymentDate)).size;

  const handlePayToday = () => {
    setSelectedDatesToPay([payableDate]);
    setPayModalOpen(true);
  };

  const handlePayUpcomingDays = () => {
    const unpaidDays = dailyContributionDates.filter((date) => {
      return getDayDue(date) > 0;
    });
    setSelectedDatesToPay(unpaidDays.length > 0 ? unpaidDays : [payableDate]);
    setPayModalOpen(true);
  };

  return (
    <div className="member-dashboard">
      {/* Welcome Banner */}
      <div className="card card-emerald welcome-banner">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <span className="badge-member">MEMBER PORTAL</span>
            <h1 style={{ color: '#fff', fontSize: '1.8rem' }}>Welcome back, {currentMember.name}!</h1>
            <p style={{ color: 'var(--color-slate-200)', fontSize: '0.9rem' }}>
              Group: <strong>{group.name}</strong> | Next Contribution: <strong>{group.currency}{payableAmount.toFixed(2)}</strong> on <strong>{payableDate}</strong>
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ background: 'rgba(229, 169, 60, 0.2)', border: '1px solid var(--color-gold-500)', padding: '0.5rem 1rem', borderRadius: 'var(--radius-lg)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Flame size={24} color="#F3C059" />
              <div>
                <span style={{ fontSize: '0.7rem', color: 'var(--color-gold-300)', display: 'block' }}>Contribution Days Paid</span>
                <span style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fff' }}>{streakCycles} Days 🔥</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Action Widgets Grid */}
      <div className="widgets-grid" style={{ marginTop: '1.5rem' }}>
        {/* Next Contribution Widget */}
        <div className="card widget-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <span style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)', fontWeight: 600 }}>Next Contribution · {payableDate}</span>
              <h2 style={{ fontSize: '1.6rem', marginTop: '0.25rem' }}>
                {isPayableDatePaid ? 'Paid for Today ✓' : hasInstallmentDue ? `${group.currency}${payableAmount.toFixed(2)} Due` : 'No installment due'}
              </h2>
            </div>
            <div style={{ background: isPayableDatePaid ? 'var(--color-emerald-100)' : 'var(--color-gold-100)', padding: '0.6rem', borderRadius: '12px' }}>
              {isPayableDatePaid ? <CheckCircle2 color="var(--color-emerald-700)" size={28} /> : <CreditCard color="var(--color-gold-700)" size={28} />}
            </div>
          </div>

          <p style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)', margin: '0.75rem 0 1.25rem' }}>
            {isPayableDatePaid
              ? 'Thank you! Your payment is confirmed and logged in the group ledger.'
              : hasInstallmentDue
                ? `${getScheduleDescription(group)} cycle. Pay today's daily installment via Paystack (Card or Mobile Money).`
                : 'No daily installment is scheduled for this date.'}
          </p>

          {!isPayableDatePaid ? (
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button className="btn-gold" style={{ flex: 1, justifyContent: 'center' }} onClick={handlePayToday} disabled={!hasInstallmentDue}>
                Pay Today ({group.currency}{payableAmount.toFixed(2)})
              </button>
              <button className="btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={handlePayUpcomingDays}>
                Pay Upcoming Days
              </button>
            </div>
          ) : (
            <button className="btn-outline" style={{ width: '100%', justifyContent: 'center' }} onClick={() => onNavigate('/member/history')}>
              View Payment History
            </button>
          )}
        </div>

        {/* Payout Countdown Widget */}
        <div className="card widget-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <span style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)', fontWeight: 600 }}>Your Scheduled Payout</span>
              <h2 style={{ fontSize: '1.4rem', marginTop: '0.25rem', color: 'var(--color-emerald-950)' }}>
                {myPayoutWeeks.length ? `${myPayoutWeeks.length} Scheduled Payout${myPayoutWeeks.length === 1 ? '' : 's'}` : 'No Payout Slots'}
              </h2>
            </div>
            <div style={{ background: 'var(--color-slate-100)', padding: '0.6rem', borderRadius: '12px' }}>
              <Calendar color="var(--color-emerald-800)" size={28} />
            </div>
          </div>

          {myPayoutWeeks.length ? (
            <div>
              {myPayoutWeeks.map((payout) => (
                <div key={payout.id} style={{ margin: '0.65rem 0', padding: '0.65rem', borderRadius: '8px', background: 'var(--color-slate-50)' }}>
                  <strong>{payout.slotName}</strong> · Cycle #{payout.payoutCycleNumber}
                  <div style={{ color: 'var(--color-emerald-800)', fontWeight: 700 }}>{group.currency}{payout.expectedPoolAmount.toFixed(2)} expected</div>
                  <small>Expected date: {payout.dueDate}</small>
                </div>
              ))}
              <button className="btn-outline" style={{ width: '100%', justifyContent: 'center' }} onClick={() => onNavigate('/member/payout')}>
                View Rotation Calendar & Schedule <ArrowRight size={14} />
              </button>
            </div>
          ) : (
            <div style={{ marginTop: '0.75rem' }}>
              <p style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)', marginBottom: '1rem' }}>
                Your agent will set up your payout slots. Contact them if no slots are listed.
              </p>
              <button className="btn-gold" style={{ width: '100%', justifyContent: 'center' }} onClick={() => onNavigate('/member/payout')}>
                View Payout Calendar <ArrowRight size={14} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Contribution schedule */}
      <div className="card" style={{ marginTop: '2rem' }}>
        <h3 style={{ fontSize: '1.2rem', marginBottom: '1rem' }}>
          Daily Contribution Schedule · {getScheduleDescription(group)}
        </h3>
        <p style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)', marginBottom: '1rem' }}>
          Previewing the next 7 days. Each daily installment is calculated across the full cycle.
        </p>
        <div className="week-grid">
          {dailyContributionDates.map((dStr) => {
            const due = isContributionPaymentDate(group, dStr);
            const remaining = getDayDue(dStr);
            const hasInstallment = personSlots.some((slot) => getSlotDailyAmount(group, slot, dStr) > 0);
            const status = due && hasInstallment && remaining <= 0
              ? 'paid'
              : due && !hasInstallment
                ? 'no_due'
              : due && dStr < todayStr
                ? 'missed'
                : due ? 'pending' : 'upcoming';

            return (
              <div key={dStr} className={`day-card ${status} ${isToday(dStr) ? 'today-highlight' : ''}`}>
                <span className="day-name">{getDayOfWeekShort(dStr)}</span>
                <span className="day-date">{formatShortDate(dStr)}</span>
                <div className="day-status">
                  {!due ? (
                    <span className="status-pill pending">Upcoming</span>
                  ) : status === 'no_due' ? (
                    <span className="status-pill pending">No installment due</span>
                  ) : status === 'paid' ? (
                    <span className="status-pill paid"><CheckCircle2 size={12} /> Paid</span>
                  ) : status === 'missed' ? (
                    <span className="status-pill missed"><AlertCircle size={12} /> Missed</span>
                  ) : (
                    <span className="status-pill pending"><Clock size={12} /> Due</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <PaystackModal
        isOpen={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        selectedDates={selectedDatesToPay}
        memberId={currentMember.id}
      />

      <style>{`
        .badge-member {
          background: var(--color-gold-100);
          color: var(--color-gold-700);
          padding: 0.2rem 0.6rem;
          border-radius: var(--radius-sm);
          font-size: 0.7rem;
          font-weight: 800;
          display: inline-block;
          margin-bottom: 0.4rem;
        }
        .widgets-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 1.5rem;
        }
        .week-grid {
          display: grid;
          grid-template-columns: repeat(7, 1fr);
          gap: 0.75rem;
        }
        .day-card {
          background: var(--color-slate-50);
          border: 1px solid var(--color-slate-200);
          border-radius: var(--radius-md);
          padding: 0.75rem 0.5rem;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.3rem;
        }
        .day-card.today-highlight {
          border: 2px solid var(--color-gold-500);
          background: var(--color-gold-100);
        }
        .day-name {
          font-weight: 700;
          font-size: 0.85rem;
          color: var(--color-emerald-950);
        }
        .day-date {
          font-size: 0.75rem;
          color: var(--color-slate-500);
        }
        @media (max-width: 900px) {
          .widgets-grid {
            grid-template-columns: 1fr;
          }
          .week-grid {
            grid-template-columns: repeat(4, 1fr);
          }
        }
        @media (max-width: 600px) {
          .week-grid {
            grid-template-columns: repeat(2, 1fr);
          }
        }
      `}</style>
    </div>
  );
};
