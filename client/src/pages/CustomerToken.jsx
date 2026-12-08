import { useState, useEffect, useCallback } from 'react';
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

const NOTIF_BADGE = {
  queue_joined: { label: 'Joined', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', icon: '✓' },
  token_confirmed: { label: 'Confirmed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: '🎫' },
  turn_approaching: { label: 'Approaching', cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: '⏳' },
  next_in_line: { label: 'Next Up', cls: 'bg-indigo-100 text-indigo-800 border-indigo-300', icon: '⚡' },
  turn_called: { label: 'Called', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300', icon: '📢' },
  token_skipped: { label: 'Skipped', cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: '↷' },
  token_cancelled: { label: 'Cancelled', cls: 'bg-rose-50 text-rose-700 border-rose-200', icon: '✕' },
  queue_closed: { label: 'Closed', cls: 'bg-rose-50 text-rose-700 border-rose-200', icon: '🔒' },
  queue_paused: { label: 'Paused', cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: '⏸' },
  queue_resumed: { label: 'Resumed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: '▶' },
  service_completed: { label: 'Completed', cls: 'bg-slate-100 text-slate-700 border-slate-200', icon: '★' },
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

  // Silently sync an already-granted browser subscription (never triggers permission prompt on load)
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

  // Real-time Socket.IO synchronization in token-specific & queue rooms
  useEffect(() => {
    if (!tokenId) return;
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
      <div className="grid min-h-[60vh] place-items-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent mb-3" />
          <p className="text-sm font-semibold text-slate-600">Loading your digital token…</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h2 className="text-xl font-black text-slate-900">Token Not Found</h2>
        <p className="mt-2 text-sm text-slate-600">{error || 'Unable to locate this ticket.'}</p>
        <Link to="/" className="mt-6 inline-block text-sm font-bold text-indigo-600 hover:underline">
          Return to QueueLess Home
        </Link>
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
  const isCancelled = token.status === 'cancelled';

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  // Timestamp-based live countdown in MM:SS format (updates every second, never restarts on refresh)
  const waitInfo = calculateEstimatedWaitTime({
    avgServiceTime: queue?.avgServiceTime,
    peopleAhead,
    currentlyServingCalledAt: isWaiting ? currentlyServingCalledAt : null,
    estimatedWaitUntil: isWaiting ? (estimatedWaitUntil || token.estimatedWaitUntil) : null,
    serverClockOffsetMs: clockOffsetMs,
    now: nowMs,
  });

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50/70 via-slate-50 to-white px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-md space-y-6">
        {/* Live Incoming Notification Toast */}
        {liveToast && (
          <div
            role="status"
            className="flex items-start justify-between gap-3 rounded-2xl border border-indigo-200 bg-white p-4 shadow-lift"
          >
            <div>
              <div className="text-xs font-extrabold text-indigo-700">{liveToast.title}</div>
              <p className="mt-0.5 text-xs text-slate-700">{liveToast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              className="text-xs font-bold text-slate-400 hover:text-slate-600"
              aria-label="Dismiss notification"
            >
              ✕
            </button>
          </div>
        )}

        {/* Main Digital Ticket Card */}
        <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-card">
          {/* Header */}
          <div className="border-b border-slate-100 bg-slate-50/80 px-6 py-4 text-center">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
              {business.name}
            </span>
            <h1 className="text-base font-extrabold text-slate-900">{queue.name}</h1>
          </div>

          <div className="p-6 sm:p-8">
            {/* Queue Status Notice (if closed or paused while waiting) */}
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

            {/* Status Announcement Hero */}
            {isServing ? (
              <div className="animate-pulse rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-5 text-center shadow-lg">
                <span className="inline-block rounded-full bg-emerald-600 px-3 py-1 text-xs font-black uppercase tracking-wider text-white">
                  It&apos;s Your Turn!
                </span>
                <h2 className="mt-2 text-2xl font-black text-emerald-950 sm:text-3xl">
                  Proceed to {token.counterName || 'Counter 1'}
                </h2>
                <p className="mt-1 text-xs text-emerald-800">
                  Staff is ready to serve you now.
                </p>
              </div>
            ) : isWaiting ? (
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-center">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700">
                  <span className="h-2 w-2 rounded-full bg-indigo-600 animate-ping" />
                  <span>
                    {peopleAhead === 0
                      ? "You're next in line · Live tracking active"
                      : "You're in line · Live tracking active"}
                  </span>
                </div>
              </div>
            ) : isCompleted ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Service Completed
                </span>
                <p className="mt-1 text-xs text-slate-500">Thank you for visiting today!</p>
              </div>
            ) : isSkipped ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                  Your Turn Was Skipped
                </span>
                <p className="mt-1 text-xs text-amber-700">
                  Please approach the counter staff to have your token recalled.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-center">
                <span className="text-xs font-bold uppercase tracking-wider text-red-800">
                  Token Cancelled
                </span>
              </div>
            )}

            {/* Token Badge Display */}
            <div className="my-6 text-center">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Your Token Number
              </span>
              <div className="mt-1 font-mono text-5xl font-black tracking-tight text-slate-900 sm:text-6xl">
                {token.tokenNumber}
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-700">
                {token.customerName}
              </p>
            </div>

            {/* Live Queue Progress (Only for Waiting) */}
            {isWaiting && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4 text-center">
                    <span className="text-xs font-semibold text-slate-500">People Ahead</span>
                    <div className="mt-1 font-mono text-3xl font-black text-amber-600">
                      {peopleAhead}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {peopleAhead === 0 ? "You're next in line!" : `${peopleAhead} customers`}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 text-center">
                    <span className="text-xs font-semibold text-slate-500">Estimated Wait</span>
                    <div
                      data-testid="live-countdown"
                      className="mt-1 font-mono text-3xl font-black tracking-tight text-indigo-600"
                    >
                      {waitInfo.countdownText}
                    </div>
                    <p className="mt-1 text-[10px] text-slate-500">
                      {currentlyServingCalledAt ? (
                        <>Current: ~{waitInfo.remainingCurrentMinutes}m · Ahead: {peopleAhead} × {queue.avgServiceTime}m</>
                      ) : (
                        <>{peopleAhead} ahead · {queue.avgServiceTime}m / person</>
                      )}
                    </p>
                  </div>
                </div>

                {/* Currently Serving Counter Info */}
                <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
                  <span className="text-xs font-semibold text-slate-600">
                    Currently Serving:
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-extrabold text-indigo-700">
                      {currentlyServing || 'Counter Idle'}
                    </span>
                    {currentServingCounter && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                        {currentServingCounter}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Sound alert switch & Chime trigger */}
            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
              <span className="text-slate-500">Sound notification on call</span>
              <button
                type="button"
                onClick={() => {
                  setSoundEnabled(!soundEnabled);
                  if (!soundEnabled) playChime();
                }}
                className={`rounded-lg px-2.5 py-1 font-bold transition ${
                  soundEnabled
                    ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                    : 'bg-slate-100 text-slate-500 border border-slate-200'
                }`}
              >
                {soundEnabled ? '🔔 Sound On' : '🔕 Muted'}
              </button>
            </div>

            {/* Cancel Button */}
            {isWaiting && (
              <div className="mt-6 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowCancelModal(true)}
                  className="w-full text-center text-xs font-bold text-slate-400 hover:text-red-600 transition"
                >
                  Leave Queue / Cancel My Token
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Desktop Push Notifications Section */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-50 text-xs text-indigo-700">
                  🔔
                </span>
                <h2 className="text-sm font-extrabold text-slate-900">Desktop Notifications</h2>
                {pushSubscribed && (
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    Active
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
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
              Notifications are currently blocked in your browser settings. Click the lock or tune icon next to the address bar and allow notifications, then reload to enable desktop alerts.
            </div>
          )}

          {pushFeedback && (
            <div className="mt-3 rounded-2xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-2 text-xs font-medium text-indigo-800">
              {pushFeedback}
            </div>
          )}
        </div>

        {/* Notification History Section */}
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
            <p className="py-4 text-center text-xs text-slate-400">
              No notifications yet. Live updates will appear here automatically.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {notifications.map((n) => {
                const badge = NOTIF_BADGE[n.type] || {
                  label: n.type.replace(/_/g, ' '),
                  cls: 'bg-slate-100 text-slate-700 border-slate-200',
                  icon: '•',
                };
                return (
                  <div
                    key={n.id}
                    className={`rounded-2xl border p-3.5 transition ${
                      n.isRead
                        ? 'border-slate-100 bg-slate-50/50'
                        : 'border-indigo-200 bg-indigo-50/40 shadow-sm'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                        >
                          <span>{badge.icon}</span>
                          <span>{badge.label}</span>
                        </span>
                        {!n.isRead && (
                          <span className="h-2 w-2 rounded-full bg-indigo-600" title="Unread" />
                        )}
                      </div>

                      {!n.isRead ? (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(n.id)}
                          className="text-[10px] font-bold text-indigo-600 hover:underline shrink-0"
                        >
                          Mark read
                        </button>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-400 shrink-0">Read</span>
                      )}
                    </div>

                    <div className="mt-1.5 text-xs font-extrabold text-slate-900">{n.title}</div>
                    <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">{n.message}</p>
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
            <div className="border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 flex items-center justify-between">
              <span>Approaching turn alerts active</span>
              <span className="font-bold text-indigo-600">{planCapabilities.planName}</span>
            </div>
          )}
        </div>

        {/* Informative helper box */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-center shadow-sm">
          <p className="text-xs text-slate-600">
            Estimated wait times adjust automatically in real time as customers are served.
          </p>
          <div className="mt-2 text-[11px] text-slate-400">
            Token generated at{' '}
            {new Date(token.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
        </div>
      </div>

      {/* Cancel Confirmation Modal */}
      {showCancelModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-100 bg-white p-6 shadow-2xl">
            <h3 className="text-base font-extrabold text-slate-900">Cancel Your Token?</h3>
            <p className="mt-2 text-xs text-slate-600">
              Are you sure you want to leave the queue? You will forfeit your position in line.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button
                variant="secondary"
                size="md"
                onClick={() => setShowCancelModal(false)}
                disabled={cancelling}
                className="text-xs"
              >
                Keep My Place
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={handleCancelToken}
                disabled={cancelling}
                className="text-xs !bg-red-600 hover:!bg-red-700"
              >
                {cancelling ? 'Cancelling…' : 'Yes, Leave Queue'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
