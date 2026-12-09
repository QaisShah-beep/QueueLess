import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api.js';
import { getSocket } from '../socket.js';
import { playChime } from '../utils/audio.js';
import { calculateEstimatedWaitTime } from '../utils/waitTime.js';
import {
  isPushSupported,
  getNotificationPermission,
  isTokenPushOptedOut,
  subscribeTokenToPush,
  syncExistingPushForToken,
  unsubscribeTokenFromPush,
} from '../utils/pushNotifications.js';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { SkeletonBox } from '../components/Skeleton.jsx';
import {
  IconBell,
  IconBellOff,
  IconCheck,
  IconCheckCircle,
  IconClock,
  IconMegaphone,
  IconSkipForward,
  IconTicket,
  IconVolume2,
  IconVolumeX,
  IconX,
  IconAlertTriangle,
  IconLock,
} from '../components/Icons.jsx';

const NOTIF_META = {
  queue_joined: {
    label: 'Joined',
    cls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Icon: IconCheck,
  },
  token_confirmed: {
    label: 'Confirmed',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Icon: IconTicket,
  },
  turn_approaching: {
    label: 'Approaching',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: IconClock,
  },
  next_in_line: {
    label: 'Next Up',
    cls: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    Icon: IconBell,
  },
  turn_called: {
    label: 'Called',
    cls: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    Icon: IconMegaphone,
  },
  token_skipped: {
    label: 'Skipped',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: IconSkipForward,
  },
  token_cancelled: {
    label: 'Cancelled',
    cls: 'bg-rose-50 text-rose-700 border-rose-200',
    Icon: IconX,
  },
  queue_closed: {
    label: 'Closed',
    cls: 'bg-rose-50 text-rose-700 border-rose-200',
    Icon: IconLock,
  },
  queue_paused: {
    label: 'Paused',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: IconClock,
  },
  queue_resumed: {
    label: 'Resumed',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Icon: IconCheckCircle,
  },
  service_completed: {
    label: 'Completed',
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: IconCheckCircle,
  },
};

export default function CustomerToken() {
  const { tokenId } = useParams();
  const [data, setData] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [liveToast, setLiveToast] = useState(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);

  const [pushSupported] = useState(() => isPushSupported());
  const [pushPermission, setPushPermission] = useState(() => getNotificationPermission());
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState('');

  // Track initial peopleAhead so progress bar animates forward smoothly as queue advances
  const initialAheadRef = useRef(null);
  const [positionPulse, setPositionPulse] = useState(false);
  const prevAheadRef = useRef(null);

  useEffect(() => {
    let active = true;
    if (!pushSupported) return undefined;
    if (getNotificationPermission() === 'granted' && !isTokenPushOptedOut(tokenId)) {
      syncExistingPushForToken(tokenId).then((res) => {
        if (!active) return;
        setPushPermission(getNotificationPermission());
        if (res?.status === 'subscribed') {
          setPushSubscribed(true);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [tokenId, pushSupported]);

  // Update local clock reference every second for accurate MM:SS countdown
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchTokenData = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const res = await api(`/public/token/${tokenId}`);
        if (res.serverNow) {
          setClockOffsetMs(new Date(res.serverNow).getTime() - Date.now());
        }
        setData(res);
        setNotifications(res.notifications || []);
        setError('');
      } catch (err) {
        if (!quiet) setError(err.message || 'Token not found.');
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [tokenId]
  );

  useEffect(() => {
    fetchTokenData();
  }, [fetchTokenData]);

  // Trigger subtle highlight pulse whenever peopleAhead changes
  useEffect(() => {
    const currentAhead = data?.peopleAhead;
    if (typeof currentAhead !== 'number') return;
    if (initialAheadRef.current === null || currentAhead > initialAheadRef.current) {
      initialAheadRef.current = Math.max(currentAhead, 1);
    }
    if (prevAheadRef.current !== null && prevAheadRef.current !== currentAhead) {
      setPositionPulse(true);
      const t = setTimeout(() => setPositionPulse(false), 1100);
      prevAheadRef.current = currentAhead;
      return () => clearTimeout(t);
    }
    prevAheadRef.current = currentAhead;
    return undefined;
  }, [data?.peopleAhead]);

  // Real-time Socket.IO synchronization in token-specific & queue rooms
  useEffect(() => {
    if (!tokenId) return undefined;
    const socket = getSocket();

    socket.emit('join:token', tokenId);

    const queueId = data?.queue?.id;
    if (queueId) {
      socket.emit('join:queue', queueId);
    }

    const handleTokenUpdated = (updatedToken) => {
      if (updatedToken.serverNow) {
        setClockOffsetMs(new Date(updatedToken.serverNow).getTime() - Date.now());
      }
      setData((prev) => {
        if (!prev) return prev;
        const oldStatus = prev.token.status;
        const newStatus = updatedToken.status || oldStatus;

        if (oldStatus !== 'serving' && newStatus === 'serving') {
          if (soundEnabled) playChime();
          if ('vibrate' in navigator) navigator.vibrate([200, 100, 200]);
        }

        return {
          ...prev,
          peopleAhead:
            updatedToken.peopleAhead !== undefined ? updatedToken.peopleAhead : prev.peopleAhead,
          estimatedWaitUntil:
            updatedToken.estimatedWaitUntil !== undefined
              ? updatedToken.estimatedWaitUntil
              : prev.estimatedWaitUntil,
          currentlyServing:
            updatedToken.currentlyServing !== undefined
              ? updatedToken.currentlyServing
              : prev.currentlyServing,
          currentServingCounter:
            updatedToken.currentServingCounter !== undefined
              ? updatedToken.currentServingCounter
              : prev.currentServingCounter,
          currentlyServingCalledAt:
            updatedToken.currentlyServingCalledAt !== undefined
              ? updatedToken.currentlyServingCalledAt
              : prev.currentlyServingCalledAt,
          token: {
            ...prev.token,
            ...updatedToken,
          },
          queue: updatedToken.queueStatus
            ? { ...prev.queue, status: updatedToken.queueStatus }
            : prev.queue,
        };
      });

      fetchTokenData(true);
    };

    const handleQueueUpdated = () => {
      fetchTokenData(true);
    };

    const handleNewNotification = (incoming) => {
      if (!incoming || incoming.tokenId !== tokenId) return;
      setNotifications((prev) => {
        if (prev.some((n) => n.id === incoming.id)) return prev;
        return [incoming, ...prev];
      });
      setLiveToast(incoming);
      setTimeout(() => {
        setLiveToast((cur) => (cur?.id === incoming.id ? null : cur));
      }, 6500);

      if (
        soundEnabled &&
        ['turn_called', 'turn_approaching', 'next_in_line'].includes(incoming.type)
      ) {
        playChime();
      }
    };

    socket.on('token:updated', handleTokenUpdated);
    socket.on('queue:updated', handleQueueUpdated);
    socket.on('notification:new', handleNewNotification);

    return () => {
      socket.emit('leave:token', tokenId);
      if (queueId) socket.emit('leave:queue', queueId);
      socket.off('token:updated', handleTokenUpdated);
      socket.off('queue:updated', handleQueueUpdated);
      socket.off('notification:new', handleNewNotification);
    };
  }, [tokenId, data?.queue?.id, soundEnabled, fetchTokenData]);

  async function handleMarkRead(notificationId) {
    try {
      await api(`/public/token/${tokenId}/notifications/${notificationId}/read`, {
        method: 'PATCH',
      });
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
      );
    } catch {
      /* ignore transient error */
    }
  }

  async function handleMarkAllRead() {
    try {
      await api(`/public/token/${tokenId}/notifications/read-all`, { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      /* ignore transient error */
    }
  }

  async function handleEnablePush() {
    setPushBusy(true);
    setPushFeedback('');
    try {
      const res = await subscribeTokenToPush(tokenId);
      setPushPermission(getNotificationPermission());
      if (res.status === 'subscribed') {
        setPushSubscribed(true);
        setPushFeedback('Desktop notifications enabled for this token.');
      } else {
        setPushSubscribed(false);
        setPushFeedback(res.message || 'Unable to enable notifications.');
      }
    } catch (err) {
      setPushPermission(getNotificationPermission());
      setPushFeedback(err.message || 'Failed to enable desktop notifications.');
    } finally {
      setPushBusy(false);
    }
  }

  async function handleDisablePush() {
    setPushBusy(true);
    setPushFeedback('');
    try {
      await unsubscribeTokenFromPush(tokenId);
      setPushSubscribed(false);
      setPushFeedback('Desktop notifications disabled for this token.');
    } catch (err) {
      setPushFeedback(err.message || 'Failed to disable desktop notifications.');
    } finally {
      setPushBusy(false);
    }
  }

  async function handleCancelToken() {
    setCancelling(true);
    try {
      await api(`/public/token/${tokenId}/cancel`, { method: 'POST' });
      setShowCancelModal(false);
      if (data?.queue?.id) {
        localStorage.removeItem(`queueless_token_${data.queue.id}`);
      }
      await fetchTokenData(true);
    } catch (err) {
      alert(err.message || 'Failed to cancel token');
    } finally {
      setCancelling(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] px-4 py-8">
        <div className="mx-auto max-w-md space-y-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-card space-y-5">
            <SkeletonBox className="mx-auto h-5 w-36" />
            <SkeletonBox className="mx-auto h-16 w-40" />
            <div className="grid grid-cols-2 gap-3">
              <SkeletonBox className="h-24 w-full" />
              <SkeletonBox className="h-24 w-full" />
            </div>
            <SkeletonBox className="h-12 w-full" />
          </div>
          <SkeletonBox className="h-28 w-full rounded-3xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#F8FAFC] px-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-card">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-50 text-rose-600">
            <IconAlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-xl font-extrabold text-slate-900">Token Not Found</h2>
          <p className="mt-2 text-sm text-slate-600">{error || 'Unable to locate this digital ticket.'}</p>
          <Button to="/" variant="secondary" size="sm" className="mt-6">
            Return to QueueLess
          </Button>
        </div>
      </div>
    );
  }

  const {
    token,
    queue,
    business,
    peopleAhead,
    currentlyServing,
    currentServingCounter,
    currentlyServingCalledAt,
    estimatedWaitUntil,
    planCapabilities,
  } = data;

  const isServing = token.status === 'serving';
  const isWaiting = token.status === 'waiting';
  const isCompleted = token.status === 'completed';
  const isSkipped = token.status === 'skipped';

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  // Timestamp-based live countdown in MM:SS format (updates every second, never restarts on refresh)
  const waitInfo = calculateEstimatedWaitTime({
    avgServiceTime: queue?.avgServiceTime,
    peopleAhead,
    currentlyServingCalledAt: isWaiting ? currentlyServingCalledAt : null,
    estimatedWaitUntil: isWaiting ? estimatedWaitUntil || token.estimatedWaitUntil : null,
    serverClockOffsetMs: clockOffsetMs,
    now: nowMs,
  });

  // Visual progress percentage for waiting customers
  const baseline = Math.max(initialAheadRef.current || 1, peopleAhead || 1);
  const progressPercent = isServing || isCompleted
    ? 100
    : isWaiting
    ? peopleAhead === 0
      ? 88
      : Math.max(14, Math.min(82, Math.round(((baseline - peopleAhead) / baseline) * 75 + 15)))
    : 0;

  return (
    <div className="relative min-h-screen bg-[#F8FAFC] px-4 py-6 sm:py-10">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-64 bg-gradient-to-b from-indigo-100/45 via-blue-50/20 to-transparent" aria-hidden="true" />

      <div className="relative mx-auto max-w-md space-y-5 animate-fade-up">
        {/* Compact Mobile App Header */}
        <div className="flex items-center justify-between px-1">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-indigo-600 shadow-xs">
              <svg viewBox="0 0 32 32" className="h-4 w-4" fill="#fff" aria-hidden="true">
                <path d="M5 5h9v9H5zM18 5h9v9h-9zM5 18h9v9H5zM20 20h3v3h-3zM24 24h3v3h-3z" />
              </svg>
            </span>
            <span>
              Queue<span className="text-indigo-600">Less</span>
            </span>
          </Link>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-600 shadow-xs">
            <span
              className={`h-2 w-2 rounded-full ${
                isServing
                  ? 'bg-emerald-500 animate-ping'
                  : isWaiting
                  ? 'bg-indigo-600 live-dot'
                  : 'bg-slate-400'
              }`}
            />
            <span>{isServing ? 'Serving Now' : isWaiting ? 'Live Pass' : 'Ticket Closed'}</span>
          </span>
        </div>

        {/* Floating Live Toast */}
        {liveToast && (
          <div
            role="status"
            className="flex items-start justify-between gap-3 rounded-2xl border border-indigo-200 bg-white p-4 shadow-lift animate-toast"
          >
            <div className="flex items-start gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                <IconBell className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-extrabold text-indigo-700">{liveToast.title}</div>
                <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">{liveToast.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Dismiss notification"
            >
              <IconX className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Digital Ticket Hero Card */}
        <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-card">
          <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-4 text-center">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
              {business.name}
            </span>
            <h1 className="mt-0.5 text-base font-extrabold text-slate-900">{queue.name}</h1>
          </div>

          <div className="p-6 sm:p-7">
            {/* Queue Status Notice */}
            {isWaiting && queue.status === 'closed' && (
              <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-center text-xs text-rose-800">
                <span className="font-bold">Queue Closed:</span> This queue has been closed by the business.
              </div>
            )}
            {isWaiting && queue.status === 'paused' && (
              <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-center text-xs text-amber-800">
                <span className="font-bold">Queue Paused:</span> Service is temporarily paused. Your spot is preserved.
              </div>
            )}

            {/* Status Banner */}
            {isServing ? (
              <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50/90 p-5 text-center shadow-md animate-fade-up">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                  <IconMegaphone className="h-3.5 w-3.5" />
                  It&apos;s Your Turn!
                </span>
                <h2 className="mt-2.5 text-2xl font-extrabold text-emerald-950 sm:text-3xl">
                  Proceed to {token.counterName || 'Counter 1'}
                </h2>
                <p className="mt-1 text-xs font-medium text-emerald-800">
                  Counter staff is ready to serve you now.
                </p>
              </div>
            ) : isWaiting ? (
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-3.5 text-center">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-indigo-700">
                  <span className="h-2 w-2 rounded-full bg-indigo-600 live-dot" />
                  <span>
                    {peopleAhead === 0
                      ? "You're next in line · Stay nearby"
                      : "You're in line · Live updates active"}
                  </span>
                </div>
              </div>
            ) : isCompleted ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-center">
                <IconCheckCircle className="mx-auto h-6 w-6 text-emerald-600" />
                <div className="mt-1 text-xs font-bold uppercase tracking-wider text-emerald-800">
                  Service Completed
                </div>
                <p className="mt-1 text-xs text-slate-600">Thank you for visiting today!</p>
              </div>
            ) : isSkipped ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                  Your Turn Was Skipped
                </span>
                <p className="mt-1 text-xs text-amber-700">
                  Please check with counter staff to have your token recalled.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-center">
                <span className="text-xs font-bold uppercase tracking-wider text-rose-800">
                  Token Cancelled
                </span>
              </div>
            )}

            {/* Token Number Showcase */}
            <div className="my-6 text-center">
              <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                Your Digital Token
              </span>
              <div
                className={`mt-1.5 font-mono text-6xl font-extrabold tracking-tight text-slate-900 transition-transform duration-300 sm:text-7xl ${
                  positionPulse ? 'scale-105 text-indigo-600' : ''
                }`}
              >
                {token.tokenNumber}
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-700">{token.customerName}</p>
            </div>

            {/* Visual Queue Progress Track (Waiting & Serving) */}
            {(isWaiting || isServing) && (
              <div className="mb-6 rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>Queue Progress</span>
                  <span className="font-mono text-indigo-600 font-bold">
                    {isServing ? 'At Counter' : peopleAhead === 0 ? 'Next Up' : `${peopleAhead} ahead`}
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className={`h-full rounded-full transition-all duration-700 ease-out ${
                      isServing
                        ? 'bg-emerald-500'
                        : 'bg-gradient-to-r from-indigo-600 to-blue-500'
                    }`}
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="mt-2 flex justify-between text-[10px] font-medium text-slate-400">
                  <span>Joined</span>
                  <span className={peopleAhead <= 1 || isServing ? 'text-indigo-600 font-bold' : ''}>
                    Next Up
                  </span>
                  <span className={isServing ? 'text-emerald-600 font-bold' : ''}>Called</span>
                </div>
              </div>
            )}

            {/* People Ahead + Live MM:SS Countdown */}
            {isWaiting && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div
                    className={`rounded-2xl border p-4 text-center transition-colors duration-300 ${
                      positionPulse
                        ? 'border-amber-300 bg-amber-50/70'
                        : 'border-slate-200/80 bg-slate-50/70'
                    }`}
                  >
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      People Ahead
                    </span>
                    <div className="mt-1 font-mono text-3xl font-extrabold text-amber-600 tabular-nums">
                      {peopleAhead}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {peopleAhead === 0 ? "You're next!" : `${peopleAhead} customer${peopleAhead === 1 ? '' : 's'}`}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-4 text-center">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                      Est. Countdown
                    </span>
                    <div
                      data-testid="live-countdown"
                      className="mt-1 font-mono text-3xl font-extrabold tracking-tight text-indigo-600 tabular-nums"
                    >
                      {waitInfo.countdownText}
                    </div>
                    <p className="mt-1 text-[10px] text-slate-500">
                      {currentlyServingCalledAt
                        ? `Current ~${waitInfo.remainingCurrentMinutes}m · ${peopleAhead}×${queue.avgServiceTime}m`
                        : `${peopleAhead} ahead · ${queue.avgServiceTime}m avg`}
                    </p>
                  </div>
                </div>

                {/* Currently Serving Banner */}
                <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs">
                  <span className="text-xs font-semibold text-slate-500">Currently Serving</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-extrabold text-indigo-700">
                      {currentlyServing || 'Counter Idle'}
                    </span>
                    {currentServingCounter && (
                      <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                        {currentServingCounter}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Sound Control */}
            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
              <span className="font-medium text-slate-500">Sound chime on turn call</span>
              <button
                type="button"
                onClick={() => {
                  setSoundEnabled(!soundEnabled);
                  if (!soundEnabled) playChime();
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  soundEnabled
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                {soundEnabled ? <IconVolume2 className="h-3.5 w-3.5" /> : <IconVolumeX className="h-3.5 w-3.5" />}
                <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
              </button>
            </div>

            {/* Leave Queue Action */}
            {isWaiting && (
              <div className="mt-4 border-t border-slate-100 pt-4 text-center">
                <button
                  type="button"
                  onClick={() => setShowCancelModal(true)}
                  className="text-xs font-bold text-slate-400 transition hover:text-rose-600"
                >
                  Leave Queue / Cancel My Token
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Desktop Push Notifications Card */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                  {pushSubscribed ? <IconBell className="h-4 w-4" /> : <IconBellOff className="h-4 w-4" />}
                </span>
                <h2 className="text-sm font-extrabold text-slate-900">Desktop Notifications</h2>
                {pushSubscribed && (
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    Active
                  </span>
                )}
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                Get instant desktop alerts when your turn is approaching or called—even if this tab is minimized or you are in another app.
              </p>
            </div>

            {pushSupported && pushPermission !== 'denied' && (
              <div className="shrink-0">
                {pushSubscribed ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={pushBusy}
                    onClick={handleDisablePush}
                  >
                    {pushBusy ? 'Updating…' : 'Disable Notifications'}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={pushBusy}
                    onClick={handleEnablePush}
                  >
                    {pushBusy ? 'Enabling…' : 'Enable Notifications'}
                  </Button>
                )}
              </div>
            )}
          </div>

          {!pushSupported && (
            <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              Desktop push notifications are not supported by this browser. Live in-app updates below will still notify you while this page is open.
            </div>
          )}

          {pushSupported && pushPermission === 'denied' && (
            <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              Notifications are currently blocked in your browser settings. Allow notifications in site settings and reload to enable desktop alerts.
            </div>
          )}

          {pushFeedback && (
            <div className="mt-3 rounded-2xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-2 text-xs font-medium text-indigo-800">
              {pushFeedback}
            </div>
          )}
        </div>

        {/* In-App Notification Center */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-card space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">Notifications</h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-[11px] font-bold text-indigo-600 hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <div className="py-6 text-center">
              <IconBell className="mx-auto h-6 w-6 text-slate-300" />
              <p className="mt-2 text-xs text-slate-400">
                No notifications yet. Live updates will appear here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {notifications.map((n) => {
                const meta = NOTIF_META[n.type] || {
                  label: n.type.replace(/_/g, ' '),
                  cls: 'bg-slate-100 text-slate-700 border-slate-200',
                  Icon: IconBell,
                };
                const CatIcon = meta.Icon;
                return (
                  <div
                    key={n.id}
                    className={`rounded-2xl border p-3.5 transition ${
                      n.isRead
                        ? 'border-slate-100 bg-slate-50/60'
                        : 'border-indigo-200 bg-indigo-50/40 shadow-xs'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.cls}`}
                        >
                          <CatIcon className="h-3 w-3" />
                          <span>{meta.label}</span>
                        </span>
                        {!n.isRead && (
                          <span className="h-2 w-2 rounded-full bg-indigo-600" title="Unread" />
                        )}
                      </div>

                      {!n.isRead ? (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(n.id)}
                          className="shrink-0 text-[10px] font-bold text-indigo-600 hover:underline"
                        >
                          Mark read
                        </button>
                      ) : (
                        <span className="shrink-0 text-[10px] font-medium text-slate-400">Read</span>
                      )}
                    </div>

                    <div className="mt-1.5 text-xs font-extrabold text-slate-900">{n.title}</div>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{n.message}</p>
                    <div className="mt-1.5 text-[10px] text-slate-400">
                      {new Date(n.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {planCapabilities?.turnApproachingNotifications && (
            <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
              <span>Approaching turn alerts enabled</span>
              <span className="font-bold text-indigo-600">{planCapabilities.planName}</span>
            </div>
          )}
        </div>

        {/* Footer Info */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-center shadow-xs">
          <p className="text-xs text-slate-600">
            Estimated wait adjusts automatically as customers ahead are served.
          </p>
          <div className="mt-1.5 text-[11px] text-slate-400">
            Token generated at{' '}
            {new Date(token.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
        </div>
      </div>

      {/* Cancel Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showCancelModal}
        title="Cancel Your Token?"
        description="Are you sure you want to leave the queue? You will forfeit your current spot in line."
        confirmLabel="Yes, Leave Queue"
        cancelLabel="Keep My Place"
        loading={cancelling}
        onConfirm={handleCancelToken}
        onCancel={() => !cancelling && setShowCancelModal(false)}
      />
    </div>
  );
}
