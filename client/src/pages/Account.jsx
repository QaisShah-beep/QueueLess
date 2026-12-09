import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Button from '../components/Button.jsx';
import { IconArrowRight, IconCheck, IconCopy, IconShield } from '../components/Icons.jsx';

export default function Account() {
  const { user } = useAuth();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const code = user?.business?.joinCode;

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success('Copied business code', 'Share this code with your staff members to register.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  }

  const isOwner = user?.role === 'owner';

  return (
    <section className="relative bg-[#F8FAFC] px-4 py-14 sm:py-16">
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-8 animate-fade-up">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
              <IconShield className="h-3 w-3" />
              {isOwner ? 'Business Owner' : 'Staff Member'}
            </span>
            <h1 className="mt-2.5 text-2xl font-extrabold text-slate-900">
              {user.fullName}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Manage your workspace access and account details.
            </p>
          </div>
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-indigo-600 text-lg font-extrabold text-white shadow-xs">
            {user.fullName?.charAt(0)?.toUpperCase() || 'U'}
          </div>
        </div>

        {/* Primary Dashboard CTA */}
        <div className="mt-6 rounded-2xl border border-indigo-200/80 bg-indigo-50/70 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                {isOwner ? 'Business Owner Dashboard' : 'Staff Queue Console'}
              </p>
              <p className="mt-0.5 text-xs text-indigo-700">
                {isOwner
                  ? 'Manage queues, QR codes, counters, and business analytics.'
                  : 'Call customers, complete visits, and manage live counters.'}
              </p>
            </div>
            <Button
              to={isOwner ? '/dashboard' : '/staff'}
              variant="primary"
              size="sm"
              className="shrink-0"
            >
              <span>Open Console</span>
              <IconArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <dl className="mt-6 divide-y divide-slate-100 text-sm">
          {[
            ['Full Name', user.fullName],
            ['Email', user.email],
            ['Account Role', isOwner ? 'Business Owner' : 'Staff Member'],
            ['Business', user.business?.name],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-4 py-3.5">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{k}</dt>
              <dd className="font-semibold text-slate-900">{v}</dd>
            </div>
          ))}
        </dl>

        {code && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Business Code for Your Staff
            </p>
            <div className="mt-2 flex items-center justify-between gap-3">
              <code className="font-mono text-xl font-extrabold tracking-widest text-indigo-700">
                {code}
              </code>
              <button
                type="button"
                onClick={copy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 shadow-xs transition hover:bg-indigo-600 hover:text-white"
              >
                {copied ? <IconCheck className="h-3.5 w-3.5" /> : <IconCopy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Staff members enter this code during registration to link directly to your business counters.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
