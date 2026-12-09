import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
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
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Tooltip from '../components/Tooltip.jsx';
import { openCommandPalette } from '../components/CommandPalette.jsx';
import { StatCardsSkeleton, CardGridSkeleton, TableRowsSkeleton } from '../components/Skeleton.jsx';
import { calculateEstimatedWaitTime } from '../utils/waitTime.js';
import { PLANS } from '../config/plans.js';
import {
  IconLayoutDashboard,
  IconBuilding,
  IconUsers,
  IconMapPin,
  IconBarChart,
  IconCreditCard,
  IconQrCode,
  IconPlus,
  IconSearch,
  IconCheck,
  IconCopy,
  IconEdit,
  IconTrash,
  IconArrowLeft,
  IconExternalLink,
  IconClock,
  IconZap,
  IconMegaphone,
  IconMenu,
  IconX,
  IconChevronDown,
  IconAlertTriangle,
  IconCheckCircle,
} from '../components/Icons.jsx';

// Fallback local check in case IconClipboard is absent
const ListIcon = (p) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.85"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={p.className || 'h-4 w-4'}
  >
    <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    <path d="M12 11h4" />
    <path d="M12 16h4" />
    <path d="M8 11h.01" />
    <path d="M8 16h.01" />
  </svg>
);

export default function OwnerDashboard() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState('overview'); // 'overview', 'profile', 'staff', 'branches', 'analytics', 'subscription'
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);

  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState('all');
  const [queueFilterStatus, setQueueFilterStatus] = useState('all');
  const [queueSearch, setQueueSearch] = useState('');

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

  // Confirm Delete Dialog
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // QR Modal states
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [selectedQrQueue, setSelectedQrQueue] = useState(null);

  // Selected Queue for detail drill-down
  const [selectedQueueDetails, setSelectedQueueDetails] = useState(null);
  const [queueTokens, setQueueTokens] = useState({
    waiting: [],
    serving: [],
    skipped: [],
    recentCompleted: [],
  });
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

  useEffect(() => {
    const timer = setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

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

  const loadQueueDetails = async (queueId) => {
    setDetailsLoading(true);
    try {
      const res = await api(`/queues/${queueId}`);
      setSelectedQueueDetails(res.queue);
      setQueueTokens(res.tokens || { waiting: [], serving: [], skipped: [], recentCompleted: [] });
    } catch (err) {
      toast.error('Failed to load queue details', err.message);
    } finally {
      setDetailsLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
    loadProfile();
  }, [loadDashboardData, loadProfile]);

  useEffect(() => {
    if (!user?.business?.id) return undefined;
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

  const handleNewQueueClick = useCallback(() => {
    if (subscription.queueLimitReached) {
      setUpgradeLimitReason(
        `You have reached your limit of ${subscription.maxActiveQueues} active queues on the ${subscription.planName} plan. Upgrade to Pro (10 active queues) or Premium (20 active queues) to create more active queues.`
      );
      setIsUpgradeModalOpen(true);
      return;
    }
    setEditingQueue(null);
    setIsQueueModalOpen(true);
  }, [subscription.queueLimitReached, subscription.maxActiveQueues, subscription.planName]);

  // Listen to Command Palette actions (Ctrl+K)
  useEffect(() => {
    const handleCommand = (e) => {
      const { tab, action } = e.detail || {};
      if (tab) {
        setActiveTab(tab);
        setSelectedQueueDetails(null);
        setMobileNavOpen(false);
      }
      if (action === 'new-queue') {
        handleNewQueueClick();
      } else if (action === 'upgrade-modal') {
        setUpgradeLimitReason('');
        setIsUpgradeModalOpen(true);
      }
    };
    window.addEventListener('queueless:owner-command', handleCommand);
    return () => window.removeEventListener('queueless:owner-command', handleCommand);
  }, [handleNewQueueClick]);

  async function handleSaveQueue(queueData) {
    try {
      if (editingQueue?.id) {
        await api(`/queues/${editingQueue.id}`, { method: 'PUT', body: queueData });
        toast.success('Queue updated', `"${queueData.name}" changes saved.`);
      } else {
        await api('/queues', { method: 'POST', body: queueData });
        toast.success('Queue created', `"${queueData.name}" is now live with a QR code.`);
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

  async function handleConfirmDeleteQueue() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/queues/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Queue deleted', `"${deleteTarget.name}" has been removed.`);
      if (selectedQueueDetails?.id === deleteTarget.id) {
        setSelectedQueueDetails(null);
      }
      setDeleteTarget(null);
      await loadDashboardData(true);
    } catch (err) {
      toast.error('Failed to delete queue', err.message);
    } finally {
      setDeleting(false);
    }
  }

  async function handleProfileSubmit(e) {
    e.preventDefault();
    setProfileLoading(true);
    setProfileSaved(false);
    try {
      await api('/business/profile', { method: 'PUT', body: profileForm });
      setProfileSaved(true);
      toast.success('Profile updated', 'Customer-facing business details have been saved.');
      setTimeout(() => setProfileSaved(false), 3000);
    } catch (err) {
      toast.error('Update failed', err.message || 'Failed to update profile.');
    } finally {
      setProfileLoading(false);
    }
  }

  async function handleCopyCode() {
    if (!user?.business?.joinCode) return;
    try {
      await navigator.clipboard.writeText(user.business.joinCode);
      setCopiedCode(true);
      toast.success('Staff code copied', 'Share this code with staff members to link them.');
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  }

  const filteredQueues = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return queues.filter((item) => {
      if (queueFilterStatus !== 'all' && item.status !== queueFilterStatus) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.prefix.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [queues, queueFilterStatus, queueSearch]);

  const navItems = [
    { id: 'overview', label: 'Overview & Queues', Icon: IconLayoutDashboard },
    { id: 'profile', label: 'Business Profile', Icon: IconBuilding },
    { id: 'staff', label: 'Staff Management', Icon: IconUsers },
    {
      id: 'branches',
      label: 'Branches',
      Icon: IconMapPin,
      badge: !subscription.multiBranch ? 'PREMIUM' : null,
    },
    {
      id: 'analytics',
      label: 'Reports & Analytics',
      Icon: IconBarChart,
      badge: subscription.plan === 'free' ? 'PRO' : null,
    },
    { id: 'subscription', label: 'Plan & Usage', Icon: IconCreditCard },
  ];

  const queueUsagePct = Math.min(
    100,
    Math.round((subscription.activeQueues / Math.max(1, subscription.maxActiveQueues)) * 100)
  );
  const tokenUsagePct = Math.min(
    100,
    Math.round((subscription.tokensUsedToday / Math.max(1, subscription.maxTokensPerDay)) * 100)
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-16">
      {/* Sticky Workspace Header */}
      <div className="sticky top-16 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 lg:hidden"
              aria-label="Toggle workspace navigation"
            >
              {mobileNavOpen ? <IconX className="h-4 w-4" /> : <IconMenu className="h-4 w-4" />}
            </button>

            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 font-bold text-white shadow-xs">
              {user?.business?.name?.charAt(0)?.toUpperCase() || 'B'}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-extrabold text-slate-900 sm:text-base">
                  {user?.business?.name}
                </h1>
                <span className="hidden sm:inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                  {subscription.planName} Plan
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                Owner Portal · {user?.fullName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Command Palette Trigger */}
            <button
              type="button"
              onClick={openCommandPalette}
              className="hidden md:inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:border-slate-300 hover:bg-white hover:text-slate-800"
            >
              <IconSearch className="h-3.5 w-3.5 text-slate-400" />
              <span>Commands</span>
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                Ctrl K
              </kbd>
            </button>

            {/* Quick Actions Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setQuickMenuOpen(!quickMenuOpen)}
                onBlur={() => setTimeout(() => setQuickMenuOpen(false), 180)}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50"
              >
                <IconZap className="h-3.5 w-3.5 text-indigo-600" />
                <span>Quick Actions</span>
                <IconChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {quickMenuOpen && (
                <div className="absolute right-0 mt-2 w-52 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-modal animate-modal z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setQuickMenuOpen(false);
                      handleNewQueueClick();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    <IconPlus className="h-3.5 w-3.5" />
                    <span>Create New Queue</span>
                  </button>
                  <Link
                    to="/staff"
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    <IconMegaphone className="h-3.5 w-3.5" />
                    <span>Open Staff Console</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickMenuOpen(false);
                      handleCopyCode();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    <IconCopy className="h-3.5 w-3.5" />
                    <span>Copy Staff Join Code</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickMenuOpen(false);
                      setUpgradeLimitReason('');
                      setIsUpgradeModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    <IconCreditCard className="h-3.5 w-3.5" />
                    <span>Upgrade / Switch Plan</span>
                  </button>
                </div>
              )}
            </div>

            <Link
              to="/staff"
              className="hidden lg:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-indigo-200 hover:text-indigo-600"
            >
              <IconMegaphone className="h-3.5 w-3.5 text-indigo-600" />
              <span>Staff Console</span>
            </Link>

            <Button variant="primary" size="sm" onClick={handleNewQueueClick}>
              <IconPlus className="h-3.5 w-3.5" />
              <span>New Queue</span>
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Collapsible Mobile Drawer + Desktop Sticky Sidebar */}
          <aside className={`lg:col-span-3 ${mobileNavOpen ? 'block animate-fade-up' : 'hidden lg:block'}`}>
            <div className="sticky top-36 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-card">
              <div className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Workspace Navigation
              </div>
              <nav className="space-y-1" aria-label="Owner dashboard navigation">
                {navItems.map(({ id, label, Icon, badge }) => {
                  const isActive =
                    id === 'overview' ? activeTab === 'overview' && !selectedQueueDetails : activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setActiveTab(id);
                        setSelectedQueueDetails(null);
                        setMobileNavOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                        isActive
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{label}</span>
                      </div>
                      {badge && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-amber-100/90 text-amber-800'
                          }`}
                        >
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Mobile quick link to Staff Console */}
              <div className="mt-3 border-t border-slate-100 pt-3 lg:hidden">
                <Link
                  to="/staff"
                  className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <IconMegaphone className="h-4 w-4 text-indigo-600" />
                  <span>Open Staff Console</span>
                </Link>
              </div>

              {/* Staff Business Join Code Card */}
              {user?.business?.joinCode && (
                <div className="mt-5 rounded-xl border border-indigo-200/70 bg-indigo-50/60 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-800">
                      Staff Join Code
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline"
                    >
                      {copiedCode ? <IconCheck className="h-3 w-3" /> : <IconCopy className="h-3 w-3" />}
                      <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <div className="mt-1.5 font-mono text-base font-extrabold tracking-widest text-indigo-950">
                    {user.business.joinCode}
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-indigo-700/80">
                    Staff enter this code on registration to link to your counters.
                  </p>
                </div>
              )}
            </div>
          </aside>

          {/* Main Content Area */}
          <main className="lg:col-span-9 space-y-6 animate-fade-up">
            {error && (
              <div className="flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-700">
                <IconAlertTriangle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* TAB: OVERVIEW & QUEUES */}
            {activeTab === 'overview' && !selectedQueueDetails && (
              <>
                {/* Welcome & Subscription Quota Strip */}
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card sm:p-6">
                  <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-center">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Live Workspace
                        </span>
                        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                          {subscription.planName} · {subscription.planPrice}/mo
                        </span>
                      </div>
                      <h2 className="mt-2 text-lg font-extrabold text-slate-900 sm:text-xl">
                        Welcome back, {user?.fullName?.split(' ')[0]}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {subscription.maxActiveQueues} active queue slots · {subscription.maxTokensPerDay} tokens/day (resets at 12:00 AM PKT)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {subscription.multiBranch && branches.length > 0 && (
                        <select
                          aria-label="Filter dashboard by branch"
                          value={selectedBranchId}
                          onChange={(e) => setSelectedBranchId(e.target.value)}
                          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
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
                        size="sm"
                        onClick={() => {
                          setUpgradeLimitReason('');
                          setIsUpgradeModalOpen(true);
                        }}
                      >
                        Upgrade / Plan
                      </Button>
                    </div>
                  </div>

                  {/* Quota Usage Progress Bars */}
                  <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-600">Active Queues</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {subscription.activeQueues} / {subscription.maxActiveQueues}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            subscription.queueLimitReached ? 'bg-amber-500' : 'bg-indigo-600'
                          }`}
                          style={{ width: `${queueUsagePct}%` }}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">{subscription.currentQueues} total created</span>
                        {subscription.queueLimitReached ? (
                          <span className="font-bold text-amber-700">Limit reached</span>
                        ) : (
                          <span className="font-semibold text-emerald-700">
                            {subscription.maxActiveQueues - subscription.activeQueues} slots left
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-600">Daily Tokens (PKT)</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {subscription.tokensUsedToday} / {subscription.maxTokensPerDay}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            subscription.tokenLimitReached ? 'bg-rose-500' : 'bg-blue-600'
                          }`}
                          style={{ width: `${tokenUsagePct}%` }}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Resets 12:00 AM PKT</span>
                        {subscription.tokenLimitReached ? (
                          <span className="font-bold text-rose-600">Daily limit reached</span>
                        ) : (
                          <span className="font-semibold text-emerald-700">
                            {subscription.tokensRemainingToday} remaining
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* KPI Statistics Row */}
                {loading ? (
                  <StatCardsSkeleton count={3} />
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card transition duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-lift">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Total Customers
                        </span>
                        <span className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                          <IconUsers className="h-4 w-4" />
                        </span>
                      </div>
                      <div className="mt-3 font-mono text-3xl font-extrabold text-slate-900 tabular-nums">
                        {stats.totalCustomers}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">All-time tokens issued</p>
                    </div>

                    <div className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card transition duration-200 hover:-translate-y-0.5 hover:border-amber-200 hover:shadow-lift">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Waiting in Line
                        </span>
                        <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-50 text-amber-600">
                          <IconClock className="h-4 w-4" />
                        </span>
                      </div>
                      <div className="mt-3 font-mono text-3xl font-extrabold text-amber-600 tabular-nums">
                        {stats.waitingCustomers}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">Active customers waiting now</p>
                    </div>

                    <div className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card transition duration-200 hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-lift">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Served Today
                        </span>
                        <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                          <IconCheckCircle className="h-4 w-4" />
                        </span>
                      </div>
                      <div className="mt-3 font-mono text-3xl font-extrabold text-emerald-600 tabular-nums">
                        {stats.completedToday}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">Completed visits today (PKT)</p>
                    </div>
                  </div>
                )}

                {/* Queues Grid Card */}
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card sm:p-6">
                  <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
                        Business Queues
                      </h2>
                      <p className="text-xs text-slate-500">
                        Manage counter queues, printable QR codes, and live customer status.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Search queues */}
                      <div className="relative">
                        <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={queueSearch}
                          onChange={(e) => setQueueSearch(e.target.value)}
                          placeholder="Filter queues…"
                          className="w-40 rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
                        />
                      </div>

                      {/* Status Filter Pills */}
                      <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                        {['all', 'active', 'paused', 'closed'].map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setQueueFilterStatus(st)}
                            className={`rounded-lg px-2.5 py-1 capitalize transition ${
                              queueFilterStatus === st
                                ? 'bg-white text-indigo-700 shadow-xs'
                                : 'text-slate-500 hover:text-slate-900'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {loading ? (
                    <div className="mt-6">
                      <CardGridSkeleton count={4} />
                    </div>
                  ) : queues.length === 0 ? (
                    <div className="py-16 text-center">
                      <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-indigo-100 bg-indigo-50 text-indigo-600">
                        <IconQrCode className="h-7 w-7" />
                      </div>
                      <h3 className="mt-4 text-base font-bold text-slate-900">No queues created yet</h3>
                      <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
                        Create your first counter queue to generate a printable QR code and let customers join digitally from their phone.
                      </p>
                      <Button variant="primary" size="sm" onClick={handleNewQueueClick} className="mt-5">
                        <IconPlus className="h-3.5 w-3.5" />
                        <span>Create Your First Queue</span>
                      </Button>
                    </div>
                  ) : filteredQueues.length === 0 ? (
                    <div className="py-12 text-center">
                      <p className="text-sm font-semibold text-slate-700">No queues match your filter</p>
                      <p className="mt-1 text-xs text-slate-500">Try clearing the search or status filter.</p>
                    </div>
                  ) : (
                    <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                      {filteredQueues.map((q) => {
                        const statusStyles =
                          q.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : q.status === 'paused'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200';
                        const dotColor =
                          q.status === 'active'
                            ? 'bg-emerald-500'
                            : q.status === 'paused'
                            ? 'bg-amber-500'
                            : 'bg-slate-400';

                        return (
                          <div
                            key={q.id}
                            className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-card"
                          >
                            <div>
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="truncate text-base font-bold text-slate-900">
                                      {q.name}
                                    </h3>
                                    <span className="rounded-md border border-indigo-200/70 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700">
                                      {q.prefix}
                                    </span>
                                    {q.branchName && (subscription.multiBranch || branches.length > 1) && (
                                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                        {q.branchName}
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-1 truncate text-xs text-slate-500">
                                    {q.description || `Estimated ~${q.avgServiceTime} mins per customer`}
                                  </p>
                                </div>

                                <span
                                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold capitalize ${statusStyles}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                                  {q.status}
                                </span>
                              </div>

                              {/* Live Telemetry Strip */}
                              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-center">
                                <div>
                                  <div className="text-[11px] font-medium text-slate-500">Waiting</div>
                                  <div className="mt-0.5 font-mono text-lg font-extrabold text-amber-600 tabular-nums">
                                    {q.waitingCount}
                                  </div>
                                </div>
                                <div className="border-x border-slate-200/70">
                                  <div className="text-[11px] font-medium text-slate-500">Serving</div>
                                  <div className="mt-0.5 font-mono text-lg font-extrabold text-indigo-600 tabular-nums">
                                    {q.currentServingToken || '—'}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[11px] font-medium text-slate-500">Done Today</div>
                                  <div className="mt-0.5 font-mono text-lg font-extrabold text-emerald-600 tabular-nums">
                                    {q.completedToday}
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Actions Bar */}
                            <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedQrQueue(q);
                                    setIsQrModalOpen(true);
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-600 hover:text-white"
                                >
                                  <IconQrCode className="h-3.5 w-3.5" />
                                  <span>QR Code</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => loadQueueDetails(q.id)}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
                                >
                                  <ListIcon className="h-3.5 w-3.5 text-slate-500" />
                                  <span>Details</span>
                                </button>
                              </div>

                              <div className="flex items-center gap-1">
                                <Tooltip label="Edit queue settings">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingQueue(q);
                                      setIsQueueModalOpen(true);
                                    }}
                                    className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                                    aria-label={`Edit ${q.name}`}
                                  >
                                    <IconEdit className="h-4 w-4" />
                                  </button>
                                </Tooltip>

                                <Tooltip label="Delete queue">
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget({ id: q.id, name: q.name })}
                                    className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                                    aria-label={`Delete ${q.name}`}
                                  >
                                    <IconTrash className="h-4 w-4" />
                                  </button>
                                </Tooltip>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* QUEUE DETAILS DRILL-DOWN VIEW */}
            {selectedQueueDetails && (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-6 animate-fade-up">
                <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedQueueDetails(null)}
                      className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                      title="Back to all queues"
                    >
                      <IconArrowLeft className="h-4 w-4" />
                    </button>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-xl font-extrabold text-slate-900">
                          {selectedQueueDetails.name}
                        </h2>
                        <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700">
                          {selectedQueueDetails.prefix}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        Average service duration: {selectedQueueDetails.avgServiceTime} mins per customer
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setSelectedQrQueue(selectedQueueDetails);
                        setIsQrModalOpen(true);
                      }}
                    >
                      <IconQrCode className="h-3.5 w-3.5 text-indigo-600" />
                      <span>Queue QR Code</span>
                    </Button>

                    <Link
                      to={`/queue/${selectedQueueDetails.id}`}
                      target="_blank"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50"
                    >
                      <IconExternalLink className="h-3.5 w-3.5 text-slate-400" />
                      <span>Customer Join View</span>
                    </Link>
                  </div>
                </div>

                {detailsLoading ? (
                  <TableRowsSkeleton rows={4} />
                ) : (
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    {/* Waiting Tokens */}
                    <div>
                      <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Waiting in Line ({queueTokens.waiting.length})
                      </h3>
                      {queueTokens.waiting.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-400">
                          No customers waiting right now.
                        </div>
                      ) : (
                        <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                          {queueTokens.waiting.map((tok, idx) => (
                            <div
                              key={tok.id}
                              className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5"
                            >
                              <div className="flex items-center gap-3">
                                <span className="grid h-7 w-7 place-items-center rounded-lg bg-white border border-slate-200 font-mono text-xs font-bold text-slate-700">
                                  {idx + 1}
                                </span>
                                <div>
                                  <div className="font-mono text-sm font-extrabold text-slate-900">
                                    {tok.tokenNumber}
                                  </div>
                                  <div className="text-xs font-medium text-slate-600">{tok.customerName}</div>
                                </div>
                              </div>
                              <div className="text-right">
                                <span className="inline-block rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                                  {
                                    calculateEstimatedWaitTime({
                                      avgServiceTime: selectedQueueDetails.avgServiceTime,
                                      peopleAhead: idx,
                                      currentlyServingCalledAt: queueTokens.serving[0]?.calledAt,
                                      now: Date.now(),
                                    }).displayTime
                                  }
                                </span>
                                <div className="mt-1 text-[10px] text-slate-400">
                                  Joined{' '}
                                  {new Date(tok.createdAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Currently Serving & Completed */}
                    <div className="space-y-6">
                      <div>
                        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                          Currently Serving ({queueTokens.serving.length})
                        </h3>
                        {queueTokens.serving.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-400">
                            Counter is currently idle.
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {queueTokens.serving.map((tok) => (
                              <div
                                key={tok.id}
                                className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/70 p-4"
                              >
                                <div>
                                  <div className="font-mono text-lg font-extrabold text-indigo-950">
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
                        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                          Recently Completed ({queueTokens.recentCompleted.length})
                        </h3>
                        {queueTokens.recentCompleted.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                            No completed tokens today yet.
                          </div>
                        ) : (
                          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                            {queueTokens.recentCompleted.slice(0, 5).map((tok) => (
                              <div
                                key={tok.id}
                                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/50 px-3 py-2 text-xs"
                              >
                                <span className="font-mono font-bold text-slate-800">{tok.tokenNumber}</span>
                                <span className="text-slate-500">{tok.customerName}</span>
                                <span className="font-semibold text-emerald-600">Completed</span>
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
              <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
                <div className="border-b border-slate-100 pb-4">
                  <h2 className="text-lg font-extrabold text-slate-900">Business Profile</h2>
                  <p className="text-xs text-slate-500">
                    Update your business details visible to customers on digital token pages and printed QR posters.
                  </p>
                </div>

                {profileSaved && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                    <IconCheckCircle className="h-4 w-4 text-emerald-600" />
                    <span>Business profile updated successfully!</span>
                  </div>
                )}

                <form onSubmit={handleProfileSubmit} className="mt-6 max-w-xl space-y-4">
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
                      placeholder="e.g. Clinic, Salon, Repair Shop"
                      value={profileForm.category}
                      onChange={(e) => setProfileForm({ ...profileForm, category: e.target.value })}
                    />

                    <FormField
                      id="phone"
                      name="phone"
                      label="Contact Phone"
                      placeholder="+92 300 0000000"
                      value={profileForm.phone}
                      onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    />
                  </div>

                  <FormField
                    id="address"
                    name="address"
                    label="Business Location / Address"
                    placeholder="Suite 400, Main Boulevard"
                    value={profileForm.address}
                    onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                  />

                  <FormField
                    id="openingHours"
                    name="openingHours"
                    label="Opening Hours"
                    placeholder="Mon–Sat 9:00 AM – 8:00 PM"
                    value={profileForm.openingHours}
                    onChange={(e) => setProfileForm({ ...profileForm, openingHours: e.target.value })}
                  />

                  <div>
                    <label
                      htmlFor="description"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                    >
                      About / Customer Notes
                    </label>
                    <textarea
                      id="description"
                      name="description"
                      rows="3"
                      value={profileForm.description}
                      onChange={(e) => setProfileForm({ ...profileForm, description: e.target.value })}
                      placeholder="Helpful details shown to customers while they wait…"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs transition focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
                    />
                  </div>

                  <div className="pt-2">
                    <Button variant="primary" type="submit" size="sm" disabled={profileLoading}>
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
              <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-6">
                <div className="border-b border-slate-100 pb-4">
                  <h2 className="text-lg font-extrabold text-slate-900">Subscription & Plan Limits</h2>
                  <p className="text-xs text-slate-500">
                    Review your active plan, queue limits, daily token usage, or switch plans anytime.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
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
                            <h3 className="text-lg font-extrabold text-slate-900">{p.name}</h3>
                            {isCurrent ? (
                              <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                                Current
                              </span>
                            ) : p.featured ? (
                              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700">
                                Popular
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 text-xs text-slate-500">{p.description}</p>

                          <div className="mt-5 flex items-baseline gap-1">
                            <span className="font-mono text-3xl font-extrabold text-slate-900">{p.price}</span>
                            <span className="text-xs text-slate-500">{p.period}</span>
                          </div>

                          <div className="mt-4 space-y-1.5 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                            <div className="flex justify-between font-semibold text-slate-700">
                              <span>Active Queues:</span>
                              <span className="font-bold text-slate-900">{p.maxActiveQueues} active</span>
                            </div>
                            <div className="flex justify-between font-semibold text-slate-700">
                              <span>Daily Tokens:</span>
                              <span className="font-bold text-slate-900">{p.maxTokensPerDay} / day</span>
                            </div>
                          </div>

                          <ul className="mt-5 space-y-2 text-xs text-slate-600">
                            {p.features.map((f) => (
                              <li key={f} className="flex items-start gap-2">
                                <IconCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="mt-7 pt-2">
                          <Button
                            variant={isCurrent ? 'secondary' : p.featured ? 'primary' : 'secondary'}
                            size="sm"
                            disabled={isCurrent}
                            onClick={() => {
                              setUpgradeLimitReason('');
                              setIsUpgradeModalOpen(true);
                            }}
                            className="w-full"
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

      {/* Delete Queue Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name || 'Queue'}"?`}
        description="All associated tokens in this queue will be permanently removed. This action cannot be undone."
        confirmLabel="Delete Queue"
        loading={deleting}
        onConfirm={handleConfirmDeleteQueue}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />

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
