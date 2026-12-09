import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import AuthShell from '../components/AuthShell.jsx';
import FormField from '../components/FormField.jsx';
import RoleTabs from '../components/RoleTabs.jsx';
import Button from '../components/Button.jsx';
import { IconAlertTriangle, IconArrowRight } from '../components/Icons.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState('owner');
  const [form, setForm] = useState({ fullName: '', email: '', password: '', businessName: '', joinCode: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={user.role === 'owner' ? '/dashboard' : '/staff'} replace />;
  }

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    setErrors({});
    setFormError('');
    setSubmitting(true);
    try {
      const createdUser = await register({ ...form, role });
      navigate(createdUser.role === 'owner' ? '/dashboard' : '/staff', { replace: true });
    } catch (err) {
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      badge="Free Forever Plan"
      title="Create your account"
      subtitle={role === 'owner' ? 'Launch your business queue workspace in under 2 minutes.' : 'Join your business counter team on QueueLess.'}
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-indigo-600 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <RoleTabs value={role} onChange={(r) => { setRole(r); setErrors({}); }} />
        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700"
          >
            <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}
        <FormField id="fullName" label="Full name" autoComplete="name" placeholder="Ayesha Khan" value={form.fullName} onChange={set} error={errors.fullName} />
        <FormField id="email" label="Email" type="email" autoComplete="email" placeholder="you@business.com" value={form.email} onChange={set} error={errors.email} />
        {role === 'owner' ? (
          <FormField id="businessName" label="Business name" placeholder="Sunrise Dental Clinic" value={form.businessName} onChange={set} error={errors.businessName} />
        ) : (
          <FormField id="joinCode" label="Business code" placeholder="e.g. 9F3A1C7B" value={form.joinCode} onChange={set} error={errors.joinCode} hint="Ask your business owner for this code shown in their dashboard." />
        )}
        <FormField id="password" label="Password" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={set} error={errors.password} hint="Include at least 1 letter and 1 number." />
        <Button type="submit" className="w-full mt-2" disabled={submitting}>
          <span>{submitting ? 'Creating account…' : 'Create account'}</span>
          {!submitting && <IconArrowRight className="h-4 w-4" />}
        </Button>
      </form>
    </AuthShell>
  );
}
