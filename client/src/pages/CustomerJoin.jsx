import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api } from '../api.js';
import { getSocket } from '../socket.js';
import { calculateEstimatedWaitTime } from '../utils/waitTime.js';
import { getExistingPushSubscription } from '../utils/pushNotifications.js';
import Button from '../components/Button.jsx';
import FormField from '../components/FormField.jsx';
import { SkeletonBox } from '../components/Skeleton.jsx';
import { IconAlertTriangle, IconArrowRight, IconMapPin, IconTicket } from '../components/Icons.jsx';

export default function CustomerJoin() {
  const { queueId } = useParams();
  const navigate = useNavigate();

  const [queueData, setQueueData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [, setTick] = useState(0);

  const [form, setForm] = useState({
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    notes: '',
  });

  const [existingTokenId, setExistingTokenId] = useState(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem(`queueless_token_${queueId}`);
    if (saved) {
      setExistingTokenId(saved);
    }
  }, [queueId]);

  const fetchQueue = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const res = await api(`/public/queue/${queueId}`);
        setQueueData(res.queue);
        setError('');
      } catch (err) {
        if (!quiet) setError(err.message || 'Unable to find this queue.');
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [queueId]
  );

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  useEffect(() => {
    if (!queueId) return undefined;
    const socket = getSocket();

    socket.emit('join:queue', queueId);

    const handleUpdate = () => {
      fetchQueue(true);
    };

    socket.on('queue:updated', handleUpdate);
    socket.on('token:updated', handleUpdate);

    return () => {
      socket.emit('leave:queue', queueId);
      socket.off('queue:updated', handleUpdate);
      socket.off('token:updated', handleUpdate);
    };
  }, [queueId, fetchQueue]);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.customerName.trim()) {
      setError('Please enter your name.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const pushSubscription = await getExistingPushSubscription();
      const res = await api(`/public/queue/${queueId}/join`, {
        method: 'POST',
        body: pushSubscription ? { ...form, pushSubscription } : form,
      });

      if (res.token?.id) {
        localStorage.setItem(`queueless_token_${queueId}`, res.token.id);
        navigate(`/token/${res.token.id}`);
      }
    } catch (err) {
      setError(err.message || 'Failed to join queue.');
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] px-4 py-10">
        <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-7 shadow-card space-y-5">
          <SkeletonBox className="mx-auto h-6 w-32 rounded-full" />
          <SkeletonBox className="mx-auto h-8 w-56" />
          <SkeletonBox className="h-20 w-full rounded-2xl" />
          <SkeletonBox className="h-12 w-full" />
          <SkeletonBox className="h-12 w-full" />
        </div>
      </div>
    );
  }

  if (error && !queueData) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#F8FAFC] px-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-card">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-50 text-rose-600">
            <IconAlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-xl font-extrabold text-slate-900">Queue Not Found</h2>
          <p className="mt-2 text-sm text-slate-600">{error}</p>
          <Button to="/" variant="secondary" size="sm" className="mt-6">
            Return to QueueLess
          </Button>
        </div>
      </div>
    );
  }

  const isClosed = queueData.status === 'closed';
  const isPaused = queueData.status === 'paused';

  const waitInfo = calculateEstimatedWaitTime({
    avgServiceTime: queueData.avgServiceTime,
    peopleAhead: queueData.waitingCount,
    currentlyServingCalledAt: queueData.currentlyServingCalledAt,
    now: Date.now(),
  });

  return (
    <div className="relative min-h-screen bg-[#F8FAFC] px-4 py-8 sm:py-12">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-64 bg-gradient-to-b from-indigo-100/45 via-blue-50/20 to-transparent" aria-hidden="true" />

      <div className="relative mx-auto max-w-lg space-y-5 animate-fade-up">
        {/* Existing Token Banner */}
        {existingTokenId && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                <IconTicket className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-bold text-slate-900">You already have an active ticket</p>
                <p className="text-[11px] text-slate-500">Jump back to your live queue status</p>
              </div>
            </div>
            <Button to={`/token/${existingTokenId}`} size="sm" className="shrink-0">
              <span>View Ticket</span>
              <IconArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}

        {/* Main Queue Check-In Card */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-8">
          <div className="text-center">
            <span className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              {queueData.businessName}
            </span>
            <h1 className="mt-3 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              {queueData.name}
            </h1>
            {queueData.description && (
              <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-slate-600">
                {queueData.description}
              </p>
            )}
          </div>

          {/* Live Queue Telemetry */}
          <div className="mt-6 grid grid-cols-3 gap-2 rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3.5 text-center">
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Serving Now</div>
              <div className="mt-1 font-mono text-base font-extrabold text-indigo-600">
                {queueData.currentlyServingToken || 'None'}
              </div>
            </div>
            <div className="border-x border-slate-200/80">
              <div className="text-[11px] font-semibold text-slate-500">Waiting Ahead</div>
              <div className="mt-1 font-mono text-base font-extrabold text-amber-600 tabular-nums">
                {queueData.waitingCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Est. Wait</div>
              <div className="mt-1 font-mono text-base font-extrabold text-slate-900">
                {waitInfo.displayTime}
              </div>
            </div>
          </div>

          {queueData.businessSuspended ? (
            <div className="mt-7 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
              <p className="font-extrabold text-rose-900">Service currently unavailable</p>
              <p className="mt-1 text-xs text-rose-700">
                This business is temporarily unavailable and not accepting new tokens.
              </p>
            </div>
          ) : isClosed ? (
            <div className="mt-7 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
              <p className="font-extrabold text-rose-900">This queue is currently closed</p>
              <p className="mt-1 text-xs text-rose-700">New tokens are not being issued at this time.</p>
            </div>
          ) : isPaused ? (
            <div className="mt-7 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
              <p className="font-extrabold text-amber-900">Queue is temporarily paused</p>
              <p className="mt-1 text-xs text-amber-700">Please wait a moment and refresh this page.</p>
            </div>
          ) : queueData.isTokenLimitReached ? (
            <div className="mt-7 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
              <span className="mb-2 inline-block rounded-full bg-amber-100 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-800">
                Daily Capacity Reached
              </span>
              <p className="font-extrabold text-slate-900">Queue is full for today</p>
              <p className="mt-1 text-xs text-slate-600">
                {queueData.tokenLimitMessage ||
                  'This business has reached its daily customer token capacity. Limit resets at 12:00 AM Pakistan time.'}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-7 space-y-4">
              <div className="border-t border-slate-100 pt-5">
                <h2 className="text-sm font-extrabold text-slate-900">Get Your Digital Token</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  No sign-up needed. Enter your name to join immediately.
                </p>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                  <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <FormField
                id="customerName"
                name="customerName"
                label="Your Full Name"
                placeholder="e.g. Hamza Tariq"
                value={form.customerName}
                onChange={handleChange}
                required
              />

              <FormField
                id="customerPhone"
                name="customerPhone"
                type="tel"
                label="Phone Number (Optional)"
                placeholder="e.g. 0300-1234567"
                value={form.customerPhone}
                onChange={handleChange}
                hint="For staff verification at the counter"
              />

              <FormField
                id="notes"
                name="notes"
                type="text"
                label="Service / Purpose (Optional)"
                placeholder="e.g. Consultation, Billing, Pickup"
                value={form.notes}
                onChange={handleChange}
              />

              <div className="pt-2">
                <Button type="submit" variant="primary" size="lg" disabled={submitting} className="w-full">
                  <span>{submitting ? 'Generating Token…' : 'Join Queue & Get Token'}</span>
                  {!submitting && <IconArrowRight className="h-4 w-4" />}
                </Button>
              </div>

              <p className="pt-1 text-center text-[11px] text-slate-400">
                You&apos;ll receive a live digital pass with a real-time MM:SS countdown.
              </p>
            </form>
          )}

          {(queueData.businessAddress || queueData.businessPhone) && (
            <div className="mt-7 space-y-1 border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
              {queueData.businessAddress && (
                <div className="inline-flex items-center gap-1.5">
                  <IconMapPin className="h-3.5 w-3.5 text-slate-400" />
                  <span>{queueData.businessAddress}</span>
                </div>
              )}
              {queueData.businessPhone && <div>{queueData.businessPhone}</div>}
            </div>
          )}
        </div>

        <div className="text-center">
          <Link to="/" className="text-[11px] font-semibold text-slate-400 hover:text-indigo-600">
            Powered by QueueLess
          </Link>
        </div>
      </div>
    </div>
  );
}
