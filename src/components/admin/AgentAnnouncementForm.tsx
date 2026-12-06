import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { useSusu } from '../../context/SusuContext';

export const AgentAnnouncementForm: React.FC = () => {
  const { agents, broadcastAgentNotification } = useSusu();
  const [recipient, setRecipient] = useState('all');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    setIsSending(true);
    try {
      await broadcastAgentNotification(recipient, title, message);
      setFeedback({ type: 'success', text: recipient === 'all' ? 'Announcement sent to all agents.' : 'Message sent to the selected agent.' });
      setTitle('');
      setMessage('');
    } catch (error) {
      setFeedback({ type: 'error', text: error instanceof Error ? error.message : 'Could not send this announcement.' });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <form className="card" onSubmit={handleSubmit} style={{ display: 'grid', gap: '0.85rem' }}>
      <div>
        <h3 style={{ margin: 0, color: 'var(--color-emerald-950)' }}>Notify Agents</h3>
        <p style={{ margin: '0.25rem 0 0', color: 'var(--color-slate-600)', fontSize: '0.85rem' }}>
          Send a message that appears in the recipient&apos;s notification bell.
        </p>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="agent-announcement-recipient">Recipient</label>
        <select
          id="agent-announcement-recipient"
          className="form-select"
          value={recipient}
          onChange={(event) => setRecipient(event.target.value)}
          disabled={isSending || agents.length === 0}
        >
          <option value="all">All agents ({agents.length})</option>
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {`${agent.firstName} ${agent.surname}`.trim() || agent.email}
            </option>
          ))}
        </select>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="agent-announcement-title">Title</label>
        <input
          id="agent-announcement-title"
          className="form-input"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={100}
          required
          disabled={isSending}
        />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="agent-announcement-message">Message</label>
        <textarea
          id="agent-announcement-message"
          className="form-input"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={1000}
          rows={4}
          required
          disabled={isSending}
        />
      </div>
      {feedback && (
        <div role={feedback.type === 'error' ? 'alert' : 'status'} style={{
          color: feedback.type === 'error' ? '#991b1b' : '#166534',
          background: feedback.type === 'error' ? '#fee2e2' : '#dcfce7',
          padding: '0.7rem 0.9rem',
          borderRadius: '8px'
        }}>
          {feedback.text}
        </div>
      )}
      <button className="btn-gold" type="submit" disabled={isSending || agents.length === 0}>
        <Send size={16} /> {isSending ? 'Sending...' : 'Send Notification'}
      </button>
    </form>
  );
};
