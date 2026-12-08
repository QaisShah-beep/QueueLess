import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api.js';
import { PLANS } from '../config/plans.js';
import Button from '../components/Button.jsx';

export default function ChoosePlan() {
  const { user, updatePlan } = useAuth();
  const navigate = useNavigate();
  const [selectedPlan, setSelectedPlan] = useState('free');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // If user is not logged in, redirect to login
  if (!user) return <Navigate to="/login" replace />;

  // If user is staff, redirect to staff dashboard
  if (user.role === 'staff') return <Navigate to="/staff" replace />;

  async function handleSelect(planId) {
    setSelectedPlan(planId);
    setSubmitting(true);
    setError('');
    try {
      await api('/business/subscription', {
        method: 'POST',
        body: { plan: planId },
      });
      updatePlan(planId);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Failed to select subscription plan.');
      setSubmitting(false);
    }
  }

  const currentPlan = user?.business?.subscriptionPlan;

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50/70 via-slate-50 to-white px-4 py-12 sm:py-16">
      <div className="mx-auto max-w-6xl">
        <div className="text-center max-w-2xl mx-auto">
          <span className="rounded-full bg-indigo-50 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-indigo-700">
            Step 2: Choose Your Plan
          </span>
          <h1 className="mt-3 text-3xl font-black text-slate-900 sm:text-4xl">
            Select a plan for {user?.business?.name || 'your business'}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Choose the subscription that matches your counters and customer volume. You can upgrade, downgrade, or cancel anytime.
          </p>
        </div>

        {error && (
          <div className="mx-auto mt-6 max-w-md rounded-2xl border border-red-200 bg-red-50 p-4 text-center text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="mt-12 grid items-stretch gap-6 md:grid-cols-3">
          {Object.values(PLANS).map((p) => {
            const isCurrent = currentPlan === p.id;
            return (
              <article
                key={p.id}
                className={`relative flex flex-col justify-between rounded-2xl border bg-white p-7 transition duration-300 hover:-translate-y-1 ${
                  p.featured
                    ? 'border-indigo-600 shadow-lift ring-2 ring-indigo-600/10'
                    : 'border-slate-200 shadow-card hover:border-indigo-200 hover:shadow-lift'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold text-slate-900">{p.name}</h3>
                    {p.featured && (
                      <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-bold text-white">
                        Most popular
                      </span>
                    )}
                    {isCurrent && (
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                        Current Plan
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{p.description}</p>

                  <div className="mt-5 flex items-baseline gap-1">
                    <span className="text-4xl font-extrabold text-slate-900">{p.price}</span>
                    <span className="text-xs text-slate-500">{p.period}</span>
                  </div>

                  {/* Limits badge callout */}
                  <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs border border-slate-100 space-y-1">
                    <div className="flex justify-between font-bold text-slate-800">
                      <span>Active Queues:</span>
                      <span className="text-indigo-600">{p.maxActiveQueues} active</span>
                    </div>
                    <div className="flex justify-between font-bold text-slate-800">
                      <span>Daily Tokens:</span>
                      <span className="text-indigo-600">{p.maxTokensPerDay} tokens/day</span>
                    </div>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-xs text-slate-600 border-t border-slate-100 pt-4">
                    {p.features.map((feat) => (
                      <li key={feat} className="flex items-center gap-2">
                        <svg
                          className="h-4 w-4 shrink-0 text-indigo-600"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                        >
                          <path
                            fillRule="evenodd"
                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                            clipRule="evenodd"
                          />
                        </svg>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-2">
                  <Button
                    variant={p.featured ? 'primary' : 'secondary'}
                    size="md"
                    onClick={() => handleSelect(p.id)}
                    disabled={submitting}
                    className="w-full text-xs !py-2.5"
                  >
                    {submitting && selectedPlan === p.id
                      ? 'Activating…'
                      : isCurrent
                      ? 'Keep Current Plan'
                      : p.id === 'free'
                      ? 'Select Free Plan'
                      : `Choose ${p.name}`}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>

        {currentPlan && (
          <div className="mt-8 text-center">
            <button
              onClick={() => navigate('/dashboard')}
              className="text-xs font-bold text-slate-500 hover:text-indigo-600"
            >
              Continue to Dashboard with {PLANS[currentPlan]?.name || 'current'} plan →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
