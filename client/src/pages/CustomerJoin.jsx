import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api } from '../api.js';
import { getSocket } from '../socket.js';
import { calculateEstimatedWaitTime } from '../utils/waitTime.js';
import { getExistingPushSubscription } from '../utils/pushNotifications.js';
import Button from '../components/Button.jsx';
import FormField from '../components/FormField.jsx';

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

  // Check if this browser already holds an active token for this queue
  const [existingTokenId, setExistingTokenId] = useState(null);

  // Auto-decrement wait time every minute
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

  const fetchQueue = useCallback(async (quiet = false) => {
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
  }, [queueId]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  // Real-time synchronization via Socket.IO: recalculate immediately on queue state changes
  useEffect(() => {
    if (!queueId) return;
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

      // Save token id to localStorage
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
      <div className="grid min-h-[60vh] place-items-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent mb-3" />
          <p className="text-sm font-semibold text-slate-600">Loading queue information…</p>
        </div>
      </div>
    );
  }

  if (error && !queueData) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-red-100 text-red-600 mb-4">
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h2 className="text-xl font-black text-slate-900">Queue Not Found</h2>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
        <Link to="/" className="mt-6 inline-block text-sm font-bold text-indigo-600 hover:underline">
          Return to QueueLess Home
        </Link>
      </div>
    );
  }

  const isClosed = queueData.status === 'closed';
  const isPaused = queueData.status === 'paused';

  // Live wait time calculation:
  // Remaining service time of currently serving customer + (waitingCount * avgServiceTime)
  const waitInfo = calculateEstimatedWaitTime({
    avgServiceTime: queueData.avgServiceTime,
    peopleAhead: queueData.waitingCount,
    currentlyServingCalledAt: queueData.currentlyServingCalledAt,
    now: Date.now(),
  });

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50/70 via-slate-50 to-white px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-lg">
        {/* Existing Token Banner */}
        {existingTokenId && (
          <div className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />
                </svg>
              </span>
              <div>
                <p className="text-xs font-bold text-slate-900">You already joined this queue</p>
                <p className="text-[11px] text-slate-500">Track your turn in real time</p>
              </div>
            </div>
            <Link
              to={`/token/${existingTokenId}`}
              className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 transition"
            >
              View Ticket →
            </Link>
          </div>
        )}

        {/* Card */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-8">
          <div className="text-center">
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-indigo-700">
              {queueData.businessName}
            </span>
            <h1 className="mt-2 text-2xl font-black text-slate-900 sm:text-3xl">
              {queueData.name}
            </h1>
            {queueData.description && (
              <p className="mt-2 text-xs text-slate-600 max-w-sm mx-auto">
                {queueData.description}
              </p>
            )}
          </div>

          {/* Live Queue Status Cards */}
          <div className="mt-6 grid grid-cols-3 gap-2 rounded-2xl border border-slate-100 bg-slate-50/80 p-3 text-center">
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Currently Serving</div>
              <div className="mt-1 font-mono text-base font-black text-indigo-600">
                {queueData.currentlyServingToken || 'None'}
              </div>
            </div>
            <div className="border-x border-slate-200">
              <div className="text-[11px] font-semibold text-slate-500">Waiting Ahead</div>
              <div className="mt-1 font-mono text-base font-black text-amber-600">
                {queueData.waitingCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Est. Wait</div>
              <div className="mt-1 text-base font-black text-slate-800">
                {waitInfo.displayTime}
              </div>
            </div>
          </div>

          {queueData.businessSuspended ? (
            <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
              <p className="font-extrabold text-red-900">Service currently unavailable</p>
              <p className="mt-1 text-xs text-red-700">This business is temporarily unavailable and not accepting new tokens.</p>
            </div>
          ) : isClosed ? (
            <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
              <p className="font-extrabold text-red-900">This queue is currently closed</p>
              <p className="mt-1 text-xs text-red-700">New tokens are not being issued at this time.</p>
            </div>
          ) : isPaused ? (
            <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
              <p className="font-extrabold text-amber-900">Queue is temporarily on hold</p>
              <p className="mt-1 text-xs text-amber-700">Please wait a moment and refresh this page.</p>
            </div>
          ) : queueData.isTokenLimitReached ? (
            <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
              <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800 uppercase tracking-wider mb-2">
                Daily Capacity Reached
              </span>
              <p className="font-extrabold text-slate-900">Queue is full for today</p>
              <p className="mt-1 text-xs text-slate-600">
                {queueData.tokenLimitMessage || 'This business has reached its daily customer token capacity. Limit resets at 12:00 AM Pakistan time.'}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-8 space-y-4">
              <div className="border-t border-slate-100 pt-4">
                <h3 className="text-sm font-bold text-slate-800 mb-1">Get Your Digital Token</h3>
                <p className="text-xs text-slate-500 mb-4">No registration needed. Just enter your name to join.</p>
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {error}
                </div>
              )}

              <FormField
                id="customerName"
                name="customerName"
                label="Your Full Name"
                placeholder="e.g. John Doe"
                value={form.customerName}
                onChange={handleChange}
                required
              />

              <FormField
                id="customerPhone"
                name="customerPhone"
                type="tel"
                label="Phone Number (Optional)"
                placeholder="e.g. 555-0192"
                value={form.customerPhone}
                onChange={handleChange}
                hint="For SMS alerts or staff verification"
              />

              <div>
                <label htmlFor="notes" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Service / Purpose of Visit (Optional)
                </label>
                <input
                  id="notes"
                  name="notes"
                  type="text"
                  placeholder="e.g. General checkup, Billing question"
                  value={form.notes}
                  onChange={handleChange}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-slate-900 placeholder:text-slate-400 shadow-sm transition focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
                />
              </div>

              <div className="pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={submitting}
                  className="w-full !rounded-2xl"
                >
                  {submitting ? 'Generating Token…' : 'Join Queue & Get Token'}
                </Button>
              </div>

              <p className="text-center text-[11px] text-slate-400 pt-2">
                By joining, you will receive a digital token to track your position in line live.
              </p>
            </form>
          )}

          {/* Business location / footer info */}
          {(queueData.businessAddress || queueData.businessPhone) && (
            <div className="mt-8 border-t border-slate-100 pt-4 text-center text-xs text-slate-500 space-y-1">
              {queueData.businessAddress && <div>📍 {queueData.businessAddress}</div>}
              {queueData.businessPhone && <div>📞 {queueData.businessPhone}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
