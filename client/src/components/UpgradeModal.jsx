import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { PLANS } from '../config/plans.js';
import Button from './Button.jsx';

export default function UpgradeModal({ isOpen, onClose, currentPlanId, onPlanUpdated, limitReason }) {
  const { updatePlan } = useAuth();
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-4xl rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl sm:p-8 max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close modal"
        >
          <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
            <path
              fillRule="evenodd"
              d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
              clipRule="evenodd"
            />
          </svg>
        </button>

        <div className="text-center max-w-lg mx-auto">
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold uppercase tracking-wider text-indigo-700">
            Subscription Plans
          </span>
          <h2 className="mt-2 text-2xl font-black text-slate-900">
            {limitReason ? 'Plan Limit Reached' : 'Upgrade or Change Your Plan'}
          </h2>
          {limitReason ? (
            <p className="mt-1 text-xs text-amber-700 font-semibold bg-amber-50 rounded-xl p-2.5 border border-amber-200">
              {limitReason}
            </p>
          ) : (
            <p className="mt-1 text-xs text-slate-500">
              Switch plans anytime. Existing queues and customer data are always preserved.
            </p>
          )}
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-center text-xs text-red-700">
            {error}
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
                    <h3 className="font-extrabold text-slate-900 text-lg">{p.name}</h3>
                    {isCurrent ? (
                      <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                        Active
                      </span>
                    ) : (
                      p.featured && (
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                          Popular
                        </span>
                      )
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{p.description}</p>

                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-3xl font-black text-slate-900">{p.price}</span>
                    <span className="text-xs text-slate-500">{p.period}</span>
                  </div>

                  <div className="mt-4 rounded-xl bg-slate-50 p-2.5 text-xs border border-slate-100 space-y-1">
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
                      <li key={f} className="flex items-center gap-1.5">
                        <svg className="h-3.5 w-3.5 text-indigo-600 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-2">
                  <Button
                    variant={isCurrent ? 'secondary' : p.featured ? 'primary' : 'secondary'}
                    size="md"
                    onClick={() => handleSwitchPlan(p.id)}
                    disabled={Boolean(loadingPlan) || isCurrent}
                    className="w-full text-xs !py-2"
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
