import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import AuthShell from '../components/AuthShell.jsx';
import FormField from '../components/FormField.jsx';
import RoleTabs from '../components/RoleTabs.jsx';
import Button from '../components/Button.jsx';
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
      title="Create your account"
      subtitle={role === 'owner' ? 'Set up your business on QueueLess.' : 'Join your team on QueueLess.'}
      footer={<>Already have an account? <Link to="/login" className="font-semibold text-indigo-600 hover:underline">Log in</Link></>}
    >
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <RoleTabs value={role} onChange={(r) => { setRole(r); setErrors({}); }} />
        {formError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{formError}</div>}
        <FormField id="fullName" label="Full name" autoComplete="name" placeholder="Ayesha Khan" value={form.fullName} onChange={set} error={errors.fullName} />
        <FormField id="email" label="Email" type="email" autoComplete="email" placeholder="you@business.com" value={form.email} onChange={set} error={errors.email} />
        {role === 'owner' ? (
          <FormField id="businessName" label="Business name" placeholder="Sunrise Dental Clinic" value={form.businessName} onChange={set} error={errors.businessName} />
        ) : (
          <FormField id="joinCode" label="Business code" placeholder="e.g. 9F3A1C7B" value={form.joinCode} onChange={set} error={errors.joinCode} hint="Ask your business owner for this code. It's shown on their account page." />
        )}
        <FormField id="password" label="Password" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={set} error={errors.password} hint="Use a letter and a number." />
        <Button type="submit" className="w-full" disabled={submitting}>{submitting ? 'Creating account…' : 'Create account'}</Button>
      </form>
    </AuthShell>
  );
}
