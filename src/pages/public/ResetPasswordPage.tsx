import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, KeyRound } from 'lucide-react';
import { supabase } from '../../services/db';

interface ResetPasswordPageProps {
  onNavigate: (path: string) => void;
}

export const ResetPasswordPage: React.FC<ResetPasswordPageProps> = ({ onNavigate }) => {
  const [checkingLink, setCheckingLink] = useState(true);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!supabase) {
      setErrorMessage('Password recovery is unavailable because Supabase is not configured.');
      setCheckingLink(false);
      return;
    }

    let active = true;
    const { data: authListener } = supabase.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY' && active) {
        setRecoveryReady(true);
        setCheckingLink(false);
      }
    });

    const checkSession = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!active) return;
        if (data.session) {
          setRecoveryReady(true);
        } else {
          const query = new URLSearchParams(window.location.search);
          setErrorMessage(
            query.has('error') || query.has('error_code')
              ? 'This password reset link is invalid or has expired. Request a new reset link.'
              : 'Open the password reset link from your email to continue.'
          );
        }
      } catch (error) {
        if (active) {
          setErrorMessage(error instanceof Error ? error.message : 'Unable to validate this password reset link.');
        }
      } finally {
        if (active) setCheckingLink(false);
      }
    };

    void checkSession();
    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage('');
    if (!supabase || !recoveryReady) {
      setErrorMessage('Open a valid password reset link before setting a new password.');
      return;
    }
    if (password.length < 8) {
      setErrorMessage('Use a password with at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('The passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setCompleted(true);
      window.history.replaceState({}, '', window.location.pathname);
    } catch (error) {
      console.error('Unable to update password:', error);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to update your password.');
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
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: '0.35rem' }}>
            {completed ? 'Password updated' : 'Set a new password'}
          </h1>
          <p style={{ fontSize: '0.88rem', color: 'var(--color-slate-600)' }}>
            {completed
              ? 'Your password has been changed. Continue to your Susu account.'
              : 'Choose a new password for your agent account.'}
          </p>
        </div>

        {errorMessage && (
          <div role="alert" style={{ padding: '0.75rem 1rem', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626', borderRadius: '8px', fontSize: '0.85rem', marginBottom: '1.25rem', display: 'flex', gap: '0.5rem' }}>
            <AlertCircle size={16} /> <span>{errorMessage}</span>
          </div>
        )}

        {checkingLink ? (
          <p role="status" style={{ textAlign: 'center', color: 'var(--color-slate-600)' }}>Checking your secure reset link...</p>
        ) : completed ? (
          <button type="button" className="btn-gold" onClick={() => onNavigate('/')} style={{ width: '100%', justifyContent: 'center', padding: '0.85rem', fontSize: '1rem' }}>
            Continue to Susu <ArrowRight size={18} />
          </button>
        ) : recoveryReady ? (
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="new-password">New password</label>
              <input
                id="new-password"
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                value={password}
                onChange={event => setPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="confirm-password">Confirm new password</label>
              <input
                id="confirm-password"
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                value={confirmPassword}
                onChange={event => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--color-slate-600)', fontSize: '0.82rem', margin: '0.75rem 0 1rem' }}>
              <input type="checkbox" checked={showPassword} onChange={event => setShowPassword(event.target.checked)} />
              Show password
            </label>
            <button type="submit" className="btn-gold" disabled={loading} style={{ width: '100%', justifyContent: 'center', padding: '0.85rem', fontSize: '1rem' }}>
              {loading ? 'Updating password...' : 'Update password'}
            </button>
          </form>
        ) : (
          <button type="button" className="btn-gold" onClick={() => onNavigate('/forgot-password')} style={{ width: '100%', justifyContent: 'center', padding: '0.85rem', fontSize: '1rem' }}>
            Request a new reset link
          </button>
        )}
      </div>
    </div>
  );
};
