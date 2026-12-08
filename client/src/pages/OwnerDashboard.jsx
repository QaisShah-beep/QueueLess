import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api.js';
import { getSocket } from '../socket.js';
import Button from '../components/Button.jsx';
import FormField from '../components/FormField.jsx';
import QRCodeModal from '../components/QRCodeModal.jsx';
import QueueModal from '../components/QueueModal.jsx';
import UpgradeModal from '../components/UpgradeModal.jsx';
import ReportsAnalytics from '../components/ReportsAnalytics.jsx';
import StaffManagement from '../components/StaffManagement.jsx';
import BranchManagement from '../components/BranchManagement.jsx';
import { calculateEstimatedWaitTime } from '../utils/waitTime.js';
import { PLANS } from '../config/plans.js';

export default function OwnerDashboard() {
  const { user, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState('overview'); // 'overview', 'profile', 'staff', 'branches', 'analytics', 'subscription'
  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState('all');
  const [stats, setStats] = useState({
    totalCustomers: 0,
    waitingCustomers: 0,
    servingCustomers: 0,
    completedToday: 0,
    skippedToday: 0,
  });
  const [subscription, setSubscription] = useState({
    planId: 'free',
    plan: 'free',
    planName: 'Free',
    planPrice: 'Rs. 0',
    currency: 'PKR',
    activeQueues: 0,
    maxActiveQueues: 5,
    currentQueues: 0,
    maxQueues: 5,
    queueLimitReached: false,
    tokensUsedToday: 0,
    maxTokensPerDay: 50,
    tokensRemainingToday: 50,
    tokenLimitReached: false,
    canAccessReports: false,
    canExportReports: false,
    advancedAnalytics: false,
    features: [],
  });
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [upgradeLimitReason, setUpgradeLimitReason] = useState('');
  const [queues, setQueues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Queue Modal states
  const [isQueueModalOpen, setIsQueueModalOpen] = useState(false);
  const [editingQueue, setEditingQueue] = useState(null);

  // QR Modal states
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [selectedQrQueue, setSelectedQrQueue] = useState(null);

  // Selected Queue for detail drawer
  const [selectedQueueDetails, setSelectedQueueDetails] = useState(null);
  const [queueTokens, setQueueTokens] = useState({ waiting: [], serving: [], skipped: [], recentCompleted: [] });
  const [detailsLoading, setDetailsLoading] = useState(false);

  // Profile Form state
  const [profileForm, setProfileForm] = useState({
    name: '',
    phone: '',
    address: '',
    category: '',
    description: '',
    openingHours: '',
  });
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [, setTick] = useState(0);

  // Auto-decrement countdown ticker every minute/second
  useEffect(() => {
    const timer = setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch stats, queues, and branches
  const loadDashboardData = useCallback(
    async (quiet = false, branchOverride = null) => {
      if (!quiet) setLoading(true);
      const targetBranch = branchOverride ?? selectedBranchId;
      const querySuffix =
        targetBranch && targetBranch !== 'all' ? `?branchId=${encodeURIComponent(targetBranch)}` : '';
      try {
        const [statsRes, queuesRes, branchesRes] = await Promise.all([
          api(`/business/stats${querySuffix}`),
          api(`/queues${querySuffix}`),
          api('/branches'),
        ]);
        setStats(statsRes.stats || {});
        if (statsRes.subscription) {
          setSubscription(statsRes.subscription);
        }
        setQueues(queuesRes.queues || []);
        setBranches(branchesRes.branches || []);
        setError('');
      } catch (err) {
        if (!quiet) setError(err.message || 'Failed to load dashboard data.');
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [selectedBranchId]
  );

  // Fetch business profile
  const loadProfile = useCallback(async () => {
    try {
      const res = await api('/business/profile');
      if (res.business) {
        setProfileForm({
          name: res.business.name || '',
          phone: res.business.phone || '',
          address: res.business.address || '',
          category: res.business.category || '',
          description: res.business.description || '',
          openingHours: res.business.openingHours || '',
        });
      }
    } catch (err) {
      console.error('Error loading profile:', err);
    }
  }, []);

  // Load queue detailed tokens
  const loadQueueDetails = async (queueId) => {
    setDetailsLoading(true);
    try {
      const res = await api(`/queues/${queueId}`);
      setSelectedQueueDetails(res.queue);
      setQueueTokens(res.tokens || { waiting: [], serving: [], skipped: [], recentCompleted: [] });
    } catch (err) {
      console.error('Error loading queue details:', err);
    } finally {
      setDetailsLoading(false);
    }
  };

  // Initial load & when branch filter changes
  useEffect(() => {
    loadDashboardData();
    loadProfile();
  }, [loadDashboardData, loadProfile]);

  // Real-time Socket.IO synchronization
  useEffect(() => {
    if (!user?.business?.id) return;
    const socket = getSocket();
    const businessId = user.business.id;

    socket.emit('join:business', businessId);
    if (selectedBranchId && selectedBranchId !== 'all') {
      socket.emit('join:branch', selectedBranchId);
    }

    const handleUpdate = () => {
      loadDashboardData(true);
      if (selectedQueueDetails?.id) {
        loadQueueDetails(selectedQueueDetails.id);
      }
    };

    const handleStatusChanged = () => {
      refreshUser();
    };

    socket.on('business:updated', handleUpdate);
    socket.on('queue:updated', handleUpdate);
    socket.on('branch:updated', handleUpdate);
    socket.on('staff:updated', handleUpdate);
    socket.on('business:status_changed', handleStatusChanged);

    return () => {
      if (selectedBranchId && selectedBranchId !== 'all') {
        socket.emit('leave:branch', selectedBranchId);
      }
      socket.off('business:updated', handleUpdate);
      socket.off('queue:updated', handleUpdate);
      socket.off('branch:updated', handleUpdate);
      socket.off('staff:updated', handleUpdate);
      socket.off('business:status_changed', handleStatusChanged);
    };
  }, [user, selectedBranchId, selectedQueueDetails, loadDashboardData, refreshUser]);

  function handleNewQueueClick() {
    if (subscription.queueLimitReached) {
      setUpgradeLimitReason(
        `You have reached your limit of ${subscription.maxActiveQueues} active queues on the ${subscription.planName} plan. Upgrade to Pro (10 active queues) or Premium (20 active queues) to create more active queues.`
      );
      setIsUpgradeModalOpen(true);
      return;
    }
    setEditingQueue(null);
    setIsQueueModalOpen(true);
  }

  // Save or Create Queue
  async function handleSaveQueue(queueData) {
    try {
      if (editingQueue?.id) {
        await api(`/queues/${editingQueue.id}`, { method: 'PUT', body: queueData });
      } else {
        await api('/queues', { method: 'POST', body: queueData });
      }
      await loadDashboardData(true);
    } catch (err) {
      if (err.status === 403 && (err.code === 'LIMIT_EXCEEDED' || err.message?.includes('limit'))) {
        setUpgradeLimitReason(err.message);
        setIsUpgradeModalOpen(true);
      }
      throw err;
    }
  }

  // Delete Queue
  async function handleDeleteQueue(queueId, queueName) {
    if (!window.confirm(`Are you sure you want to delete "${queueName}"? All associated tokens will be permanently removed.`)) {
      return;
    }
    try {
      await api(`/queues/${queueId}`, { method: 'DELETE' });
      if (selectedQueueDetails?.id === queueId) {
        setSelectedQueueDetails(null);
      }
      await loadDashboardData(true);
    } catch (err) {
      alert(err.message || 'Failed to delete queue');
    }
  }

  // Save Business Profile
  async function handleProfileSubmit(e) {
    e.preventDefault();
    setProfileLoading(true);
    setProfileSaved(false);
    try {
      await api('/business/profile', { method: 'PUT', body: profileForm });
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 3000);
    } catch (err) {
      alert(err.message || 'Failed to update profile');
    } finally {
      setProfileLoading(false);
    }
  }

  // Copy Business Code
  async function handleCopyCode() {
    if (!user?.business?.joinCode) return;
    try {
      await navigator.clipboard.writeText(user.business.joinCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  }

  return (
    <div className="min-h-screen bg-slate-50/70 pb-16">
      {/* Top Navbar */}
      <div className="border-b border-slate-200/80 bg-white sticky top-16 z-40">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 font-black text-indigo-700">
              {user?.business?.name?.charAt(0) || 'B'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold text-slate-900 leading-tight">
                  {user?.business?.name}
                </h1>
                <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-700 uppercase">
                  {subscription.planName} Plan
                </span>
              </div>
              <p className="text-xs text-slate-500">Business Owner Portal</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setUpgradeLimitReason('');
                setIsUpgradeModalOpen(true);
              }}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-bold text-indigo-700 shadow-sm transition hover:bg-indigo-600 hover:text-white"
            >
              <span>{subscription.planName} Plan</span>
              <span className="text-[10px] underline">Upgrade</span>
            </button>

            <Link
              to="/staff"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-indigo-300 hover:text-indigo-600"
            >
              <svg className="h-4 w-4 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122" />
              </svg>
              <span>Open Staff Console</span>
            </Link>

            <Button
              variant="primary"
              size="md"
              onClick={handleNewQueueClick}
              className="text-xs !py-2 !px-3.5"
            >
              <svg className="h-4 w-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
              </svg>
              New Queue
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sidebar Navigation */}
          <aside className="lg:col-span-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-card">
              <nav className="space-y-1">
                <button
                  onClick={() => {
                    setActiveTab('overview');
                    setSelectedQueueDetails(null);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                    activeTab === 'overview' && !selectedQueueDetails
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                  </svg>
                  <span>Overview & Queues</span>
                </button>

                <button
                  onClick={() => {
                    setActiveTab('profile');
                    setSelectedQueueDetails(null);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                    activeTab === 'profile'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                  <span>Business Profile</span>
                </button>

                <button
                  onClick={() => {
                    setActiveTab('staff');
                    setSelectedQueueDetails(null);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                    activeTab === 'staff'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                  </svg>
                  <span>Staff Management</span>
                </button>

                <button
                  onClick={() => {
                    setActiveTab('branches');
                    setSelectedQueueDetails(null);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                    activeTab === 'branches'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  <div className="flex items-center justify-between w-full">
                    <span>Branches</span>
                    {!subscription.multiBranch && (
                      <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded font-bold">
                        PREMIUM
                      </span>
                    )}
                  </div>
                </button>

                <button
                  onClick={() => {
                    setActiveTab('analytics');
                    setSelectedQueueDetails(null);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                    activeTab === 'analytics'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                  <div className="flex items-center justify-between w-full">
                    <span>Reports & Analytics</span>
                    {subscription.plan === 'free' && (
                      <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded font-bold">PRO</span>
                    )}
                  </div>
                </button>

                <button
                  onClick={() => {
                    setActiveTab('subscription');
                    setSelectedQueueDetails(null);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                    activeTab === 'subscription'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                  </svg>
                  <span>Plan & Usage</span>
                </button>
              </nav>

              {/* Business Join Code Snippet */}
              {user?.business?.joinCode && (
                <div className="mt-6 rounded-xl border border-indigo-100 bg-indigo-50/70 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-800">
                      Staff Business Code
                    </span>
                    <button
                      onClick={handleCopyCode}
                      className="text-xs font-bold text-indigo-600 hover:underline"
                    >
                      {copiedCode ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <div className="mt-1 font-mono text-base font-extrabold tracking-widest text-indigo-950">
                    {user.business.joinCode}
                  </div>
                  <p className="mt-1 text-[11px] text-indigo-700">
                    Share with your staff so they can register and serve your counters.
                  </p>
                </div>
              )}
            </div>
          </aside>

          {/* Main Content Area */}
          <main className="lg:col-span-9 space-y-6">
            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                {error}
              </div>
            )}

            {/* TAB: OVERVIEW & QUEUES */}
            {activeTab === 'overview' && !selectedQueueDetails && (
              <>
                {/* Current Plan & Daily Usage Card */}
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                    <div className="flex items-center gap-3">
                      <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 font-black text-indigo-700">
                        ⚡
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-extrabold text-slate-900 text-base">
                            {subscription.planName} Plan ({subscription.planPrice}/month)
                          </h3>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                              subscription.status && subscription.status !== 'active'
                                ? 'bg-amber-50 border-amber-200 text-amber-800'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            }`}
                          >
                            {subscription.status || 'Active'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          {subscription.maxActiveQueues} active queues · {subscription.maxTokensPerDay} tokens / day (Resets at 12:00 AM PKT)
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {subscription.multiBranch && branches.length > 0 && (
                        <select
                          aria-label="Filter dashboard by branch"
                          value={selectedBranchId}
                          onChange={(e) => setSelectedBranchId(e.target.value)}
                          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="all">All Branches ({branches.length})</option>
                          {branches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name} {b.code ? `(${b.code})` : ''}
                            </option>
                          ))}
                        </select>
                      )}

                      <Button
                        variant="secondary"
                        size="md"
                        onClick={() => {
                          setUpgradeLimitReason('');
                          setIsUpgradeModalOpen(true);
                        }}
                        className="text-xs !py-1.5 !px-3 shrink-0"
                      >
                        Upgrade / Change Plan →
                      </Button>
                    </div>
                  </div>

                  {/* Usage Bars */}
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-xl bg-slate-50/80 p-3.5 border border-slate-200/70">
                      <div className="flex justify-between items-center text-xs mb-1.5">
                        <span className="font-semibold text-slate-600">Active Queues</span>
                        <span className="font-bold text-slate-900">
                          {subscription.activeQueues} / {subscription.maxActiveQueues} Active
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            subscription.queueLimitReached ? 'bg-amber-500' : 'bg-indigo-600'
                          }`}
                          style={{
                            width: `${Math.min(100, Math.round((subscription.activeQueues / subscription.maxActiveQueues) * 100))}%`,
                          }}
                        />
                      </div>
                      <div className="mt-1.5 flex justify-between items-center text-[11px]">
                        <span className="text-slate-500">{subscription.currentQueues} total created</span>
                        {subscription.queueLimitReached ? (
                          <span className="text-amber-700 font-bold">Limit reached</span>
                        ) : (
                          <span className="text-emerald-700 font-semibold">{subscription.maxActiveQueues - subscription.activeQueues} available</span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50/80 p-3.5 border border-slate-200/70">
                      <div className="flex justify-between items-center text-xs mb-1.5">
                        <span className="font-semibold text-slate-600">Tokens Used Today</span>
                        <span className="font-bold text-slate-900">
                          {subscription.tokensUsedToday} / {subscription.maxTokensPerDay} Tokens
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            subscription.tokenLimitReached ? 'bg-rose-500' : 'bg-indigo-600'
                          }`}
                          style={{
                            width: `${Math.min(100, Math.round((subscription.tokensUsedToday / subscription.maxTokensPerDay) * 100))}%`,
                          }}
                        />
                      </div>
                      <div className="mt-1.5 flex justify-between items-center text-[11px]">
                        <span className="text-slate-500">Resets at 12:00 AM PKT</span>
                        {subscription.tokenLimitReached ? (
                          <span className="text-rose-600 font-bold">Daily limit reached</span>
                        ) : (
                          <span className="text-emerald-700 font-bold">{subscription.tokensRemainingToday} remaining today</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Statistics Row */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Total Customers
                      </span>
                      <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                        </svg>
                      </div>
                    </div>
                    <div className="mt-3 text-3xl font-black text-slate-900">
                      {stats.totalCustomers}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">All registered queue tokens</p>
                  </div>

                  <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50/50 to-white p-5 shadow-card">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
                        Waiting Customers
                      </span>
                      <div className="grid h-8 w-8 place-items-center rounded-lg bg-amber-100 text-amber-700">
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </div>
                    </div>
                    <div className="mt-3 text-3xl font-black text-amber-900">
                      {stats.waitingCustomers}
                    </div>
                    <p className="mt-1 text-xs text-amber-700">Currently in line across queues</p>
                  </div>

                  <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/50 to-white p-5 shadow-card">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                        Completed Today
                      </span>
                      <div className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-100 text-emerald-700">
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                    </div>
                    <div className="mt-3 text-3xl font-black text-emerald-900">
                      {stats.completedToday}
                    </div>
                    <p className="mt-1 text-xs text-emerald-700">Successfully served today</p>
                  </div>
                </div>

                {/* Queues Section */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">Active Business Queues</h2>
                      <p className="text-xs text-slate-500">
                        Manage your counters, token prefixes, and customer QR check-ins.
                      </p>
                    </div>

                    <Button
                      variant="primary"
                      size="md"
                      onClick={handleNewQueueClick}
                      className="text-xs shrink-0"
                    >
                      <svg className="h-4 w-4 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                      </svg>
                      Create Queue
                    </Button>
                  </div>

                  {loading ? (
                    <div className="py-12 text-center text-sm text-slate-400">Loading queues…</div>
                  ) : queues.length === 0 ? (
                    <div className="py-14 text-center">
                      <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-indigo-50 text-indigo-600 mb-3">
                        <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                        </svg>
                      </div>
                      <h3 className="text-base font-bold text-slate-900">No queues yet</h3>
                      <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                        Create your first queue to generate a QR code for your counter and let customers join digitally.
                      </p>
                      <Button
                        variant="primary"
                        onClick={handleNewQueueClick}
                        className="mt-4 text-xs"
                      >
                        Create Your First Queue
                      </Button>
                    </div>
                  ) : (
                    <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                      {queues.map((q) => (
                        <div
                          key={q.id}
                          className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm transition hover:border-indigo-200 hover:shadow-md"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h3 className="font-extrabold text-slate-900 text-base">{q.name}</h3>
                                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                                    {q.prefix}
                                  </span>
                                  {q.branchName && (subscription.multiBranch || branches.length > 1) && (
                                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                      {q.branchName}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-xs text-slate-500 line-clamp-1">
                                  {q.description || `~${q.avgServiceTime} mins per person`}
                                </p>
                              </div>

                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                                  q.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : q.status === 'paused'
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                                }`}
                              >
                                {q.status}
                              </span>
                            </div>

                            {/* Live metrics pill row */}
                            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                              <div>
                                <div className="text-xs text-slate-500 font-medium">Waiting</div>
                                <div className="text-base font-black text-amber-600">
                                  {q.waitingCount}
                                </div>
                              </div>
                              <div>
                                <div className="text-xs text-slate-500 font-medium">Serving</div>
                                <div className="text-base font-black text-indigo-600">
                                  {q.currentServingToken || '—'}
                                </div>
                              </div>
                              <div>
                                <div className="text-xs text-slate-500 font-medium">Done Today</div>
                                <div className="text-base font-black text-emerald-600">
                                  {q.completedToday}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Action Buttons */}
                          <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => {
                                  setSelectedQrQueue(q);
                                  setIsQrModalOpen(true);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-600 hover:bg-indigo-50 transition"
                                title="View & Download QR Code"
                              >
                                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                                </svg>
                                QR Code
                              </button>

                              <button
                                onClick={() => loadQueueDetails(q.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                                title="View Queue Details"
                              >
                                <svg className="h-4 w-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
                                </svg>
                                Details
                              </button>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => {
                                  setEditingQueue(q);
                                  setIsQueueModalOpen(true);
                                }}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                                title="Edit Queue"
                              >
                                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                </svg>
                              </button>

                              <button
                                onClick={() => handleDeleteQueue(q.id, q.name)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition"
                                title="Delete Queue"
                              >
                                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* QUEUE DETAILS DRILL-DOWN VIEW */}
            {selectedQueueDetails && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card space-y-6">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setSelectedQueueDetails(null)}
                      className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100"
                      title="Back to all queues"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                      </svg>
                    </button>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-xl font-extrabold text-slate-900">
                          {selectedQueueDetails.name}
                        </h2>
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                          {selectedQueueDetails.prefix}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        Average service duration: {selectedQueueDetails.avgServiceTime} mins per customer
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setSelectedQrQueue(selectedQueueDetails);
                        setIsQrModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-600 hover:bg-indigo-50 shadow-sm"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                      </svg>
                      Queue QR Code
                    </button>

                    <Link
                      to={`/queue/${selectedQueueDetails.id}`}
                      target="_blank"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-sm"
                    >
                      <svg className="h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                      </svg>
                      Customer View
                    </Link>
                  </div>
                </div>

                {detailsLoading ? (
                  <div className="py-12 text-center text-sm text-slate-400">Loading queue activity…</div>
                ) : (
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    {/* Currently Serving & Waiting */}
                    <div>
                      <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-700 mb-3">
                        Waiting in Line ({queueTokens.waiting.length})
                      </h3>
                      {queueTokens.waiting.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                          No customers waiting right now.
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                          {queueTokens.waiting.map((tok, idx) => (
                            <div
                              key={tok.id}
                              className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                            >
                              <div className="flex items-center gap-3">
                                <span className="grid h-6 w-6 place-items-center rounded-full bg-slate-200 text-xs font-bold text-slate-700">
                                  {idx + 1}
                                </span>
                                <div>
                                  <div className="text-sm font-extrabold text-slate-900">
                                    {tok.tokenNumber}
                                  </div>
                                  <div className="text-xs text-slate-600">{tok.customerName}</div>
                                </div>
                              </div>
                              <div className="text-right">
                                <span className="inline-block rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                                  {
                                    calculateEstimatedWaitTime({
                                      avgServiceTime: selectedQueueDetails.avgServiceTime,
                                      peopleAhead: idx,
                                      currentlyServingCalledAt: queueTokens.serving[0]?.calledAt,
                                      now: Date.now(),
                                    }).displayTime
                                  }
                                </span>
                                <div className="mt-0.5 text-[10px] text-slate-400">
                                  Joined {new Date(tok.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Currently Serving & Recent Completed */}
                    <div className="space-y-6">
                      <div>
                        <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-700 mb-3">
                          Currently Serving ({queueTokens.serving.length})
                        </h3>
                        {queueTokens.serving.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                            Counter is currently idle.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {queueTokens.serving.map((tok) => (
                              <div
                                key={tok.id}
                                className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5"
                              >
                                <div>
                                  <div className="text-base font-black text-indigo-900">
                                    {tok.tokenNumber}
                                  </div>
                                  <div className="text-xs font-medium text-indigo-800">
                                    {tok.customerName} · {tok.counterName || 'Counter 1'}
                                  </div>
                                </div>
                                <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                                  Serving Now
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-700 mb-3">
                          Recently Completed ({queueTokens.recentCompleted.length})
                        </h3>
                        {queueTokens.recentCompleted.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                            No completed tokens today yet.
                          </div>
                        ) : (
                          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                            {queueTokens.recentCompleted.slice(0, 5).map((tok) => (
                              <div
                                key={tok.id}
                                className="flex items-center justify-between rounded-xl border border-slate-100 bg-white p-2.5 text-xs"
                              >
                                <span className="font-bold text-slate-800">{tok.tokenNumber}</span>
                                <span className="text-slate-500">{tok.customerName}</span>
                                <span className="text-emerald-600 font-semibold">Done</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB: BUSINESS PROFILE */}
            {activeTab === 'profile' && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card">
                <div className="border-b border-slate-100 pb-4">
                  <h2 className="text-lg font-bold text-slate-900">Business Profile</h2>
                  <p className="text-xs text-slate-500">
                    Update your business details visible to customers on digital token pages and QR signs.
                  </p>
                </div>

                {profileSaved && (
                  <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                    Business profile updated successfully!
                  </div>
                )}

                <form onSubmit={handleProfileSubmit} className="mt-6 space-y-4 max-w-xl">
                  <FormField
                    id="name"
                    name="name"
                    label="Business Name"
                    value={profileForm.name}
                    onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                    required
                  />

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormField
                      id="category"
                      name="category"
                      label="Category / Industry"
                      placeholder="e.g. Healthcare, Salon, Bank"
                      value={profileForm.category}
                      onChange={(e) => setProfileForm({ ...profileForm, category: e.target.value })}
                    />

                    <FormField
                      id="phone"
                      name="phone"
                      label="Contact Phone"
                      placeholder="+1 (555) 000-0000"
                      value={profileForm.phone}
                      onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    />
                  </div>

                  <FormField
                    id="address"
                    name="address"
                    label="Business Location / Address"
                    placeholder="123 Main St, Suite 400"
                    value={profileForm.address}
                    onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                  />

                  <FormField
                    id="openingHours"
                    name="openingHours"
                    label="Opening Hours"
                    placeholder="Mon-Fri 9:00 AM - 5:00 PM"
                    value={profileForm.openingHours}
                    onChange={(e) => setProfileForm({ ...profileForm, openingHours: e.target.value })}
                  />

                  <div>
                    <label htmlFor="description" className="mb-1.5 block text-sm font-semibold text-slate-800">
                      About / Customer Notes
                    </label>
                    <textarea
                      id="description"
                      name="description"
                      rows="3"
                      value={profileForm.description}
                      onChange={(e) => setProfileForm({ ...profileForm, description: e.target.value })}
                      placeholder="Helpful details shown to customers while they wait..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm transition focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
                    />
                  </div>

                  <div className="pt-2">
                    <Button variant="primary" type="submit" disabled={profileLoading} className="text-xs">
                      {profileLoading ? 'Saving Changes…' : 'Save Profile'}
                    </Button>
                  </div>
                </form>
              </div>
            )}

            {/* TAB: STAFF MANAGEMENT */}
            {activeTab === 'staff' && (
              <StaffManagement
                joinCode={user?.business?.joinCode}
                copiedCode={copiedCode}
                onCopyCode={handleCopyCode}
                queues={queues}
                branches={branches}
                subscription={subscription}
                onOpenUpgrade={(reason) => {
                  setUpgradeLimitReason(reason);
                  setIsUpgradeModalOpen(true);
                }}
              />
            )}

            {/* TAB: BRANCH MANAGEMENT */}
            {activeTab === 'branches' && (
              <BranchManagement
                branches={branches}
                subscription={subscription}
                onBranchesChanged={() => loadDashboardData(true)}
                onSelectBranchFilter={(branchId) => {
                  setSelectedBranchId(branchId);
                  setActiveTab('overview');
                  setSelectedQueueDetails(null);
                }}
                onOpenUpgrade={(reason) => {
                  setUpgradeLimitReason(reason);
                  setIsUpgradeModalOpen(true);
                }}
              />
            )}

            {/* TAB: REPORTS & ANALYTICS */}
            {activeTab === 'analytics' && (
              <ReportsAnalytics
                businessName={user?.business?.name}
                subscription={subscription}
                queues={queues}
                onOpenUpgrade={(reason) => {
                  setUpgradeLimitReason(reason);
                  setIsUpgradeModalOpen(true);
                }}
              />
            )}

            {/* TAB: SUBSCRIPTION & PLAN */}
            {activeTab === 'subscription' && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card space-y-6">
                <div className="border-b border-slate-100 pb-4">
                  <h2 className="text-lg font-bold text-slate-900">Subscription & Plan Limits</h2>
                  <p className="text-xs text-slate-500">
                    Review your active plan, queue limits, daily token usage, or upgrade anytime.
                  </p>
                </div>

                {/* Plan cards grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {Object.values(PLANS).map((p) => {
                    const isCurrent = subscription.plan === p.id;
                    return (
                      <div
                        key={p.id}
                        className={`flex flex-col justify-between rounded-2xl border p-6 transition ${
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
                                Current Plan
                              </span>
                            ) : p.featured ? (
                              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                                Popular
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 text-xs text-slate-500">{p.description}</p>

                          <div className="mt-5 flex items-baseline gap-1">
                            <span className="text-3xl font-black text-slate-900">{p.price}</span>
                            <span className="text-xs text-slate-500">{p.period}</span>
                          </div>

                          <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs border border-slate-100 space-y-1.5">
                            <div className="flex justify-between font-semibold text-slate-700">
                              <span>Active Queues:</span>
                              <span className="font-bold text-slate-900">{p.maxActiveQueues} active</span>
                            </div>
                            <div className="flex justify-between font-semibold text-slate-700">
                              <span>Daily Tokens:</span>
                              <span className="font-bold text-slate-900">{p.maxTokensPerDay} / day</span>
                            </div>
                          </div>

                          <ul className="mt-5 space-y-2.5 text-xs text-slate-600">
                            {p.features.map((f) => (
                              <li key={f} className="flex items-center gap-2">
                                <svg className="h-4 w-4 text-indigo-600 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                </svg>
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="mt-8 pt-2">
                          <Button
                            variant={isCurrent ? 'secondary' : p.featured ? 'primary' : 'secondary'}
                            size="md"
                            disabled={isCurrent}
                            onClick={() => {
                              setUpgradeLimitReason('');
                              setIsUpgradeModalOpen(true);
                            }}
                            className="w-full text-xs !py-2.5"
                          >
                            {isCurrent ? 'Current Plan' : `Switch to ${p.name}`}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Upgrade / Change Plan Modal */}
      <UpgradeModal
        isOpen={isUpgradeModalOpen}
        currentPlanId={subscription.plan}
        limitReason={upgradeLimitReason}
        onClose={() => {
          setIsUpgradeModalOpen(false);
          setUpgradeLimitReason('');
        }}
        onPlanUpdated={() => loadDashboardData(true)}
      />

      {/* Queue Create/Edit Modal */}
      <QueueModal
        isOpen={isQueueModalOpen}
        initialData={editingQueue}
        branches={branches}
        multiBranch={Boolean(subscription.multiBranch)}
        defaultBranchId={
          selectedBranchId && selectedBranchId !== 'all'
            ? selectedBranchId
            : branches.find((b) => b.isDefault)?.id || branches[0]?.id || ''
        }
        onClose={() => {
          setIsQueueModalOpen(false);
          setEditingQueue(null);
        }}
        onSave={handleSaveQueue}
      />

      {/* QR Code Display & Download Modal */}
      <QRCodeModal
        isOpen={isQrModalOpen}
        queue={selectedQrQueue}
        businessName={user?.business?.name}
        onClose={() => {
          setIsQrModalOpen(false);
          setSelectedQrQueue(null);
        }}
      />
    </div>
  );
}
