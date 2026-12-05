import React, { useState, useEffect } from 'react';
import { useSusu } from '../../context/SusuContext';
import {
  ShieldCheck,
  CreditCard,
  Smartphone,
  Lock,
  CheckCircle2,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { DatabaseService } from '../../services/db';

interface AgentActivationPageProps {
  onNavigate: (path: string) => void;
}

export const AgentActivationPage: React.FC<AgentActivationPageProps> = ({ onNavigate }) => {
  const { agentAccount, activeAgentId, refreshAgentAccount, platformPaymentConfig } = useSusu();

  const [paymentMethod, setPaymentMethod] = useState<'momo' | 'card'>('momo');
  const [processing, setProcessing] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<'idle' | 'initializing' | 'verifying'>('idle');
  const [paymentError, setPaymentError] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const activated = agentAccount.isActivated;
  const [licenseId, setLicenseId] = useState(
    agentAccount.licenseNumber || `SUSU-AGT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`
  );

  const feeAmount = Number(platformPaymentConfig?.agentActivationFee ?? agentAccount.activationFeeAmount ?? 150);

  const verifyActivationPayment = async (reference: string) => {
    setProcessing(true);
    setPaymentStatus('verifying');
    setPaymentError('');
    try {
      const result = await DatabaseService.completeAgentActivation(reference);
      await refreshAgentAccount(result.agentId);
      setPaymentReference('');
      window.history.replaceState({}, '', window.location.pathname);
      confetti({ particleCount: 150, spread: 70, origin: { y: 0.6 } });
    } catch (error) {
      console.error('Unable to verify agent activation payment:', error);
      setPaymentError(error instanceof Error ? error.message : 'Unable to confirm this activation payment.');
      setPaymentReference(reference);
    } finally {
      setProcessing(false);
      setPaymentStatus('idle');
    }
  };

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.get('activation') !== 'return') return;

    const reference = query.get('reference') || query.get('trxref') || '';
    if (!reference) {
      setPaymentError('Paystack did not return a payment reference. Check your transaction before trying again.');
      return;
    }

    void verifyActivationPayment(reference);
  }, []);

  const handlePayActivation = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentError('');
    setPaymentStatus('initializing');
    setProcessing(true);

    try {
      if (!activeAgentId) throw new Error('No active agent account is selected. Sign in again and retry.');
      const checkoutUrl = await DatabaseService.initializeAgentActivation(activeAgentId, paymentMethod);
      window.location.assign(checkoutUrl);
    } catch (error) {
      setProcessing(false);
      setPaymentStatus('idle');
      setPaymentError(error instanceof Error ? error.message : 'Unable to start Paystack checkout.');
    }
  };

  return (
    <div style={{ maxWidth: '680px', margin: '2.5rem auto', paddingBottom: '3rem' }}>
      <div className="card" style={{ padding: '2.5rem 2rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div className="brand-logo" style={{ display: 'inline-flex', background: 'var(--color-emerald-950)', padding: '0.65rem', borderRadius: '14px', marginBottom: '0.75rem', border: '1px solid rgba(229, 169, 60, 0.3)' }}>
            <ShieldCheck size={36} color="#E5A93C" />
          </div>
          <div style={{ display: 'inline-block', background: 'var(--color-gold-100)', color: 'var(--color-gold-900)', padding: '0.25rem 0.85rem', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
            Registration Is Not Free
          </div>
          <h1 style={{ fontSize: '2.1rem', marginBottom: '0.4rem' }}>Agent Operating License & Service Activation</h1>
          <p style={{ color: 'var(--color-slate-600)', fontSize: '0.92rem', maxWidth: '520px', margin: '0 auto' }}>
            Pay your official service activation fee to unlock full agent privileges, invite members with unique codes, and manage group-specific contribution and payout schedules.
          </p>
        </div>

        {!activated ? (
          <div>
            {paymentError && (
              <div role="alert" style={{ background: '#fee2e2', color: '#991b1b', padding: '0.85rem 1rem', borderRadius: '10px', marginBottom: '1.25rem', fontSize: '0.88rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <AlertCircle size={18} />
                  <span>{paymentError}</span>
                </div>
                {paymentReference && (
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => void verifyActivationPayment(paymentReference)}
                    disabled={processing}
                    style={{ marginTop: '0.75rem' }}
                  >
                    Check payment again
                  </button>
                )}
              </div>
            )}
            <div style={{ background: 'var(--color-emerald-950)', color: '#fff', borderRadius: '16px', padding: '1.75rem', marginBottom: '2rem', position: 'relative', overflow: 'hidden', border: '1px solid rgba(229, 169, 60, 0.3)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <span style={{ fontSize: '0.78rem', color: 'var(--color-gold-400)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Annual Agent Platform Accreditation</span>
                  <h3 style={{ fontSize: '1.4rem', color: '#fff', margin: '0.2rem 0' }}>Vault Operating License Fee</h3>
                  <p style={{ fontSize: '0.8rem', color: 'var(--color-slate-300)' }}>Accredited Agent: <strong>{agentAccount.kycData?.fullName || `${agentAccount.firstName} ${agentAccount.surname}`}</strong></p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-slate-300)', textTransform: 'uppercase' }}>Total Due</span>
                  <div style={{ fontSize: '2.4rem', fontWeight: 800, color: '#fff', fontFamily: 'var(--font-heading)' }}>GH₵ {feeAmount}</div>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-gold-300)' }}>One-time annual fee</span>
                </div>
              </div>
              <div style={{ marginTop: '1.25rem', paddingTop: '1.25rem', borderTop: '1px solid rgba(255, 255, 255, 0.1)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.8rem', color: 'var(--color-slate-200)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><CheckCircle2 size={14} color="#E5A93C" /><span>Unique Member Invite Code Generator</span></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><CheckCircle2 size={14} color="#E5A93C" /><span>Locked Weekly Payout Rotation Calendar</span></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><CheckCircle2 size={14} color="#E5A93C" /><span>Automated Mon–Sun Payment Ledger</span></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><CheckCircle2 size={14} color="#E5A93C" /><span>Custom Agent Payout Destination</span></div>
              </div>
            </div>

            <form onSubmit={handlePayActivation}>
              <div style={{ marginBottom: '1.5rem' }}>
                <label className="form-label" style={{ fontWeight: 700, marginBottom: '0.6rem' }}>Select Payment Method:</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <button type="button" className={`role-btn ${paymentMethod === 'momo' ? 'active' : ''}`} style={{ padding: '0.85rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontSize: '0.9rem', borderRadius: '10px' }} onClick={() => setPaymentMethod('momo')}><Smartphone size={18} /> Mobile Money (MoMo)</button>
                  <button type="button" className={`role-btn ${paymentMethod === 'card' ? 'active' : ''}`} style={{ padding: '0.85rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontSize: '0.9rem', borderRadius: '10px' }} onClick={() => setPaymentMethod('card')}><CreditCard size={18} /> Bank Card (Visa / MC)</button>
                </div>
              </div>

              {paymentMethod === 'momo' ? (
                <div style={{ background: 'var(--color-slate-50)', padding: '1.25rem', borderRadius: '12px', border: '1px solid var(--color-slate-200)', marginBottom: '1.75rem' }}>
                  <p style={{ margin: 0, color: 'var(--color-slate-600)', fontSize: '0.85rem' }}>
                    Choose your mobile money network and enter your wallet number securely on Paystack.
                  </p>
                </div>
              ) : (
                <div style={{ background: 'var(--color-slate-50)', padding: '1.25rem', borderRadius: '12px', border: '1px solid var(--color-slate-200)', marginBottom: '1.75rem' }}>
                  <p style={{ margin: 0, color: 'var(--color-slate-600)', fontSize: '0.85rem' }}>
                    Card details are entered securely on Paystack’s hosted checkout.
                  </p>
                </div>
              )}

              <button type="submit" className="btn-gold" disabled={processing} style={{ width: '100%', justifyContent: 'center', padding: '1rem', fontSize: '1.05rem', boxShadow: 'var(--shadow-md)' }}>
                {processing ? (
                  <span>{paymentStatus === 'verifying' ? 'Verifying activation payment...' : 'Preparing secure Paystack checkout...'}</span>
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}><Lock size={18} /> Pay GH₵ {feeAmount} & Activate Agent Privileges</span>
                )}
              </button>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', marginTop: '1rem', fontSize: '0.7rem', color: 'var(--color-emerald-600)', fontWeight: 600 }}>
                <Lock size={12} /> Secure hosted checkout by Paystack
              </div>
            </form>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <div style={{ background: 'var(--color-emerald-100)', width: '72px', height: '72px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.25rem', border: '2px solid var(--color-emerald-300)' }}><CheckCircle2 size={42} color="var(--color-emerald-700)" /></div>
            <h2 style={{ fontSize: '1.8rem', color: 'var(--color-emerald-950)', marginBottom: '0.4rem' }}>Payment Received — Awaiting Admin Verification</h2>
            <p style={{ color: 'var(--color-slate-600)', fontSize: '0.9rem', maxWidth: '480px', margin: '0 auto 1.5rem' }}>Your activation payment has been verified. Our compliance team will now review your submitted KYC documents within <strong>24–48 hours</strong> and unlock your full agent privileges upon approval.</p>
            <div style={{ background: 'var(--color-gold-50)', border: '1px solid var(--color-gold-400)', borderRadius: '12px', padding: '1.25rem', marginBottom: '2rem', textAlign: 'left' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}><span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--color-gold-900)', textTransform: 'uppercase' }}>Official Operating License</span><span className="status-pill active" style={{ fontSize: '0.72rem' }}>ACTIVE & VERIFIED</span></div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--color-emerald-950)', fontFamily: 'var(--font-heading)' }}>License Number: {licenseId}</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--color-slate-600)', marginTop: '0.3rem' }}>Holder: <strong>{agentAccount.kycData?.fullName || `${agentAccount.firstName} ${agentAccount.surname}`}</strong> | Validity: 1 Year (Auto-Renewable)</div>
            </div>
            <button className="btn-gold" style={{ width: '100%', justifyContent: 'center', padding: '0.9rem', fontSize: '1rem' }} onClick={() => onNavigate('/agent/pending-approval')}>View Application Status <ArrowRight size={18} /></button>
          </div>
        )}
      </div>
    </div>
  );
};