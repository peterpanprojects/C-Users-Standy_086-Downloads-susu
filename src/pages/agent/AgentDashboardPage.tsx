import React, { useState, useEffect } from 'react';

import { useSusu } from '../../context/SusuContext';
import { getWeekDays, formatShortDate, getDayOfWeekShort, getCycleWeekStart, getCycleWeekNumber, formatDateStr } from '../../utils/dates';
import { getSlotDailyAmount } from '../../utils/rotation';
import { Banknote, Users, Calendar, ArrowUpRight, CheckCircle2, Clock, AlertCircle, Plus, CreditCard, Sliders, Layers, MessageCircle } from 'lucide-react';
import { InviteMemberModal } from '../../components/agent/InviteMemberModal';
import { ManualPayModal } from '../../components/agent/ManualPayModal';
import { CreateGroupModal } from '../../components/agent/CreateGroupModal';
import { AgentMessaging } from '../../components/agent/AgentMessaging';

interface AgentDashboardPageProps {
  onNavigate: (path: string) => void;
}

export const AgentDashboardPage: React.FC<AgentDashboardPageProps> = ({ onNavigate }) => {
 const {
    group,
    groups,
    myGroups,
    agentPaymentConfig,
    activeGroupId,
    setActiveGroupId,
    members,
    memberSlots,
    schedule,
    payments,
    remindMember
  } = useSusu();

  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [manualPayModalOpen, setManualPayModalOpen] = useState(false);
  const [createGroupModalOpen, setCreateGroupModalOpen] = useState(false);
  const [selectedMemberForCash, setSelectedMemberForCash] = useState<string>('');
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupAmount, setNewGroupAmount] = useState(20);
  const [newGroupCurrency, setNewGroupCurrency] = useState('GH₵');
  const [activeTab, setActiveTab] = useState<'overview' | 'messages'>('overview');
  
  // --- Paystack Payout Status - from SusuContext ---
const payoutMomo = agentPaymentConfig?.momoNumber || '';
const payoutSubaccount = agentPaymentConfig?.paystackSubaccountCode || '';
const maskedMomo = payoutMomo ? payoutMomo.slice(0, 3) + '****' + payoutMomo.slice(-3) : null;
const isConnected = !!payoutSubaccount || !!payoutMomo;

  const currentGroupMembers = members.filter((m) => m.groupId === group.id);
  const currentGroupSlots = memberSlots.filter((slot) => slot.groupId === group.id && slot.status !== 'defaulted');
  const activeMonday = getCycleWeekStart(group.cycleStartDate);
  const currentWeekNumber = getCycleWeekNumber(group.cycleStartDate);
  const currentWeekSlots = schedule.filter((slot) => slot.weekNumber === currentWeekNumber && slot.slotId);
  const currentWeekDays = getWeekDays(activeMonday);
  const todayStr = formatDateStr(new Date());
  const totalExpectedThisWeek = currentGroupSlots.reduce((total, slot) => total + slot.amountPerWeek, 0);
  const currentWeekPayments = payments.filter((p) => p.groupId === group.id && currentWeekDays.includes(p.paymentDate));
  const totalCollectedThisWeek = currentWeekPayments.filter((p) => p.status === 'paid').reduce((acc, p) => acc + p.amount, 0);
  const collectionPercentage = Math.round((totalCollectedThisWeek / (totalExpectedThisWeek || 1)) * 100) || 0;
  const nextPayoutLabel = currentWeekSlots.length
    ? currentWeekSlots.map((slot) => `${slot.slotName} (${slot.memberName})`).join(', ')
    : 'No payout scheduled this week';
  const currentWeekPayoutTotal = currentWeekSlots.reduce((total, slot) => total + slot.expectedPoolAmount, 0);
  const agentGroupsList = myGroups;

  return (
    <div className="agent-dashboard">
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem', background: '#f1f5f9', padding: '4px', borderRadius: '12px', width: 'fit-content' }}>
        <button onClick={() => setActiveTab('overview')} style={{ padding: '0.6rem 1.2rem', borderRadius: '8px', border: 'none', fontWeight: 600, cursor: 'pointer', background: activeTab==='overview'?'white':'transparent', boxShadow: activeTab==='overview'?'0 1px 3px rgba(0,0,0,0.1)':'none' }}>Overview</button>
        <button onClick={() => setActiveTab('messages')} style={{ padding: '0.6rem 1.2rem', borderRadius: '8px', border: 'none', fontWeight: 600, cursor: 'pointer', background: activeTab==='messages'?'white':'transparent', boxShadow: activeTab==='messages'?'0 1px 3px rgba(0,0,0,0.1)':'none', display: 'flex', alignItems: 'center', gap: '6px' }}><MessageCircle size={16}/> Messages</button>
      </div>

      {activeTab === 'messages'? (
        <AgentMessaging />
      ) : (
        <>
      <div className="dashboard-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
            <span className="badge-agent">AGENT ORGANIZER PANEL</span>
            {agentGroupsList.length > 1 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '2px 8px' }}>
                <Layers size={14} color="#b45309" />
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#92400e' }}>Switch Circle:</span>
                <select value={activeGroupId || group.id} onChange={(e) => setActiveGroupId(e.target.value)} style={{ fontSize: '0.8rem', fontWeight: 700, border: 'none', background: 'transparent', color: 'var(--color-emerald-950)', cursor: 'pointer', outline: 'none', padding: '2px 4px' }}>
                  {agentGroupsList.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.currency}{g.fixedDailyAmount}/d)</option>)}
                </select>
              </div>
            )}
            <button onClick={() => onNavigate('/agent/groups')} style={{ background: 'none', border: 'none', color: 'var(--color-emerald-700)', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', padding: 0 }}>View All ({agentGroupsList.length})</button>
          </div>
          <h1>{group.name}</h1>
          <p style={{ color: 'var(--color-slate-600)', fontSize: '0.9rem' }}>Cycle Start: <strong>{group.cycleStartDate}</strong> | Daily: <strong>{group.currency}{group.fixedDailyAmount}/day</strong></p>
        </div>
        <div className="dashboard-actions">
          <button className="btn-gold" onClick={() => setCreateGroupModalOpen(true)}><Plus size={16} /> + New Group</button>
          <button className="btn-outline" onClick={() => onNavigate('/agent/settings')}><Sliders size={16} /> Set Amount</button>
          <button className="btn-outline" onClick={() => onNavigate('/agent/calendar')}><Calendar size={16} /> Calendar</button>
          <button className="btn-outline" onClick={() => onNavigate('/agent/payment-config')}><CreditCard size={16} /> Payment Config</button>
          <button className="btn-gold" onClick={() => setInviteModalOpen(true)}><Plus size={16} /> Invite</button>
          <button className="btn-primary" onClick={() => setManualPayModalOpen(true)}><Banknote size={16} /> Cash Override</button>
        </div>
      </div>

      <div className="card" style={{ padding: '1rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', borderLeft: isConnected ? '4px solid #059669' : '4px solid #ef4444', background: isConnected ? '#ecfdf5' : '#fef2f2' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ fontSize: '1.8rem' }}>💰</div>
          <div>
            <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>Payout Account</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)' }}>
              MoMo: <strong>{maskedMomo || 'Not set'}</strong>
              {payoutSubaccount && <span> • Subaccount: <strong>{payoutSubaccount}</strong></span>}
            </div>
          </div>
        </div>
        <div>
          {isConnected ? (
            <span style={{ background: '#059669', color: 'white', padding: '6px 12px', borderRadius: '999px', fontSize: '0.8rem', fontWeight: 700 }}>{payoutSubaccount ? '✅ Connected - Paystack Verified' : '✅ Connected - MoMo Saved'}</span>
          ) : (
            <span style={{ background: '#ef4444', color: 'white', padding: '6px 12px', borderRadius: '999px', fontSize: '0.8rem', fontWeight: 700 }}>❌ Not Connected - Contact Super Admin</span>
          )}
        </div>
      </div>

      <div className="metrics-grid">
        <div className="card metric-card">
          <div className="metric-header"><span className="metric-title">Collected This Week</span><Banknote size={20} color="var(--color-emerald-700)" /></div>
          <div className="metric-value">{group.currency}{totalCollectedThisWeek.toLocaleString()}<span className="metric-total">/ {group.currency}{totalExpectedThisWeek.toLocaleString()}</span></div>
          <div className="progress-bar-bg"><div className="progress-bar-fill" style={{ width: `${collectionPercentage}%` }} /></div>
          <span className="metric-sub">{collectionPercentage}% collected</span>
        </div>
        <div className="card metric-card">
          <div className="metric-header"><span className="metric-title">Current Payout Recipient</span><Calendar size={20} color="var(--color-gold-600)" /></div>
          <div className="metric-value" style={{ fontSize: '1.4rem' }}>{nextPayoutLabel}</div>
          <div className="metric-sub" style={{ color: 'var(--color-gold-700)', fontWeight: 600 }}>Week #{currentWeekNumber} · {group.currency}{currentWeekPayoutTotal.toLocaleString()} scheduled</div>
        </div>
        <div className="card metric-card">
          <div className="metric-header"><span className="metric-title">Group Members</span><Users size={20} color="var(--color-emerald-700)" /></div>
          <div className="metric-value">{currentGroupMembers.length} Members</div>
          <div className="metric-sub" style={{ color: 'var(--color-emerald-800)', fontWeight: 600 }}>{currentGroupMembers.length > 0? 'Active Rotation' : 'No members'}</div>
        </div>
      </div>

      <div className="card" style={{ marginTop: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <div><h3 style={{ fontSize: '1.2rem' }}>Active Week Payment Matrix</h3><p style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)' }}>Week #{currentWeekNumber} ({activeMonday} to {currentWeekDays[6]})</p></div>
          <button className="btn-outline" style={{ fontSize: '0.8rem' }} onClick={() => onNavigate('/agent/payments')}>View Ledger <ArrowUpRight size={14} /></button>
        </div>
        <div className="table-responsive">
          <table className="data-table">
            <thead><tr><th>Member</th>{currentWeekDays.map(dStr => <th key={dStr} style={{ textAlign: 'center' }}>{getDayOfWeekShort(dStr)}<br/><span style={{ fontSize: '0.7rem', fontWeight: 400 }}>{formatShortDate(dStr)}</span></th>)}<th style={{ textAlign: 'right' }}>Total</th></tr></thead>
            <tbody>
              {currentGroupMembers.length === 0? <tr><td colSpan={currentWeekDays.length + 2} style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>No members yet. Click + Invite.</td></tr> : currentGroupMembers.map((mem) => {
                const memWeekPayments = payments.filter(p => p.memberId === mem.id && currentWeekDays.includes(p.paymentDate));
                const memSlots = currentGroupSlots.filter((slot) => slot.memberId === mem.id);
                const memPaidTotal = memWeekPayments.filter((payment) => payment.status === 'paid').reduce((total, payment) => total + payment.amount, 0);
                return (
                  <tr key={mem.id}>
                    <td><div style={{ fontWeight: 700, cursor: 'pointer' }} onClick={() => onNavigate(`/agent/members/${mem.id}`)}>{mem.name}</div><span style={{ fontSize: '0.75rem', color: 'var(--color-slate-500)' }}>{memSlots.length} slot{memSlots.length === 1 ? '' : 's'}</span></td>
                    {currentWeekDays.map(dStr => {
                      const dayPayments = memWeekPayments.filter((payment) => payment.paymentDate === dStr && payment.status === 'paid');
                      const due = memSlots.reduce((total, slot) => total + getSlotDailyAmount(slot, dStr), 0);
                      const paid = dayPayments.reduce((total, payment) => total + payment.amount, 0);
                      const status = due > 0 && paid + 0.001 >= due
                        ? 'paid'
                        : due > 0 && dStr < todayStr
                          ? 'missed'
                          : 'pending';
                      return (
                        <td key={dStr} style={{ textAlign: 'center' }}>
                          {status === 'paid'? <span className="status-pill paid"><CheckCircle2 size={12} /> Paid</span> : status === 'missed'? <span className="status-pill missed"><AlertCircle size={12} /> Missed</span> : (
                            <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                              <button className="status-pill pending" style={{ cursor: 'pointer' }} onClick={() => { setSelectedMemberForCash(mem.id); setManualPayModalOpen(true); }}><Clock size={12} /> Pending</button>
                              <button onClick={() => remindMember(mem.id)} style={{ fontSize: '0.7rem', padding: '3px 8px', borderRadius: '999px', border: '1px solid #f59e0b', background: '#fffbeb', color: '#b45309', cursor: 'pointer', fontWeight: 600 }}>🔔 Remind</button>
                            </div>
                          )}
                        </td>
                      );
                    })}
                    <td style={{ textAlign: 'right', fontWeight: 800 }}>{group.currency}{memPaidTotal}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      <InviteMemberModal isOpen={inviteModalOpen} onClose={() => setInviteModalOpen(false)} />
      <ManualPayModal isOpen={manualPayModalOpen} onClose={() => setManualPayModalOpen(false)} defaultMemberId={selectedMemberForCash} />
      <CreateGroupModal isOpen={createGroupModalOpen} onClose={() => setCreateGroupModalOpen(false)} onSuccess={(newId) => setActiveGroupId(newId)} />

      <style>{`
       .agent-dashboard{display:flex;flex-direction:column;gap:1rem}
       .dashboard-header{display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:1rem;margin-bottom:1rem}
       .badge-agent{background:var(--color-gold-100);color:var(--color-gold-700);padding:0.2rem 0.6rem;border-radius:8px;font-size:0.7rem;font-weight:800;display:inline-block;margin-bottom:0.4rem}
       .dashboard-actions{display:flex;gap:0.75rem;flex-wrap:wrap}
       .metrics-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:1.5rem}
       .metric-card{display:flex;flex-direction:column;justify-content:space-between}
       .metric-header{display:flex;justify-content:space-between;align-items:center}
       .metric-title{font-size:0.85rem;font-weight:600;color:var(--color-slate-600)}
       .metric-value{font-size:1.8rem;font-weight:800;color:var(--color-emerald-950);margin:0.5rem 0}
       .metric-total{font-size:1rem;color:var(--color-slate-500);font-weight:500}
       .progress-bar-bg{background:var(--color-slate-200);height:6px;border-radius:999px;overflow:hidden;margin-bottom:0.5rem}
       .progress-bar-fill{background:var(--color-emerald-600);height:100%}
       .metric-sub{font-size:0.75rem;color:var(--color-slate-500)}
        @media(max-width:900px){.metrics-grid{grid-template-columns:1fr}}
      `}</style>
    </div>
  );
};