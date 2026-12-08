import React, { useState } from 'react';
import { useSusu } from '../../context/SusuContext';
import { Calendar, CheckCircle2 } from 'lucide-react';
import { PayoutProofPanel } from '../../components/common/PayoutProofPanel';

export const MemberPayoutPage: React.FC = () => {
  const { activeMemberId, members, schedule, group } = useSusu();
  const [activeFilter, setActiveFilter] = useState<'all' | 'mine'>('all');
  const currentMember = members.find((member) => member.id === activeMemberId);

  if (!currentMember || !group) {
    return (
      <div style={{ maxWidth: '680px', margin: '3rem auto', textAlign: 'center' }}>
        <div className="card" style={{ padding: '3rem 2rem' }}>
          <h2>No Member Enrolled</h2>
          <p style={{ color: 'var(--color-slate-600)', marginTop: '0.5rem' }}>
            No member account or Susu group is currently selected.
          </p>
        </div>
      </div>
    );
  }

  const payoutSlots = schedule.filter((slot) => slot.slotId);
  const visibleSlots = payoutSlots.filter((slot) => activeFilter === 'all' || slot.memberId === currentMember.id);

  return (
    <div style={{ maxWidth: '980px', margin: '0 auto', paddingBottom: '3rem' }}>
      <div style={{ marginBottom: '1.75rem' }}>
        <span className="badge-member">SLOT PAYOUT CALENDAR</span>
        <h1 style={{ fontSize: '2.1rem', marginTop: '0.25rem', fontFamily: 'var(--font-heading)' }}>
          Payout Slots
        </h1>
        <p style={{ color: 'var(--color-slate-600)', fontSize: '0.95rem' }}>
          Each slot has its own payout turn. A person with multiple slots has one login and multiple payout entries.
        </p>
      </div>

      <div className="card" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Calendar size={20} color="var(--color-gold-600)" />
            <strong>{group.name}</strong>
            <span style={{ color: 'var(--color-slate-500)' }}>· {payoutSlots.length} slot payouts</span>
          </div>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button type="button" className={`role-btn ${activeFilter === 'all' ? 'active' : ''}`} onClick={() => setActiveFilter('all')}>
              All Slots ({payoutSlots.length})
            </button>
            <button type="button" className={`role-btn ${activeFilter === 'mine' ? 'active' : ''}`} onClick={() => setActiveFilter('mine')}>
              My Slots ({payoutSlots.filter((slot) => slot.memberId === currentMember.id).length})
            </button>
          </div>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Payout Cycle</th>
                <th>Slot (Member)</th>
                <th>Contribution / Cycle</th>
                <th>Expected Payout</th>
                <th>Status</th>
                <th>Receipt / Confirmation</th>
              </tr>
            </thead>
            <tbody>
              {visibleSlots.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-slate-500)' }}>
                    No payout slots are scheduled yet. Contact your Susu agent.
                  </td>
                </tr>
              ) : visibleSlots.map((slot) => (
                <tr key={slot.id}>
                  <td>
                    <strong>Cycle {slot.payoutCycleNumber}</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-slate-500)' }}>
                      Due {slot.dueDate}
                    </div>
                  </td>
                  <td>
                    <strong>{slot.slotName}</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-slate-500)' }}>{slot.memberName}</div>
                    {slot.memberId === currentMember.id && <span style={{ color: 'var(--color-emerald-700)', fontSize: '0.75rem', fontWeight: 700 }}><CheckCircle2 size={12} /> Your slot</span>}
                  </td>
                  <td>{group.currency}{(slot.amountPerCycle || 0).toFixed(2)} / cycle</td>
                  <td><strong>{group.currency}{slot.expectedPoolAmount.toFixed(2)}</strong></td>
                  <td><span className={`status-pill ${slot.status}`}>{slot.status.replace('_', ' ')}</span></td>
                  <td style={{ minWidth: '300px' }}>
                    {slot.memberId === currentMember.id && slot.status !== 'upcoming' && slot.expectedPoolAmount > 0 ? (
                      <PayoutProofPanel
                        role="member"
                        slot={slot}
                        group={group}
                        agentId={group.agentId}
                        memberCode={currentMember.uniqueCode}
                      />
                    ) : slot.memberId !== currentMember.id ? (
                      <span style={{ color: 'var(--color-slate-500)' }}>Private member payout record</span>
                    ) : slot.status === 'upcoming' ? (
                      <span style={{ color: 'var(--color-slate-500)' }}>Receipt actions open on the due date</span>
                    ) : <span style={{ color: 'var(--color-slate-500)' }}>No payout is available for this cycle yet.</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
