import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import AuthShell from '../components/AuthShell.jsx';
import FormField from '../components/FormField.jsx';
import Button from '../components/Button.jsx';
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
      title="Platform Admin Portal"
      subtitle="Sign in with an authorized administrator account."
      footer={
        <>
          Are you a business owner or staff member?{' '}
          <Link to="/login" className="font-semibold text-indigo-600 hover:underline">
            Go to Business Login
          </Link>
        </>
      }
    >
      <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-800">
        <svg className="h-4 w-4 shrink-0 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
          />
        </svg>
        <span className="font-semibold">
          Restricted access. Public admin registration is disabled.
        </span>
      </div>

      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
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
        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? 'Verifying…' : 'Sign in to Admin Panel'}
        </Button>
      </form>
    </AuthShell>
  );
}
