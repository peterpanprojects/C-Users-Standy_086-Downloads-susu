import React, { useState, useEffect } from 'react';
import { useSusu } from '../../context/SusuContext';
import { ShieldCheck, CheckCircle2, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../../services/db';
import { getFrequencyLabel } from '../../utils/cycles';

interface InvitationSlot {
  id: string;
  memberId: string;
  slotName: string;
  amountPerCycle: number;
  payoutCycleNumber: number;
}

interface InviteAcceptPageProps {
  token: string;
  onNavigate: (path: string) => void;
}

export const InviteAcceptPage: React.FC<InviteAcceptPageProps> = ({ token, onNavigate }) => {
  const { acceptInviteToken, setRole, groups } = useSusu();

  const [loading, setLoading] = useState(true);
  const [inviteValid, setInviteValid] = useState(false);
  const [inviteData, setInviteData] = useState<any>(null);
  const [groupSlots, setGroupSlots] = useState<InvitationSlot[]>([]);
  const [slotLoadError, setSlotLoadError] = useState('');
  const [selectedCycles, setSelectedCycles] = useState<Record<string, number>>({});
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    const checkInvite = async () => {
      try {
        const { data, error } = await supabase.from('group_invites').select('*').eq('token', token).single();
        if (error || !data) {
          setInviteValid(false);
          return;
        }
        if ((data.expires_at && new Date(data.expires_at) < new Date()) || data.status !== 'pending') {
          setInviteValid(false);
          return;
        }

        setInviteData(data);
        setInviteValid(true);
        setName(data.member_name || '');
        setPhone(data.member_phone || '');

        const { data: slotRows, error: slotsError } = await supabase
          .from('member_slots')
          .select('id, member_id, group_id, slot_name, amount_per_cycle, amount_per_week, payout_cycle_number, payout_week')
          .eq('group_id', data.group_id);
        if (slotsError) {
          setSlotLoadError(`Could not load available payout cycles: ${slotsError.message}`);
          return;
        }

        const slots = (slotRows || []).map((slot) => ({
          id: slot.id,
          memberId: slot.member_id,
          slotName: slot.slot_name,
          amountPerCycle: Number(slot.amount_per_cycle ?? slot.amount_per_week),
          payoutCycleNumber: Number(slot.payout_cycle_number ?? slot.payout_week)
        }));
        setGroupSlots(slots);
        if (!slots.some((slot) => slot.memberId === data.member_id)) {
          setSlotLoadError('No payout slots were found for this invitation. Contact your agent.');
        }
      } catch (error) {
        setInviteValid(false);
        setSlotLoadError(error instanceof Error ? error.message : 'The invitation could not be checked.');
      } finally {
        setLoading(false);
      }
    };
    void checkInvite();
  }, [token]);

  const invitedSlots = groupSlots.filter((slot) => slot.memberId === inviteData?.member_id);
  const invitedGroup = groups.find((candidate) => candidate.id === inviteData?.group_id);

  useEffect(() => {
    if (!inviteData) return;
    setSelectedCycles((current) => {
      const next = { ...current };
      let changed = false;
      invitedSlots.forEach((slot) => {
        if (next[slot.id] === undefined) {
          next[slot.id] = slot.payoutCycleNumber;
          changed = true;
        }
      });
      return changed ? next : current;
    });
  }, [groupSlots, inviteData]);

  const cycleLimit = Math.max(0, ...groupSlots.map((slot) => slot.payoutCycleNumber)) + Math.max(1, invitedSlots.length);
  const getCycleOptions = (slotId: string): number[] => {
    const slot = invitedSlots.find((item) => item.id === slotId);
    if (!slot) return [];
    return Array.from({ length: cycleLimit }, (_, index) => index + 1).filter((cycleNumber) => {
      const occupiedByOtherSlot = groupSlots.some((item) => item.id !== slotId && item.payoutCycleNumber === cycleNumber);
      const selectedByOtherInviteSlot = invitedSlots.some((item) =>
        item.id !== slotId && selectedCycles[item.id] === cycleNumber
      );
      return !occupiedByOtherSlot && !selectedByOtherInviteSlot;
    });
  };
  const matchingMemberId = inviteData?.member_id;

  if (loading) {
    return (
      <div style={{ maxWidth: '480px', margin: '3rem auto', textAlign: 'center' }}>
        <div className="card" style={{ padding: '2.5rem 2rem' }}>Checking invitation...</div>
      </div>
    );
  }

  if (!inviteValid) {
    return (
      <div style={{ maxWidth: '480px', margin: '3rem auto', textAlign: 'center' }}>
        <div className="card" style={{ padding: '2.5rem 2rem' }}>
          <div className="brand-logo" style={{ display: 'inline-flex', background: 'var(--color-emerald-950)', padding: '0.6rem', borderRadius: '12px', marginBottom: '1rem' }}>
            <ShieldCheck size={32} color="#E5A93C" />
          </div>
          <h2 style={{ fontSize: '1.4rem' }}>Invitation Expired or Used</h2>
          <p style={{ color: 'var(--color-slate-600)', margin: '0.75rem 0 1.5rem', fontSize: '0.9rem' }}>
            This link is invalid, expired, or has already been used. One-time links can only be used once. Please ask your Agent for a new invitation.
          </p>
          <button className="btn-primary" onClick={() => onNavigate('/')}>Return to Home</button>
        </div>
      </div>
    );
  }

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccepting(true);
    try {
      const { data: fresh, error } = await supabase
        .from('group_invites')
        .select('status, expires_at')
        .eq('token', token)
        .single();
      if (error || !fresh || fresh.status !== 'pending') {
        alert('This invitation has already been used. Ask your agent for a new invitation.');
        setInviteValid(false);
        return;
      }
      if (fresh.expires_at && new Date(fresh.expires_at) < new Date()) {
        alert('This invitation has expired. Ask your agent for a new invitation.');
        setInviteValid(false);
        return;
      }

      const slotPayoutCycles = invitedSlots.map((slot) => ({
        slotId: slot.id,
        payoutCycleNumber: selectedCycles[slot.id] ?? slot.payoutCycleNumber
      }));
      const ok = await acceptInviteToken(token, name, phone, slotPayoutCycles);
      if (!ok) return;

      setAccepted(true);
      setTimeout(() => {
        setRole('member', matchingMemberId);
        onNavigate('/member/dashboard');
      }, 1500);
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div style={{ maxWidth: '480px', margin: '3rem auto' }}>
      <div className="card" style={{ padding: '2.5rem 2rem' }}>
        {!accepted ? (
          <>
            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
              <div className="brand-logo" style={{ display: 'inline-flex', background: 'var(--color-emerald-950)', padding: '0.6rem', borderRadius: '12px', marginBottom: '0.75rem' }}>
                <ShieldCheck size={32} color="#E5A93C" />
              </div>
              <h2 style={{ fontSize: '1.5rem' }}>Accept Susu Invitation</h2>
              <p style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)', marginTop: '0.25rem' }}>
                You have been invited to join <strong>{invitedGroup?.name || 'Susu Circle'}</strong>.
              </p>
            </div>

            <div style={{ background: 'var(--color-emerald-50)', border: '1px solid var(--color-emerald-200)', borderRadius: 'var(--radius-md)', padding: '1rem', marginBottom: '1.5rem', fontSize: '0.85rem', color: 'var(--color-emerald-950)' }}>
              <div style={{ marginBottom: '0.5rem' }}>Choose an available payout cycle for each of your slots:</div>
              {invitedSlots.map((slot) => (
                <div key={slot.id} style={{ display: 'grid', gridTemplateColumns: '1fr minmax(140px, auto)', gap: '0.75rem', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <span><strong>{slot.slotName}</strong> · {invitedGroup?.currency}{slot.amountPerCycle.toFixed(2)}/cycle</span>
                  <select
                    className="form-select"
                    aria-label={`Payout cycle for ${slot.slotName}`}
                    value={selectedCycles[slot.id] ?? slot.payoutCycleNumber}
                    onChange={(event) => setSelectedCycles((current) => ({ ...current, [slot.id]: Number(event.target.value) }))}
                  >
                    {getCycleOptions(slot.id).map((cycleNumber) => (
                      <option key={cycleNumber} value={cycleNumber}>Payout cycle {cycleNumber}</option>
                    ))}
                  </select>
                </div>
              ))}
              {slotLoadError && <div role="alert" style={{ color: 'var(--color-red-700)', marginTop: '0.5rem' }}>{slotLoadError}</div>}
              {invitedGroup && <small>{getFrequencyLabel(invitedGroup.contributionFrequency)} contributions</small>}
            </div>

            <form onSubmit={handleAccept}>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input type="text" className="form-input" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>

              <div className="form-group">
                <label className="form-label">Phone Number</label>
                <input type="tel" className="form-input" value={phone} onChange={(e) => setPhone(e.target.value)} required />
              </div>

              <div className="form-group">
                <label className="form-label">Create Password</label>
                <div style={{ position: 'relative' }}>
                  <input type={showPassword ? 'text' : 'password'} className="form-input" value={password} onChange={(e) => setPassword(e.target.value)} required style={{ paddingRight: '2.5rem' }} />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b', display: 'flex', padding: 0 }}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="btn-gold"
                disabled={accepting || invitedSlots.length === 0 || Boolean(slotLoadError)}
                style={{ width: '100%', justifyContent: 'center', padding: '0.85rem', fontSize: '1rem', marginTop: '1rem' }}
              >
                {accepting ? 'Accepting...' : 'Accept Invite & Join'} {!accepting && <ArrowRight size={18} />}
              </button>
            </form>
          </>
        ) : (
          <div style={{ textAlign: 'center', padding: '2rem 1rem' }}>
            <CheckCircle2 size={54} color="var(--color-emerald-600)" style={{ margin: '0 auto 1rem' }} />
            <h3 style={{ fontSize: '1.4rem', color: 'var(--color-emerald-950)', marginBottom: '0.5rem' }}>Invitation Accepted!</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)' }}>Welcome to {invitedGroup?.name || 'your Susu group'}. Redirecting to your member dashboard...</p>
          </div>
        )}
      </div>
    </div>
  );
};