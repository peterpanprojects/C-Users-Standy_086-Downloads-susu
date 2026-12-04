import React from 'react';
import { useSusu } from '../../context/SusuContext';
import { Banknote, CheckCircle2 } from 'lucide-react';
import { getWeekDateRangeFormatted } from '../../utils/dates';

export const RotationCalendarPage: React.FC = () => {
  const { schedule, group, myGroups, activeGroupId, setActiveGroupId, markSlotPaidOut } = useSusu();

  if (!group) {
    return <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--color-slate-500)' }}>No group found. Please create or select a Susu group first.</div>;
  }

  const handleManualPayout = async (slotId: string, slotName: string, memberName: string, amount: number) => {
    const confirmed = window.confirm(
      `MANUAL PAYOUT CONFIRMATION\n\nDid you give ${group.currency}${amount.toFixed(2)} CASH / MoMo to ${slotName} (${memberName})?\n\nThis marks only this slot as paid out.`
    );
    if (!confirmed) return;
    try {
      await markSlotPaidOut(slotId);
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Unable to record this payout.');
    }
  };

  return (
    <div className="rotation-calendar-page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
        <div>
          <span className="badge-agent">SLOT PAYOUT TRACKER</span>
          {myGroups.length > 1 && (
            <div style={{ marginTop: '0.5rem' }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#92400e' }}>Circle: </label>
              <select value={activeGroupId || group.id} onChange={(event) => setActiveGroupId(event.target.value)}>
                {myGroups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
          )}
          <h1 style={{ fontSize: '2rem', margin: '0.5rem 0 0.35rem' }}>Weekly Slot Payouts</h1>
          <p style={{ color: 'var(--color-slate-600)', fontSize: '0.9rem', margin: 0 }}>
            Each slot is a separate payout. Different members may share the same week; paying one slot does not mark another paid.
          </p>
        </div>
      </div>

      <div style={{ background: 'var(--color-emerald-50)', border: '1px solid var(--color-emerald-300)', borderRadius: 'var(--radius-md)', padding: '1rem 1.25rem', marginBottom: '1.5rem', fontSize: '0.85rem', color: 'var(--color-emerald-950)' }}>
        <strong>Manual payout flow:</strong> Send the payout to the named slot owner, then mark only that slot as paid out.
      </div>

      <div className="card">
        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Week</th>
                <th>Date Range</th>
                <th>Slot (Real Person)</th>
                <th>Weekly Contribution</th>
                <th>Expected Payout</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {schedule.length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--color-slate-500)' }}>No payout slots configured yet.</td></tr>
              ) : schedule.map((slot) => (
                <tr key={slot.id} style={{ backgroundColor: slot.status === 'current' ? 'var(--color-gold-100)' : undefined }}>
                  <td><strong>Week {slot.weekNumber}</strong></td>
                  <td>
                    <strong>{getWeekDateRangeFormatted(slot.weekStartDate)}</strong>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-slate-500)' }}>{slot.weekStartDate} to {slot.weekEndDate}</div>
                  </td>
                  <td><strong>{slot.slotId ? `${slot.slotName} (${slot.memberName})` : 'Available Week'}</strong></td>
                  <td>{slot.slotId ? `${group.currency}${(slot.amountPerWeek || 0).toFixed(2)}` : '—'}</td>
                  <td><strong>{slot.slotId ? `${group.currency}${slot.expectedPoolAmount.toFixed(2)}` : '—'}</strong></td>
                  <td><span className={`status-pill ${slot.status}`}>{slot.status.replace('_', ' ')}</span></td>
                  <td style={{ textAlign: 'right' }}>
                    {slot.slotId && slot.status !== 'paid_out' && (slot.status === 'current' || slot.status === 'overdue') ? (
                      <button className="btn-gold" onClick={() => void handleManualPayout(slot.slotId!, slot.slotName || 'Slot', slot.memberName, slot.expectedPoolAmount)}>
                        <Banknote size={15} /> Mark Paid Out
                      </button>
                    ) : slot.slotId && slot.status === 'paid_out' ? (
                      <span style={{ color: 'var(--color-emerald-700)', fontWeight: 700 }}><CheckCircle2 size={14} /> Paid</span>
                    ) : <span style={{ color: 'var(--color-slate-400)' }}>Not assigned</span>}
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
