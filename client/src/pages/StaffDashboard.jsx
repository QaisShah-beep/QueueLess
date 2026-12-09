import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../api.js';
import { getSocket } from '../socket.js';
import { calculateEstimatedWaitTime } from '../utils/waitTime.js';
import Button from '../components/Button.jsx';
import FormField from '../components/FormField.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Tooltip from '../components/Tooltip.jsx';
import { openCommandPalette } from '../components/CommandPalette.jsx';
import { TableRowsSkeleton } from '../components/Skeleton.jsx';
import {
  IconMegaphone,
  IconCheck,
  IconSkipForward,
  IconBell,
  IconArrowRight,
  IconClock,
  IconUsers,
  IconUserPlus,
  IconSearch,
  IconX,
  IconAlertTriangle,
  IconCheckCircle,
  IconZap,
} from '../components/Icons.jsx';

export default function StaffDashboard() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();

  const [queues, setQueues] = useState([]);
  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState('all');
  const [selectedQueueId, setSelectedQueueId] = useState('');
  const [queueDetails, setQueueDetails] = useState(null);
  const [tokens, setTokens] = useState({
    waiting: [],
    serving: [],
    skipped: [],
    recentCompleted: [],
  });
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('waiting'); // 'waiting', 'skipped', 'history'
  const [, setTick] = useState(0);

  // Cancel confirmation modal state
  const [cancelTarget, setCancelTarget] = useState(null);

  const perms = user?.permissions || {
    canCallNext: true,
    canComplete: true,
    canSkip: true,
    canRecall: true,
    canAddWalkIn: true,
    canManageStaff: false,
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const [counterName, setCounterName] = useState(() => {
    return localStorage.getItem('queueless_staff_counter') || 'Counter 1';
  });

  // Walk-in Customer Modal
  const [isWalkInOpen, setIsWalkInOpen] = useState(false);
  const [walkInName, setWalkInName] = useState('');
  const [walkInNotes, setWalkInNotes] = useState('');
  const [walkInLoading, setWalkInLoading] = useState(false);

  const loadQueues = useCallback(async () => {
    try {
      const branchQuery =
        selectedBranchId && selectedBranchId !== 'all'
          ? `?branchId=${encodeURIComponent(selectedBranchId)}`
          : '';
      const [queuesRes, branchesRes] = await Promise.all([
        api(`/queues${branchQuery}`),
        api('/branches'),
      ]);
      const list = queuesRes.queues || [];
      setQueues(list);
      setBranches(branchesRes.branches || []);

      if (list.length === 0) {
        setSelectedQueueId('');
        setQueueDetails(null);
      } else if (!selectedQueueId || !list.some((q) => q.id === selectedQueueId)) {
        setSelectedQueueId(list[0].id);
        if (list[0].assignedCounterLabel) {
          setCounterName(list[0].assignedCounterLabel);
        }
      } else {
        const currentQ = list.find((q) => q.id === selectedQueueId);
        if (currentQ?.assignedCounterLabel) {
          setCounterName(currentQ.assignedCounterLabel);
        }
      }
      return list;
    } catch (err) {
      setError(err.message || 'Failed to load queues.');
      return [];
    }
  }, [selectedQueueId, selectedBranchId]);

  const loadQueueData = useCallback(async (queueId, quiet = false) => {
    if (!queueId) return;
    if (!quiet) setLoading(true);
    try {
      const res = await api(`/queues/${queueId}`);
      setQueueDetails(res.queue);
      setTokens(res.tokens || { waiting: [], serving: [], skipped: [], recentCompleted: [] });
      setError('');
    } catch (err) {
      if (!quiet) setError(err.message || 'Failed to load queue details.');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQueues().then((list) => {
      if (list[0]?.id) {
        loadQueueData(list[0].id);
      } else {
        setLoading(false);
      }
    });
  }, [loadQueues, loadQueueData]);

  const handleQueueChange = (newQueueId) => {
    setSelectedQueueId(newQueueId);
    const matched = queues.find((q) => q.id === newQueueId);
    if (matched?.assignedCounterLabel) {
      setCounterName(matched.assignedCounterLabel);
    }
    loadQueueData(newQueueId);
  };

  const handleCounterChange = (e) => {
    const val = e.target.value;
    setCounterName(val);
    localStorage.setItem('queueless_staff_counter', val);
  };

  useEffect(() => {
    if (!user?.business?.id) return undefined;
    const socket = getSocket();
    const businessId = user.business.id;

    socket.emit('join:business', businessId);
    if (user.id) {
      socket.emit('join:user', user.id);
    }
    if (selectedQueueId) {
      socket.emit('join:queue', selectedQueueId);
    }
    if (selectedBranchId && selectedBranchId !== 'all') {
      socket.emit('join:branch', selectedBranchId);
    }

    const handleUpdate = () => {
      loadQueues();
      if (selectedQueueId) {
        loadQueueData(selectedQueueId, true);
      }
    };

    const handleStaffOrStatusChanged = async () => {
      await refreshUser();
      loadQueues();
    };

    socket.on('business:updated', handleUpdate);
    socket.on('queue:updated', handleUpdate);
    socket.on('token:updated', handleUpdate);
    socket.on('branch:updated', handleUpdate);
    socket.on('staff:updated', handleStaffOrStatusChanged);
    socket.on('business:status_changed', handleStaffOrStatusChanged);

    return () => {
      if (selectedQueueId) {
        socket.emit('leave:queue', selectedQueueId);
      }
      if (selectedBranchId && selectedBranchId !== 'all') {
        socket.emit('leave:branch', selectedBranchId);
      }
      socket.off('business:updated', handleUpdate);
      socket.off('queue:updated', handleUpdate);
      socket.off('token:updated', handleUpdate);
      socket.off('branch:updated', handleUpdate);
      socket.off('staff:updated', handleStaffOrStatusChanged);
      socket.off('business:status_changed', handleStaffOrStatusChanged);
    };
  }, [user, selectedQueueId, selectedBranchId, loadQueues, loadQueueData, refreshUser]);

  const handleCallNext = useCallback(
    async (autoFinish = true) => {
      if (!selectedQueueId) return;
      setActionLoading(true);
      try {
        const res = await api(`/tokens/${selectedQueueId}/call-next`, {
          method: 'POST',
          body: { counterName, autoFinishCurrent: autoFinish },
        });
        toast.success(
          'Customer called',
          res.token
            ? `Token ${res.token.tokenNumber} (${res.token.customerName}) called to ${counterName}.`
            : `Next customer called to ${counterName}.`
        );
        await loadQueueData(selectedQueueId, true);
      } catch (err) {
        toast.error('Call Next failed', err.message || 'Failed to call next customer.');
      } finally {
        setActionLoading(false);
      }
    },
    [selectedQueueId, counterName, loadQueueData, toast]
  );

  // Command palette shortcuts for Staff
  useEffect(() => {
    const handleCmd = (e) => {
      const { action } = e.detail || {};
      if (action === 'walk-in' && perms.canAddWalkIn && selectedQueueId) {
        setIsWalkInOpen(true);
      } else if (action === 'call-next' && perms.canCallNext && selectedQueueId && tokens.waiting.length > 0) {
        handleCallNext(Boolean(tokens.serving.length));
      }
    };
    window.addEventListener('queueless:staff-command', handleCmd);
    return () => window.removeEventListener('queueless:staff-command', handleCmd);
  }, [perms.canAddWalkIn, perms.canCallNext, selectedQueueId, tokens.waiting.length, tokens.serving.length, handleCallNext]);

  async function handleComplete(tokenId, tokenNumber = '') {
    setActionLoading(true);
    try {
      await api(`/tokens/${tokenId}/status`, {
        method: 'POST',
        body: { status: 'completed' },
      });
      toast.success('Visit completed', tokenNumber ? `Token ${tokenNumber} marked completed.` : 'Customer marked completed.');
      await loadQueueData(selectedQueueId, true);
    } catch (err) {
      toast.error('Complete failed', err.message || 'Failed to complete customer.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleSkip(tokenId, tokenNumber = '') {
    setActionLoading(true);
    try {
      await api(`/tokens/${tokenId}/status`, {
        method: 'POST',
        body: { status: 'skipped' },
      });
      toast.warning('Customer skipped', tokenNumber ? `Token ${tokenNumber} moved to Skipped.` : 'Token moved to Skipped.');
      await loadQueueData(selectedQueueId, true);
    } catch (err) {
      toast.error('Skip failed', err.message || 'Failed to skip customer.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleRecall(tokenId, tokenNumber = '') {
    setActionLoading(true);
    try {
      await api(`/tokens/${tokenId}/recall`, {
        method: 'POST',
        body: { counterName },
      });
      toast.info(
        'Customer recalled',
        tokenNumber ? `Alert sent again for token ${tokenNumber} at ${counterName}.` : `Alert sent to ${counterName}.`
      );
      await loadQueueData(selectedQueueId, true);
    } catch (err) {
      toast.error('Recall failed', err.message || 'Failed to recall customer.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    setActionLoading(true);
    try {
      await api(`/tokens/${cancelTarget.id}/status`, {
        method: 'POST',
        body: { status: 'cancelled' },
      });
      toast.success('Token cancelled', `Token ${cancelTarget.tokenNumber} has been cancelled.`);
      setCancelTarget(null);
      await loadQueueData(selectedQueueId, true);
    } catch (err) {
      toast.error('Cancel failed', err.message || 'Failed to cancel token.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleCreateWalkIn(e) {
    e.preventDefault();
    if (!walkInName.trim() || !selectedQueueId) return;

    setWalkInLoading(true);
    try {
      const res = await api(`/tokens/${selectedQueueId}/walk-in`, {
        method: 'POST',
        body: {
          customerName: walkInName.trim(),
          notes: walkInNotes.trim() || 'Walk-in customer',
        },
      });
      toast.success(
        'Walk-in token issued',
        res.token ? `Issued ${res.token.tokenNumber} for ${res.token.customerName}.` : 'Token created.'
      );
      setWalkInName('');
      setWalkInNotes('');
      setIsWalkInOpen(false);
      await loadQueueData(selectedQueueId, true);
    } catch (err) {
      toast.error('Walk-in failed', err.message || 'Failed to add walk-in customer.');
    } finally {
      setWalkInLoading(false);
    }
  }

  const currentServing = tokens.serving[0] || null;
  const nextWaiting = tokens.waiting[0] || null;

  const queueStatusBadge = queueDetails ? (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold capitalize ${
        queueDetails.status === 'active'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
          : queueDetails.status === 'paused'
          ? 'border-amber-200 bg-amber-50 text-amber-700'
          : 'border-slate-200 bg-slate-100 text-slate-600'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          queueDetails.status === 'active'
            ? 'bg-emerald-500 animate-pulse'
            : queueDetails.status === 'paused'
            ? 'bg-amber-500'
            : 'bg-slate-400'
        }`}
      />
      {queueDetails.status}
    </span>
  ) : null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-16">
      {/* Sticky Top Control Bar */}
      <div className="sticky top-16 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-xs">
              <IconZap className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm font-extrabold text-slate-900 sm:text-base">
                  Staff Queue Console
                </h1>
                <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                  {user.fullName}
                </span>
                {queueStatusBadge}
              </div>
              <p className="text-[11px] text-slate-500">
                {user?.business?.name}
                {branches.length === 1 && ` · ${branches[0].name}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={openCommandPalette}
              className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
            >
              <IconSearch className="h-3.5 w-3.5 text-slate-400" />
              <kbd className="text-[10px] font-semibold">Ctrl K</kbd>
            </button>

            {branches.length > 1 && (
              <select
                aria-label="Filter by assigned branch"
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-xs focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">All Assigned Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}

            {/* Counter Name Input */}
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5">
              <span className="text-[11px] font-semibold text-slate-500">Counter:</span>
              <input
                type="text"
                value={counterName}
                onChange={handleCounterChange}
                placeholder="Counter 1"
                className="w-24 bg-transparent text-xs font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500 rounded px-1"
              />
            </div>

            {/* Queue Selector */}
            {queues.length > 0 && (
              <select
                aria-label="Select queue"
                value={selectedQueueId}
                onChange={(e) => handleQueueChange(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 shadow-xs transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                {queues.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.name} ({q.prefix}) · {q.waitingCount} waiting
                  </option>
                ))}
              </select>
            )}

            {perms.canAddWalkIn && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsWalkInOpen(true)}
                disabled={!selectedQueueId}
              >
                <IconUserPlus className="h-3.5 w-3.5 text-indigo-600" />
                <span>Walk-In</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 animate-fade-up">
        {error && (
          <div className="mb-6 flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-700">
            <IconAlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {queues.length === 0 && !loading ? (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-14 text-center shadow-card">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-indigo-100 bg-indigo-50 text-indigo-600">
              <IconUsers className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-lg font-extrabold text-slate-900">
              {user.role === 'staff' ? 'No counters assigned yet' : 'No queues configured yet'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
              {user.role === 'staff'
                ? 'Please ask your business owner to assign you to a branch or counter in Staff Management.'
                : 'Create at least one queue in the Owner Dashboard before calling tokens.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left 7 Columns: Currently Serving Hero + Next Customer Spotlight + KPI Strip */}
            <div className="lg:col-span-7 space-y-5">
              {/* CURRENTLY SERVING HERO CARD */}
              <div className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-7">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-indigo-600 live-dot" />
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                      Currently Serving
                    </span>
                  </div>
                  <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-0.5 text-xs font-bold text-indigo-700">
                    {counterName}
                  </span>
                </div>

                {loading ? (
                  <div className="py-10">
                    <TableRowsSkeleton rows={2} />
                  </div>
                ) : currentServing ? (
                  <div className="pt-6 text-center">
                    <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                      Active Token
                    </span>
                    <div className="mt-1 font-mono text-6xl font-extrabold tracking-tight text-slate-900 sm:text-7xl">
                      {currentServing.tokenNumber}
                    </div>
                    <div className="mt-2 text-xl font-bold text-slate-800">
                      {currentServing.customerName}
                    </div>
                    {currentServing.notes && (
                      <p className="mt-1 text-xs italic text-slate-500">
                        &ldquo;{currentServing.notes}&rdquo;
                      </p>
                    )}

                    {(() => {
                      const servingWait = calculateEstimatedWaitTime({
                        avgServiceTime: queueDetails?.avgServiceTime,
                        peopleAhead: 0,
                        currentlyServingCalledAt: currentServing.calledAt,
                        now: Date.now(),
                      });
                      return (
                        <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-2 text-xs">
                          <span className="text-slate-500">
                            Called{' '}
                            <strong className="text-slate-800">
                              {new Date(currentServing.calledAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </strong>
                          </span>
                          <span className="text-slate-300">|</span>
                          <span className="font-mono font-semibold text-indigo-700 tabular-nums">
                            Elapsed: {servingWait.elapsedMinutes}m {servingWait.elapsedSeconds % 60}s
                          </span>
                          <span className="text-slate-300">|</span>
                          <span className="font-semibold text-emerald-700">
                            ~{servingWait.remainingCurrentMinutes}m target left
                          </span>
                        </div>
                      );
                    })()}

                    {/* Primary Staff Action Grid */}
                    <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <Button
                        variant="emerald"
                        size="md"
                        onClick={() => handleComplete(currentServing.id, currentServing.tokenNumber)}
                        disabled={actionLoading || !perms.canComplete}
                        title={!perms.canComplete ? 'Permission disabled by owner' : 'Mark service completed'}
                        className="w-full"
                      >
                        <IconCheck className="h-4 w-4" />
                        <span>Complete</span>
                      </Button>

                      <Button
                        variant="secondary"
                        size="md"
                        onClick={() => handleSkip(currentServing.id, currentServing.tokenNumber)}
                        disabled={actionLoading || !perms.canSkip}
                        title={!perms.canSkip ? 'Permission disabled by owner' : 'Move to skipped'}
                        className="w-full"
                      >
                        <IconSkipForward className="h-4 w-4 text-amber-600" />
                        <span>Skip</span>
                      </Button>

                      <Button
                        variant="secondary"
                        size="md"
                        onClick={() => handleRecall(currentServing.id, currentServing.tokenNumber)}
                        disabled={actionLoading || !perms.canRecall}
                        title={!perms.canRecall ? 'Permission disabled by owner' : 'Send repeat alert'}
                        className="w-full !border-indigo-200 !text-indigo-700 hover:!bg-indigo-50"
                      >
                        <IconBell className="h-4 w-4" />
                        <span>Recall</span>
                      </Button>
                    </div>

                    <div className="mt-5 border-t border-slate-100 pt-5 flex justify-center">
                      <Button
                        variant="primary"
                        size="lg"
                        onClick={() => handleCallNext(true)}
                        disabled={actionLoading || tokens.waiting.length === 0 || !perms.canCallNext}
                        className="w-full sm:w-auto"
                      >
                        <IconCheckCircle className="h-4 w-4" />
                        <span>Finish &amp; Call Next</span>
                        <IconArrowRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="py-12 text-center">
                    <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-indigo-100 bg-indigo-50 text-indigo-600">
                      <IconMegaphone className="h-7 w-7" />
                    </div>
                    <h3 className="mt-4 text-lg font-extrabold text-slate-900">
                      Counter Ready for Next Customer
                    </h3>
                    <p className="mx-auto mt-1 max-w-xs text-xs text-slate-500">
                      {tokens.waiting.length > 0
                        ? `${tokens.waiting.length} customer(s) waiting in line right now.`
                        : 'The waiting line is currently empty.'}
                    </p>

                    <div className="mt-6 flex justify-center">
                      <Button
                        variant="primary"
                        size="lg"
                        onClick={() => handleCallNext(false)}
                        disabled={actionLoading || tokens.waiting.length === 0 || !perms.canCallNext}
                      >
                        <IconMegaphone className="h-4 w-4" />
                        <span>Call Next Customer</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* NEXT CUSTOMER SPOTLIGHT */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3.5">
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-indigo-200 bg-indigo-50 font-mono text-sm font-extrabold text-indigo-700">
                      {nextWaiting ? nextWaiting.tokenNumber : '—'}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                          Up Next in Line
                        </span>
                        {nextWaiting && (
                          <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                            Position #1
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-slate-900">
                        {nextWaiting ? nextWaiting.customerName : 'No customers waiting'}
                      </div>
                    </div>
                  </div>

                  {nextWaiting && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleCallNext(Boolean(currentServing))}
                      disabled={actionLoading || !perms.canCallNext}
                    >
                      <span>{currentServing ? 'Finish & Call' : 'Call Now'}</span>
                      <IconArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              {/* TELEMETRY STRIP */}
              <div className="grid grid-cols-3 gap-3.5">
                <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs text-center">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Waiting
                  </span>
                  <div className="mt-1 font-mono text-2xl font-extrabold text-amber-600 tabular-nums">
                    {tokens.waiting.length}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs text-center">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Completed
                  </span>
                  <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-600 tabular-nums">
                    {tokens.recentCompleted.length}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs text-center">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Skipped
                  </span>
                  <div className="mt-1 font-mono text-2xl font-extrabold text-slate-700 tabular-nums">
                    {tokens.skipped.length}
                  </div>
                </div>
              </div>
            </div>

            {/* Right 5 Columns: Waiting / Skipped / Completed Tabs */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-slate-200/90 bg-white shadow-card overflow-hidden">
                <div className="flex border-b border-slate-200/80 bg-slate-50/70 px-4 pt-3">
                  {[
                    { id: 'waiting', label: 'Waiting', count: tokens.waiting.length },
                    { id: 'skipped', label: 'Skipped', count: tokens.skipped.length },
                    { id: 'history', label: 'Completed', count: tokens.recentCompleted.length },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex items-center gap-1.5 border-b-2 px-3 pb-3 text-xs font-bold transition ${
                        activeTab === tab.id
                          ? 'border-indigo-600 text-indigo-700'
                          : 'border-transparent text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono ${
                          activeTab === tab.id
                            ? 'bg-indigo-100 text-indigo-700'
                            : 'bg-slate-200/70 text-slate-600'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="p-4 max-h-[580px] overflow-y-auto">
                  {loading ? (
                    <TableRowsSkeleton rows={4} />
                  ) : (
                    <>
                      {/* TAB 1: WAITING */}
                      {activeTab === 'waiting' && (
                        <>
                          {tokens.waiting.length === 0 ? (
                            <div className="py-14 text-center">
                              <IconClock className="mx-auto h-7 w-7 text-slate-300" />
                              <p className="mt-2 text-xs font-semibold text-slate-500">
                                No customers waiting in line.
                              </p>
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              {tokens.waiting.map((tok, idx) => (
                                <div
                                  key={tok.id}
                                  className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 transition hover:border-indigo-200 hover:bg-white"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-indigo-100 bg-indigo-50 font-mono text-xs font-bold text-indigo-700">
                                      {idx + 1}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="font-mono text-sm font-extrabold text-slate-900">
                                        {tok.tokenNumber}
                                      </div>
                                      <div className="truncate text-xs font-semibold text-slate-700">
                                        {tok.customerName}
                                      </div>
                                      {tok.customerPhone && (
                                        <div className="text-[10px] text-slate-400">{tok.customerPhone}</div>
                                      )}
                                      <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                                        <IconClock className="h-3 w-3" />
                                        <span>
                                          {calculateEstimatedWaitTime({
                                            avgServiceTime: queueDetails?.avgServiceTime,
                                            peopleAhead: idx,
                                            currentlyServingCalledAt: currentServing?.calledAt,
                                            now: Date.now(),
                                          }).displayTime}
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleRecall(tok.id, tok.tokenNumber)}
                                      disabled={actionLoading || !perms.canRecall}
                                      className="rounded-xl bg-indigo-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-40"
                                      title="Call directly"
                                    >
                                      Call
                                    </button>
                                    <Tooltip label="Skip customer">
                                      <button
                                        type="button"
                                        onClick={() => handleSkip(tok.id, tok.tokenNumber)}
                                        disabled={actionLoading || !perms.canSkip}
                                        className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-amber-600 disabled:opacity-40"
                                        aria-label={`Skip ${tok.tokenNumber}`}
                                      >
                                        <IconSkipForward className="h-3.5 w-3.5" />
                                      </button>
                                    </Tooltip>
                                    <Tooltip label="Cancel token">
                                      <button
                                        type="button"
                                        onClick={() => setCancelTarget({ id: tok.id, tokenNumber: tok.tokenNumber, customerName: tok.customerName })}
                                        disabled={actionLoading || !perms.canSkip}
                                        className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                                        aria-label={`Cancel ${tok.tokenNumber}`}
                                      >
                                        <IconX className="h-3.5 w-3.5" />
                                      </button>
                                    </Tooltip>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}

                      {/* TAB 2: SKIPPED */}
                      {activeTab === 'skipped' && (
                        <>
                          {tokens.skipped.length === 0 ? (
                            <div className="py-14 text-center text-xs text-slate-400">
                              No skipped customers right now.
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              {tokens.skipped.map((tok) => (
                                <div
                                  key={tok.id}
                                  className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5"
                                >
                                  <div>
                                    <div className="font-mono text-sm font-extrabold text-amber-950">
                                      {tok.tokenNumber}
                                    </div>
                                    <div className="text-xs font-medium text-amber-900">
                                      {tok.customerName}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <Button
                                      variant="primary"
                                      size="sm"
                                      onClick={() => handleRecall(tok.id, tok.tokenNumber)}
                                      disabled={actionLoading || !perms.canRecall}
                                      className="!bg-amber-600 hover:!bg-amber-700"
                                    >
                                      Recall
                                    </Button>
                                    <button
                                      type="button"
                                      onClick={() => setCancelTarget({ id: tok.id, tokenNumber: tok.tokenNumber, customerName: tok.customerName })}
                                      disabled={actionLoading || !perms.canSkip}
                                      className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}

                      {/* TAB 3: HISTORY */}
                      {activeTab === 'history' && (
                        <>
                          {tokens.recentCompleted.length === 0 ? (
                            <div className="py-14 text-center text-xs text-slate-400">
                              No completed customers today yet.
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {tokens.recentCompleted.map((tok) => (
                                <div
                                  key={tok.id}
                                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/50 px-3.5 py-2.5 text-xs"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-bold text-slate-900">
                                      {tok.tokenNumber}
                                    </span>
                                    <span className="text-slate-600">{tok.customerName}</span>
                                  </div>
                                  <span className="font-semibold text-emerald-600">
                                    {tok.completedAt
                                      ? new Date(tok.completedAt).toLocaleTimeString([], {
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })
                                      : 'Completed'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Cancel Token Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        title={`Cancel token ${cancelTarget?.tokenNumber || ''}?`}
        description={`This will cancel ${cancelTarget?.customerName || 'this customer'}'s active place in the queue.`}
        confirmLabel="Cancel Token"
        loading={actionLoading}
        onConfirm={handleConfirmCancel}
        onCancel={() => !actionLoading && setCancelTarget(null)}
      />

      {/* WALK-IN CUSTOMER MODAL */}
      {isWalkInOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-modal animate-modal">
            <button
              type="button"
              onClick={() => setIsWalkInOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close dialog"
            >
              <IconX className="h-4 w-4" />
            </button>
            <h3 className="text-base font-extrabold text-slate-900">Add Walk-In Customer</h3>
            <p className="mt-1 text-xs text-slate-500">
              Generate a sequential token on behalf of an in-person visitor.
            </p>

            <form onSubmit={handleCreateWalkIn} className="mt-4 space-y-4">
              <FormField
                id="walkInName"
                label="Customer Name"
                placeholder="e.g. Ayesha Siddiqui"
                value={walkInName}
                onChange={(e) => setWalkInName(e.target.value)}
                required
              />

              <FormField
                id="walkInNotes"
                label="Notes / Counter (Optional)"
                placeholder="e.g. Walk-in, Senior citizen"
                value={walkInNotes}
                onChange={(e) => setWalkInNotes(e.target.value)}
              />

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  onClick={() => setIsWalkInOpen(false)}
                  disabled={walkInLoading}
                >
                  Cancel
                </Button>
                <Button variant="primary" size="sm" type="submit" disabled={walkInLoading}>
                  {walkInLoading ? 'Generating…' : 'Issue Token'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
