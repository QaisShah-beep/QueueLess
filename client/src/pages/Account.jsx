import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Button from '../components/Button.jsx';

export default function Account() {
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);
  const code = user?.business?.joinCode;

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  }

  const isOwner = user?.role === 'owner';

  return (
    <section className="bg-gradient-to-b from-indigo-50/60 to-white px-4 py-14">
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-100 bg-white p-8 shadow-card">
        <h1 className="text-2xl font-extrabold text-slate-900">
          You're signed in, {user.fullName.split(' ')[0]}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your account profile and access your live queue workspace.
        </p>

        {/* Primary Dashboard CTA */}
        <div className="mt-6 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                {isOwner ? 'Business Owner Dashboard' : 'Staff Queue Console'}
              </p>
              <p className="text-xs text-indigo-700 mt-0.5">
                {isOwner
                  ? 'Manage queues, QR codes, counters and business analytics.'
                  : 'Call customers, complete visits, and manage live counters.'}
              </p>
            </div>
            <Button
              to={isOwner ? '/dashboard' : '/staff'}
              variant="primary"
              size="md"
              className="text-xs shrink-0"
            >
              Open Console →
            </Button>
          </div>
        </div>

        <dl className="mt-6 divide-y divide-slate-100 text-sm">
          {[
            ['Name', user.fullName],
            ['Email', user.email],
            ['Account type', isOwner ? 'Business Owner' : 'Staff Member'],
            ['Business', user.business?.name],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-3">
              <dt className="text-slate-500">{k}</dt>
              <dd className="font-semibold text-slate-900">{v}</dd>
            </div>
          ))}
        </dl>

        {code && (
          <div className="mt-6 rounded-xl bg-slate-50 p-4 border border-slate-200">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Business code for your staff
            </p>
            <div className="mt-2 flex items-center justify-between gap-3">
              <code className="text-xl font-extrabold tracking-widest text-indigo-700">{code}</code>
              <button
                onClick={copy}
                className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-600 hover:text-white"
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              Staff members enter this code when registering to link directly to your business counters.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
