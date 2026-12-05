import React, { useState, useEffect } from 'react';
import { useSusu } from '../../context/SusuContext';
import { ShieldCheck, CheckCircle2, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../../services/db';
import { getFrequencyLabel } from '../../utils/cycles';

interface InviteAcceptPageProps {
  token: string;
  onNavigate: (path: string) => void;
}

export const InviteAcceptPage: React.FC<InviteAcceptPageProps> = ({ token, onNavigate }) => {
  const { acceptInviteToken, setRole, group, members, memberSlots } = useSusu();

  const [loading, setLoading] = useState(true);
  const [inviteValid, setInviteValid] = useState(false);
  const [inviteData, setInviteData] = useState<any>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [accepted, setAccepted] = useState(false);




useEffect(() => {
  const checkInvite = async () => {
    try {
      const { data, error } = await supabase.from('group_invites').select('*').eq('token', token).single();
      
      if (error || !data) {
        setInviteValid(false); setLoading(false); return;
      }

      // Expire after 7 days
      if (data.expires_at && new Date(data.expires_at) < new Date()) {
        setInviteValid(false); setLoading(false); return;
      }

      // 🔒 ONE-TIME: If not pending, it's used — block instantly
      if (data.status !== 'pending') {
        setInviteValid(false);
        setLoading(false);
        return;
      }

      setInviteData(data);
      setInviteValid(true);
      setName(data.member_name || '');
      setPhone(data.member_phone || '');
    } catch {
      setInviteValid(false);
    } finally {
      setLoading(false);
    }
  };
  checkInvite();
}, [token]);







  const matchingMember = members.find((m) => m.inviteToken === token) || { id: inviteData?.member_id } as any;
  const invitedSlots = memberSlots.filter((slot) => slot.memberId === matchingMember.id);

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

  const { data: fresh } = await supabase
    .from('group_invites')
    .select('status, expires_at')
    .eq('token', token)
    .single();

  if (!fresh || fresh.status !== 'pending') {
    alert("❌ This link has already been used! One-time link only.");
    setInviteValid(false);
    return;
  }

  if (fresh.expires_at && new Date(fresh.expires_at) < new Date()) {
    alert("❌ Link expired");
    setInviteValid(false);
    return;
  }

  const ok = await acceptInviteToken(token, name, phone);
  
  if (!ok) {
    alert("Failed to accept");
    setInviteValid(false);
    return;
  }

  setAccepted(true);
  setTimeout(() => {
    setRole('member', matchingMember.id || inviteData.member_id);
    onNavigate('/member/dashboard');
  }, 1500);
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
                You have been invited to join <strong>{group?.name || 'Susu Circle'}</strong>.
              </p>
            </div>

            <div style={{ background: 'var(--color-emerald-50)', border: '1px solid var(--color-emerald-200)', borderRadius: 'var(--radius-md)', padding: '1rem', marginBottom: '1.5rem', fontSize: '0.85rem', color: 'var(--color-emerald-950)' }}>
              <div style={{ marginBottom: '0.5rem' }}>Your agent assigned these contribution and payout slots:</div>
              {invitedSlots.map((slot) => (
                <div key={slot.id}><strong>{slot.slotName}</strong> · {group?.currency}{slot.amountPerCycle.toFixed(2)}/cycle · Payout cycle {slot.payoutCycleNumber}</div>
              ))}
              {group && <small>{getFrequencyLabel(group.contributionFrequency)} contributions</small>}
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

              <button type="submit" className="btn-gold" style={{ width: '100%', justifyContent: 'center', padding: '0.85rem', fontSize: '1rem', marginTop: '1rem' }}>
                Accept Invite & Join <ArrowRight size={18} />
              </button>
            </form>
          </>
        ) : (
          <div style={{ textAlign: 'center', padding: '2rem 1rem' }}>
            <CheckCircle2 size={54} color="var(--color-emerald-600)" style={{ margin: '0 auto 1rem' }} />
            <h3 style={{ fontSize: '1.4rem', color: 'var(--color-emerald-950)', marginBottom: '0.5rem' }}>Invitation Accepted!</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-slate-600)' }}>Welcome to {group?.name}. Redirecting to your member dashboard...</p>
          </div>
        )}
      </div>
    </div>
  );
};