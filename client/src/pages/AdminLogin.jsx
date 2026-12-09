import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import AuthShell from '../components/AuthShell.jsx';
import FormField from '../components/FormField.jsx';
import Button from '../components/Button.jsx';
import { IconAlertTriangle, IconShield, IconLock } from '../components/Icons.jsx';
import { useAdminAuth } from '../context/AdminAuthContext.jsx';

export default function AdminLogin() {
  const { admin, loading, login } = useAdminAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!loading && admin) {
    return <Navigate to="/admin" replace />;
  }

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(form);
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err.message || 'Invalid administrator credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      badge="Restricted Portal"
      title="Platform Admin Portal"
      subtitle="Sign in with an authorized platform administrator account."
      footer={
        <>
          Are you a business owner or staff member?{' '}
          <Link to="/login" className="font-semibold text-indigo-600 hover:underline">
            Go to Business Login
          </Link>
        </>
      }
    >
      <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-800">
        <IconShield className="h-4 w-4 shrink-0 text-indigo-600" />
        <span className="font-semibold">
          Restricted access. Public admin registration is disabled.
        </span>
      </div>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && (
          <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700">
            <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <FormField
          id="email"
          label="Admin Email"
          type="email"
          autoComplete="email"
          placeholder="admin@queueless.pk"
          value={form.email}
          onChange={set}
          required
        />
        <FormField
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          placeholder="Enter administrator password"
          value={form.password}
          onChange={set}
          required
        />
        <Button type="submit" className="w-full mt-2" disabled={submitting}>
          <IconLock className="h-4 w-4" />
          <span>{submitting ? 'Verifying…' : 'Sign in to Admin Panel'}</span>
        </Button>
      </form>
    </AuthShell>
  );
}
