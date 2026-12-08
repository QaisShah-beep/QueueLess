import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AuthShell from '../components/AuthShell.jsx';
import FormField from '../components/FormField.jsx';
import Button from '../components/Button.jsx';
import { api } from '../api.js';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [verifying, setVerifying] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [verifyError, setVerifyError] = useState('');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;
    async function verify() {
      if (!token) {
        setTokenValid(false);
        setVerifyError('Missing password reset token. Please request a new reset link.');
        setVerifying(false);
        return;
      }
      try {
        await api(`/auth/reset-password/verify?token=${encodeURIComponent(token)}`);
        if (active) setTokenValid(true);
      } catch (err) {
        if (active) {
          setTokenValid(false);
          setVerifyError(err.message || 'This password reset link is invalid or has expired.');
        }
      } finally {
        if (active) setVerifying(false);
      }
    }
    verify();
    return () => {
      active = false;
    };
  }, [token]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError('Password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await api('/auth/reset-password', {
        method: 'POST',
        body: { token, password, confirmPassword },
      });
      setSuccess(true);
    } catch (err) {
      setError(err.message || 'Failed to reset password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Reset Password"
      subtitle="Choose a strong new password for your Business Owner account."
      footer={
        <>
          <Link to="/login" className="font-semibold text-indigo-600 hover:underline">
            Return to Login
          </Link>
        </>
      }
    >
      {verifying ? (
        <div className="py-8 text-center text-xs text-slate-500">
          <div className="mx-auto mb-2 h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
          Verifying reset link…
        </div>
      ) : success ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <p className="font-bold">Password Updated</p>
            <p className="mt-1 text-xs text-emerald-800">
              Your password has been reset successfully. You can now sign in with your new password.
            </p>
          </div>
          <Button to="/login" variant="primary" className="w-full">
            Go to Login
          </Button>
        </div>
      ) : !tokenValid ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <p className="font-bold">Link Invalid or Expired</p>
            <p className="mt-1 text-xs text-red-700">{verifyError}</p>
          </div>
          <Button to="/forgot-password" variant="secondary" className="w-full">
            Request a New Reset Link
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}
          <FormField
            id="password"
            label="New Password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint="Use at least 8 characters with a letter and a number."
            required
          />
          <FormField
            id="confirmPassword"
            label="Confirm New Password"
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Updating password…' : 'Reset Password'}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
