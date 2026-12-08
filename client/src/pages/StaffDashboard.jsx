import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api.js';
import { getSocket } from '../socket.js';
import { calculateEstimatedWaitTime } from '../utils/waitTime.js';
import Button from '../components/Button.jsx';
import FormField from '../components/FormField.jsx';

export default function StaffDashboard() {
  const { user, refreshUser } = useAuth();

  const [queues, setQueues] = useState([]);
  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState('all');
  const [selectedQueueId, setSelectedQueueId] = useState('');
  const [queueDetails, setQueueDetails] = useState(null);
  const [tokens, setTokens] = useState({ waiting: [], serving: [], skipped: [], recentCompleted: [] });
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('waiting'); // 'waiting', 'skipped', 'history'
  const [, setTick] = useState(0);

  const perms = user?.permissions || {
    canCallNext: true,
    canComplete: true,
    canSkip: true,
    canRecall: true,
    canAddWalkIn: true,
    canManageStaff: false,
  };

  // Auto-decrement wait time countdown and live elapsed timer every second/minute
  useEffect(() => {
    const timer = setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Counter name state (persisted in localStorage or synced from staff counter assignment)
  const [counterName, setCounterName] = useState(() => {
    return localStorage.getItem('queueless_staff_counter') || 'Counter 1';
  });

  // Walk-in Customer Modal
  const [isWalkInOpen, setIsWalkInOpen] = useState(false);
  const [walkInName, setWalkInName] = useState('');
  const [walkInNotes, setWalkInNotes] = useState('');
  const [walkInLoading, setWalkInLoading] = useState(false);

  // Load assigned queues and branches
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

  // Load tokens for current selected queue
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

  // Initial load
  useEffect(() => {
    loadQueues().then((list) => {
      if (list[0]?.id) {
        loadQueueData(list[0].id);
      } else {
        setLoading(false);
      }
    });
  }, [loadQueues, loadQueueData]);

  // When selected queue changes
  const handleQueueChange = (newQueueId) => {
    setSelectedQueueId(newQueueId);
    const matched = queues.find((q) => q.id === newQueueId);
    if (matched?.assignedCounterLabel) {
      setCounterName(matched.assignedCounterLabel);
    }
    loadQueueData(newQueueId);
  };

  // Save counter name to localStorage
  const handleCounterChange = (e) => {
    const val = e.target.value;
    setCounterName(val);
    localStorage.setItem('queueless_staff_counter', val);
  };

  // Real-time Socket.IO synchronization
  useEffect(() => {
    if (!user?.business?.id) return;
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

  // Action: Call Next
  async function handleCallNext(autoFinish = true) {
    if (!selectedQueueId) return;
    setActionLoading(true);
    try {
      await api(`/tokens/${selectedQueueId}/call-next`, {
        method: 'POST',
        body: { counterName, autoFinishCurrent: autoFinish },
      });
      await loadQueueData(selectedQueueId, true);
    } catch (err) {
      alert(err.message || 'Failed to call next customer');
    } finally {
      setActionLoading(false);
    }
  }

  // Action: Complete Token
  async function handleComplete(tokenId) {
    setActionLoading(true);
    try {
      await api(`/tokens/${tokenId}/status`, {
        method: 'POST',
        body: { status: 'completed' },
      });
      await loadQueueData(selectedQueueId, true);
    } catch (err) {
      alert(err.message || 'Failed to complete customer');
    } finally {
      setActionLoading(false);
    }
  }

  // Action: Skip Token
  async function handleSkip(tokenId) {
    setActionLoading(true);
    try {
      await api(`/tokens/${tokenId}/status`, {
        method: 'POST',
        body: { status: 'skipped' },
      });
      await loadQueueData(selectedQueueId, true);
    } catch (err) {
      alert(err.message || 'Failed to skip customer');
    } finally {
      setActionLoading(false);
    }
  }

  // Action: Recall Token (Announce again / return to serving)
  async function handleRecall(tokenId) {
    setActionLoading(true);
    try {
      await api(`/tokens/${tokenId}/recall`, {
        method: 'POST',
        body: { counterName },
      });
      await loadQueueData(selectedQueueId, true);
    } catch (err) {
      alert(err.message || 'Failed to recall customer');
    } finally {
      setActionLoading(false);
    }
  }

  // Action: Cancel Token
  async function handleCancel(tokenId) {
    if (!window.confirm('Are you sure you want to cancel this customer token?')) return;
    setActionLoading(true);
    try {
      await api(`/tokens/${tokenId}/status`, {
        method: 'POST',
        body: { status: 'cancelled' },
      });
      await loadQueueData(selectedQueueId, true);
    } catch (err) {
      alert(err.message || 'Failed to cancel customer');
    } finally {
      setActionLoading(false);
    }
  }

  // Action: Create Walk-in customer
  async function handleCreateWalkIn(e) {
    e.preventDefault();
    if (!walkInName.trim() || !selectedQueueId) return;

    setWalkInLoading(true);
    try {
      await api(`/tokens/${selectedQueueId}/walk-in`, {
        method: 'POST',
        body: {
          customerName: walkInName.trim(),
          notes: walkInNotes.trim() || 'Walk-in customer',
        },
      });
      setWalkInName('');
      setWalkInNotes('');
      setIsWalkInOpen(false);
      await loadQueueData(selectedQueueId, true);
    } catch (err) {
      alert(err.message || 'Failed to add walk-in customer');
    } finally {
      setWalkInLoading(false);
    }
  }

  const currentServing = tokens.serving[0] || null;

  return (
    <div className="min-h-screen bg-slate-50/70 pb-16">
      {/* Top Header / Bar */}
      <div className="border-b border-slate-200/80 bg-white sticky top-16 z-30">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 font-black text-indigo-700">
              ⚡
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold text-slate-900 leading-tight">
                  Staff Queue Console
                </h1>
                <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                  {user.fullName}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {user?.business?.name}
                {branches.length === 1 && ` · ${branches[0].name}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Branch Switcher (when assigned to multiple branches) */}
            {branches.length > 1 && (
              <select
                aria-label="Filter by assigned branch"
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none"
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
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 shadow-inner">
              <span className="text-xs font-semibold text-slate-500">Counter:</span>
              <input
                type="text"
                value={counterName}
                onChange={handleCounterChange}
                placeholder="e.g. Counter 1"
                className="w-24 bg-transparent text-xs font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500 rounded px-1"
              />
            </div>

            {/* Queue Selector */}
            {queues.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={selectedQueueId}
                  onChange={(e) => handleQueueChange(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 shadow-sm transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                >
                  {queues.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.name} ({q.prefix}) - {q.waitingCount} waiting
                    </option>
                  ))}
                </select>
              </div>
            )}

            {perms.canAddWalkIn && (
              <Button
                variant="secondary"
                size="md"
                onClick={() => setIsWalkInOpen(true)}
                disabled={!selectedQueueId}
                className="text-xs !py-1.5 !px-3"
              >
                + Walk-In
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {error && (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {queues.length === 0 && !loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-card">
            <h2 className="text-lg font-bold text-slate-900">
              {user.role === 'staff' ? 'No counters assigned yet' : 'No queues configured yet'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {user.role === 'staff'
                ? 'Please ask your business owner to assign you to a branch or counter in Staff Management.'
                : 'The business owner needs to create at least one queue before staff can begin calling tokens.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left 7 Columns: Currently Serving Panel & Big Actions */}
            <div className="lg:col-span-7 space-y-6">
              {/* CURRENTLY SERVING HERO CARD */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Currently Serving Counter
                  </span>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                    {counterName}
                  </span>
                </div>

                {currentServing ? (
                  <div className="py-6 text-center">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Token Number
                    </span>
                    <div className="font-mono text-5xl font-black text-slate-900 sm:text-6xl mt-1">
                      {currentServing.tokenNumber}
                    </div>
                    <div className="mt-2 text-lg font-bold text-slate-800">
                      {currentServing.customerName}
                    </div>
                    {currentServing.notes && (
                      <p className="mt-1 text-xs text-slate-500 italic">
                        "{currentServing.notes}"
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
                        <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500">
                          <span>
                            Called at{' '}
                            {new Date(currentServing.calledAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          <span>•</span>
                          <span className="font-semibold text-indigo-700">
                            Elapsed: {servingWait.elapsedMinutes}m {servingWait.elapsedSeconds % 60}s
                          </span>
                          <span>•</span>
                          <span className="font-semibold text-emerald-700">
                            ~{servingWait.remainingCurrentMinutes}m remaining
                          </span>
                        </div>
                      );
                    })()}

                    {/* Action buttons for current serving customer */}
                    <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <Button
                        variant="primary"
                        onClick={() => handleComplete(currentServing.id)}
                        disabled={actionLoading || !perms.canComplete}
                        title={!perms.canComplete ? 'Permission disabled by owner' : 'Complete visit'}
                        className="w-full !bg-emerald-600 hover:!bg-emerald-700 text-xs shadow-md"
                      >
                        ✓ Complete
                      </Button>

                      <Button
                        variant="secondary"
                        onClick={() => handleSkip(currentServing.id)}
                        disabled={actionLoading || !perms.canSkip}
                        title={!perms.canSkip ? 'Permission disabled by owner' : 'Skip customer'}
                        className="w-full text-xs"
                      >
                        ↷ Skip Customer
                      </Button>

                      <Button
                        variant="secondary"
                        onClick={() => handleRecall(currentServing.id)}
                        disabled={actionLoading || !perms.canRecall}
                        title={!perms.canRecall ? 'Permission disabled by owner' : 'Recall customer'}
                        className="w-full text-xs !text-indigo-600 !border-indigo-200 hover:!bg-indigo-50"
                      >
                        📢 Recall / Ping
                      </Button>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex justify-center">
                      <Button
                        variant="primary"
                        onClick={() => handleCallNext(true)}
                        disabled={actionLoading || tokens.waiting.length === 0 || !perms.canCallNext}
                        className="text-xs !py-2 !px-6"
                      >
                        Finish & Call Next →
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="py-12 text-center">
                    <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-indigo-50 text-indigo-600 mb-3">
                      <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
                      </svg>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      No Customer at Counter
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 max-w-xs mx-auto">
                      {tokens.waiting.length > 0
                        ? `${tokens.waiting.length} customer(s) waiting in line right now.`
                        : 'The queue is currently empty.'}
                    </p>

                    <div className="mt-6 flex justify-center">
                      <Button
                        variant="primary"
                        size="lg"
                        onClick={() => handleCallNext(false)}
                        disabled={actionLoading || tokens.waiting.length === 0 || !perms.canCallNext}
                        className="text-sm shadow-lift"
                      >
                        <svg className="h-5 w-5 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                        </svg>
                        Call Next Customer
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* STATS STRIP */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm text-center">
                  <span className="text-[11px] font-bold uppercase text-slate-500">Waiting</span>
                  <div className="mt-1 font-mono text-2xl font-black text-amber-600">
                    {tokens.waiting.length}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm text-center">
                  <span className="text-[11px] font-bold uppercase text-slate-500">Completed Today</span>
                  <div className="mt-1 font-mono text-2xl font-black text-emerald-600">
                    {tokens.recentCompleted.length}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm text-center">
                  <span className="text-[11px] font-bold uppercase text-slate-500">Skipped</span>
                  <div className="mt-1 font-mono text-2xl font-black text-slate-700">
                    {tokens.skipped.length}
                  </div>
                </div>
              </div>
            </div>

            {/* Right 5 Columns: Waiting Customers List & Tabs */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-200/90 bg-white shadow-card">
                {/* Tabs */}
                <div className="flex border-b border-slate-200 px-4 pt-3">
                  <button
                    onClick={() => setActiveTab('waiting')}
                    className={`flex items-center gap-1.5 border-b-2 px-3 pb-3 text-xs font-bold transition ${
                      activeTab === 'waiting'
                        ? 'border-indigo-600 text-indigo-600'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <span>Waiting in Line</span>
                    <span className="rounded-full bg-slate-100 px-1.5 py-0.2 text-[10px] text-slate-600">
                      {tokens.waiting.length}
                    </span>
                  </button>

                  <button
                    onClick={() => setActiveTab('skipped')}
                    className={`flex items-center gap-1.5 border-b-2 px-3 pb-3 text-xs font-bold transition ${
                      activeTab === 'skipped'
                        ? 'border-indigo-600 text-indigo-600'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <span>Skipped</span>
                    <span className="rounded-full bg-slate-100 px-1.5 py-0.2 text-[10px] text-slate-600">
                      {tokens.skipped.length}
                    </span>
                  </button>

                  <button
                    onClick={() => setActiveTab('history')}
                    className={`flex items-center gap-1.5 border-b-2 px-3 pb-3 text-xs font-bold transition ${
                      activeTab === 'history'
                        ? 'border-indigo-600 text-indigo-600'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <span>Completed</span>
                    <span className="rounded-full bg-slate-100 px-1.5 py-0.2 text-[10px] text-slate-600">
                      {tokens.recentCompleted.length}
                    </span>
                  </button>
                </div>

                {/* Tab Content */}
                <div className="p-4 max-h-[540px] overflow-y-auto">
                  {/* TAB 1: WAITING TOKENS */}
                  {activeTab === 'waiting' && (
                    <>
                      {tokens.waiting.length === 0 ? (
                        <div className="py-12 text-center text-xs text-slate-400">
                          No customers waiting in line.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {tokens.waiting.map((tok, idx) => (
                            <div
                              key={tok.id}
                              className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 transition hover:border-indigo-200 hover:bg-white"
                            >
                              <div className="flex items-center gap-3">
                                <span className="grid h-7 w-7 place-items-center rounded-lg bg-indigo-50 text-xs font-black text-indigo-700">
                                  {idx + 1}
                                </span>
                                <div>
                                  <div className="font-mono text-sm font-extrabold text-slate-900">
                                    {tok.tokenNumber}
                                  </div>
                                  <div className="text-xs font-medium text-slate-700">
                                    {tok.customerName}
                                  </div>
                                  {tok.customerPhone && (
                                    <div className="text-[10px] text-slate-400">
                                      {tok.customerPhone}
                                    </div>
                                  )}
                                  <div className="mt-0.5 inline-block text-[10px] font-bold text-indigo-700 bg-indigo-50/80 px-1.5 py-0.5 rounded">
                                    Est. wait:{' '}
                                    {calculateEstimatedWaitTime({
                                      avgServiceTime: queueDetails?.avgServiceTime,
                                      peopleAhead: idx,
                                      currentlyServingCalledAt: currentServing?.calledAt,
                                      now: Date.now(),
                                    }).displayTime}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={() => handleRecall(tok.id)}
                                  disabled={actionLoading || !perms.canRecall}
                                  className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 transition disabled:opacity-40"
                                  title="Call directly"
                                >
                                  Call
                                </button>
                                <button
                                  onClick={() => handleSkip(tok.id)}
                                  disabled={actionLoading || !perms.canSkip}
                                  className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 transition disabled:opacity-40"
                                  title="Skip"
                                >
                                  ↷
                                </button>
                                <button
                                  onClick={() => handleCancel(tok.id)}
                                  disabled={actionLoading || !perms.canSkip}
                                  className="rounded-lg border border-slate-200 bg-white p-1 text-slate-400 hover:text-red-600 transition disabled:opacity-40"
                                  title="Cancel token"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  {/* TAB 2: SKIPPED TOKENS */}
                  {activeTab === 'skipped' && (
                    <>
                      {tokens.skipped.length === 0 ? (
                        <div className="py-12 text-center text-xs text-slate-400">
                          No skipped customers.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {tokens.skipped.map((tok) => (
                            <div
                              key={tok.id}
                              className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/50 p-3"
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
                                  size="md"
                                  onClick={() => handleRecall(tok.id)}
                                  disabled={actionLoading || !perms.canRecall}
                                  className="text-xs !py-1 !px-2.5 !bg-amber-600 hover:!bg-amber-700"
                                >
                                  Recall
                                </Button>
                                <button
                                  onClick={() => handleCancel(tok.id)}
                                  disabled={actionLoading || !perms.canSkip}
                                  className="text-xs text-slate-400 hover:text-red-600 disabled:opacity-40"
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

                  {/* TAB 3: HISTORY / RECENT COMPLETED */}
                  {activeTab === 'history' && (
                    <>
                      {tokens.recentCompleted.length === 0 ? (
                        <div className="py-12 text-center text-xs text-slate-400">
                          No completed customers today.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {tokens.recentCompleted.map((tok) => (
                            <div
                              key={tok.id}
                              className="flex items-center justify-between rounded-xl border border-slate-100 bg-white p-2.5 text-xs"
                            >
                              <div>
                                <span className="font-mono font-bold text-slate-900">
                                  {tok.tokenNumber}
                                </span>{' '}
                                <span className="text-slate-600">· {tok.customerName}</span>
                              </div>
                              <span className="text-[11px] font-semibold text-emerald-600">
                                Completed{' '}
                                {tok.completedAt
                                  ? new Date(tok.completedAt).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })
                                  : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* WALK-IN CUSTOMER MODAL */}
      {isWalkInOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-sm rounded-2xl border border-slate-100 bg-white p-6 shadow-2xl">
            <h3 className="text-base font-extrabold text-slate-900">Add Walk-In Customer</h3>
            <p className="mt-1 text-xs text-slate-500">
              Generate a sequential token on behalf of an in-person customer.
            </p>

            <form onSubmit={handleCreateWalkIn} className="mt-4 space-y-3">
              <FormField
                id="walkInName"
                label="Customer Name"
                placeholder="e.g. Maria Sanchez"
                value={walkInName}
                onChange={(e) => setWalkInName(e.target.value)}
                required
              />

              <div>
                <label htmlFor="walkInNotes" className="mb-1 block text-xs font-semibold text-slate-700">
                  Notes / Counter (Optional)
                </label>
                <input
                  id="walkInNotes"
                  type="text"
                  placeholder="e.g. Walk-in, Senior citizen"
                  value={walkInNotes}
                  onChange={(e) => setWalkInNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="mt-6 flex justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  size="md"
                  type="button"
                  onClick={() => setIsWalkInOpen(false)}
                  disabled={walkInLoading}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  type="submit"
                  disabled={walkInLoading}
                  className="text-xs"
                >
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
