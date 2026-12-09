import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import AuthShell from '../components/AuthShell.jsx';
import FormField from '../components/FormField.jsx';
import RoleTabs from '../components/RoleTabs.jsx';
import Button from '../components/Button.jsx';
import { IconAlertTriangle, IconArrowRight } from '../components/Icons.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function Login() {
  const { user, login, suspendedMessage, clearSuspendedMessage } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState('owner');
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={user.role === 'owner' ? '/dashboard' : '/staff'} replace />;
  }

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    clearSuspendedMessage?.();
    setSubmitting(true);
    try {
      const loggedUser = await login({ ...form, role });
      navigate(loggedUser.role === 'owner' ? '/dashboard' : '/staff', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      badge="Workspace Access"
      title="Welcome back"
      subtitle="Sign in to manage queues, staff counters, and real-time traffic."
      footer={
        <>
          New to QueueLess?{' '}
          <Link to="/register" className="font-semibold text-indigo-600 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <RoleTabs value={role} onChange={setRole} />

        {(error || suspendedMessage) && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700"
          >
            <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error || suspendedMessage}</span>
          </div>
        )}

        <FormField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@business.com"
          value={form.email}
          onChange={set}
          required
        />
        <FormField
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          placeholder="Your password"
          value={form.password}
          onChange={set}
          required
        />
        <Button type="submit" className="w-full" disabled={submitting}>
          <span>{submitting ? 'Signing in…' : 'Sign in'}</span>
          {!submitting && <IconArrowRight className="h-4 w-4" />}
        </Button>

        {role === 'owner' && (
          <div className="pt-1 text-center">
            <Link to="/forgot-password" className="text-xs font-semibold text-indigo-600 hover:underline">
              Forgot Password?
            </Link>
          </div>
        )}
      </form>
    </AuthShell>
  );
}
