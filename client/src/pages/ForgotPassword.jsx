import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthShell from '../components/AuthShell.jsx';
import FormField from '../components/FormField.jsx';
import Button from '../components/Button.jsx';
import { IconAlertTriangle, IconCheckCircle, IconLock } from '../components/Icons.jsx';
import { api } from '../api.js';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setConfirmation('');

    if (!email.trim()) {
      setError('Enter your registered Business Owner email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api('/auth/forgot-password', {
        method: 'POST',
        body: { email: email.trim() },
      });
      setConfirmation(
        res.message ||
          'If a registered Business Owner account matches that email, password reset instructions have been prepared.'
      );
    } catch (err) {
      setError(err.message || 'Unable to process password reset request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      badge="Account Recovery"
      title="Forgot Password"
      subtitle="Business Owners can request a secure single-use password reset link."
      footer={
        <>
          Remember your password?{' '}
          <Link to="/login" className="font-semibold text-indigo-600 hover:underline">
            Return to Login
          </Link>
        </>
      }
    >
      {confirmation ? (
        <div className="space-y-5">
          <div
            role="status"
            className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-sm text-emerald-900 space-y-2"
          >
            <div className="flex items-center gap-2 font-bold">
              <IconCheckCircle className="h-4 w-4 text-emerald-600" />
              <span>Reset Request Received</span>
            </div>
            <p className="text-xs leading-relaxed text-emerald-800">{confirmation}</p>
            <p className="text-[11px] text-emerald-700 border-t border-emerald-200/70 pt-2">
              Note: Email delivery is not configured yet in this environment. In local development,
              check the backend terminal logs for your single-use reset link.
            </p>
          </div>
          <Button to="/login" variant="primary" className="w-full">
            Return to Login
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          {error && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700">
              <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <FormField
            id="email"
            label="Registered Business Owner Email"
            type="email"
            autoComplete="email"
            placeholder="owner@business.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Button type="submit" className="w-full" disabled={submitting}>
            <IconLock className="h-4 w-4" />
            <span>{submitting ? 'Submitting request…' : 'Send Reset Instructions'}</span>
          </Button>
          <div className="text-center">
            <Link to="/login" className="text-xs font-semibold text-slate-500 hover:text-indigo-600">
              ← Back to Login
            </Link>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
