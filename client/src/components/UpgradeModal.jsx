import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { PLANS } from '../config/plans.js';
import Button from './Button.jsx';
import { IconCheck, IconX, IconAlertTriangle } from './Icons.jsx';

export default function UpgradeModal({ isOpen, onClose, currentPlanId, onPlanUpdated, limitReason }) {
  const { updatePlan } = useAuth();
  const toast = useToast();
  const [loadingPlan, setLoadingPlan] = useState('');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  async function handleSwitchPlan(newPlanId) {
    if (newPlanId === currentPlanId) {
      onClose();
      return;
    }
    setLoadingPlan(newPlanId);
    setError('');
    try {
      await api('/business/subscription', {
        method: 'POST',
        body: { plan: newPlanId },
      });
      updatePlan(newPlanId);
      if (onPlanUpdated) {
        await onPlanUpdated(newPlanId);
      }
      const nextPlan = PLANS[newPlanId];
      toast.success('Subscription updated', `Switched to ${nextPlan?.name || newPlanId} plan cleanly.`);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to update plan.');
    } finally {
      setLoadingPlan('');
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
    >
      <div className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-modal animate-modal sm:p-8">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close modal"
        >
          <IconX className="h-4 w-4" />
        </button>

        <div className="mx-auto max-w-lg text-center">
          <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700">
            Subscription Plans
          </span>
          <h2 className="mt-2.5 text-2xl font-extrabold text-slate-900">
            {limitReason ? 'Plan Limit Reached' : 'Upgrade or Change Your Plan'}
          </h2>
          {limitReason ? (
            <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs font-semibold text-amber-800">
              {limitReason}
            </p>
          ) : (
            <p className="mt-1.5 text-xs text-slate-500">
              Switch plans anytime. Existing queues, branches, staff, and customer records are always preserved.
            </p>
          )}
        </div>

        {error && (
          <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
            <IconAlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-8 grid items-stretch gap-4 md:grid-cols-3">
          {Object.values(PLANS).map((p) => {
            const isCurrent = currentPlanId === p.id;
            return (
              <div
                key={p.id}
                className={`flex flex-col justify-between rounded-2xl border p-5 transition ${
                  isCurrent
                    ? 'border-indigo-600 bg-indigo-50/20 ring-2 ring-indigo-600/10'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-extrabold text-slate-900">{p.name}</h3>
                    {isCurrent ? (
                      <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                        Active
                      </span>
                    ) : (
                      p.featured && (
                        <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700">
                          Popular
                        </span>
                      )
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{p.description}</p>

                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="font-mono text-3xl font-extrabold text-slate-900">{p.price}</span>
                    <span className="text-xs text-slate-500">{p.period}</span>
                  </div>

                  <div className="mt-4 space-y-1 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                    <div className="flex justify-between font-semibold text-slate-700">
                      <span>Active Queues:</span>
                      <span className="font-bold text-slate-900">{p.maxActiveQueues}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-slate-700">
                      <span>Daily Tokens:</span>
                      <span className="font-bold text-slate-900">{p.maxTokensPerDay} / day</span>
                    </div>
                  </div>

                  <ul className="mt-4 space-y-2 text-[11px] text-slate-600">
                    {p.features.slice(0, 4).map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <IconCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-2">
                  <Button
                    variant={isCurrent ? 'secondary' : p.featured ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => handleSwitchPlan(p.id)}
                    disabled={Boolean(loadingPlan) || isCurrent}
                    className="w-full"
                  >
                    {loadingPlan === p.id
                      ? 'Updating…'
                      : isCurrent
                      ? 'Current Plan'
                      : `Switch to ${p.name}`}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
