import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, KeyRound, Mail } from 'lucide-react';
import { supabase } from '../../services/db';

interface ForgotPasswordPageProps {
  onNavigate: (path: string) => void;
}

export const ForgotPasswordPage: React.FC<ForgotPasswordPageProps> = ({ onNavigate }) => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage('');
    if (!supabase) {
      setErrorMessage('Password recovery is unavailable because Supabase is not configured.');
      return;
    }

    setLoading(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const { data: agent, error: lookupError } = await supabase
        .from('agent_accounts')
        .select('id')
        .eq('email', normalizedEmail)
        .maybeSingle();
      if (lookupError) throw lookupError;
      const adminEmail = (import.meta.env.VITE_SUPER_ADMIN_EMAIL || 'admin@susu.platform').trim().toLowerCase();
      if (agent || normalizedEmail === adminEmail) {
        const appUrl = import.meta.env.VITE_APP_URL || 'https://c-users-standy-086-downloads-susu.vercel.app';
        const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
          redirectTo: new URL('/reset-password', appUrl).toString()
        });
        if (error) throw error;
      }
      setSent(true);
    } catch (error) {
      console.error('Unable to request a password reset:', error);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to send a password reset email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '480px', margin: '2.5rem auto', padding: '0 1rem' }}>
      <div className="card" style={{ padding: '2.5rem 2rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
          <div className="brand-logo" style={{ display: 'inline-flex', background: 'var(--color-emerald-950)', padding: '0.65rem', borderRadius: '14px', marginBottom: '0.75rem', border: '1px solid rgba(229, 169, 60, 0.3)' }}>
            <KeyRound size={30} color="#E5A93C" />
          </div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: '0.35rem' }}>Forgot your password?</h1>
          <p style={{ fontSize: '0.88rem', color: 'var(--color-slate-600)' }}>
            Enter your agent or Super Admin account email and we’ll send you a secure password reset link.
          </p>
        </div>

        {errorMessage && (
          <div role="alert" style={{ padding: '0.75rem 1rem', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626', borderRadius: '8px', fontSize: '0.85rem', marginBottom: '1.25rem', display: 'flex', gap: '0.5rem' }}>
            <AlertCircle size={16} /> <span>{errorMessage}</span>
          </div>
        )}

        {sent ? (
          <div role="status" style={{ padding: '1rem', background: '#dcfce7', border: '1px solid #86efac', color: '#166534', borderRadius: '8px', fontSize: '0.9rem', lineHeight: 1.5 }}>
            If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="reset-email">Agent or administrator email</label>
              <div style={{ position: 'relative' }}>
                <input
                  id="reset-email"
                  type="email"
                  className="form-input"
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                />
                <Mail size={16} style={{ position: 'absolute', right: '12px', top: '14px', color: '#888' }} />
              </div>
            </div>
            <button type="submit" className="btn-gold" disabled={loading} style={{ width: '100%', justifyContent: 'center', padding: '0.85rem', fontSize: '1rem', marginTop: '1rem' }}>
              {loading ? 'Sending reset link...' : 'Send reset link'}
            </button>
          </form>
        )}

        <button type="button" onClick={() => onNavigate('/login')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', width: '100%', marginTop: '1.5rem', padding: '0.65rem', border: 'none', background: 'transparent', color: 'var(--color-emerald-800)', fontWeight: 700, cursor: 'pointer' }}>
          <ArrowLeft size={16} /> Back to sign in
        </button>
      </div>
    </div>
  );
};
