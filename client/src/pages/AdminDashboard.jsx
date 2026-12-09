import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../api.js';
import { useAdminAuth } from '../context/AdminAuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Logo from '../components/Logo.jsx';
import Button from '../components/Button.jsx';
import { openCommandPalette } from '../components/CommandPalette.jsx';
import { StatCardsSkeleton, CardGridSkeleton } from '../components/Skeleton.jsx';
import {
  IconLayoutDashboard,
  IconBuilding,
  IconCreditCard,
  IconBarChart,
  IconRefresh,
  IconSearch,
  IconLogOut,
  IconMenu,
  IconX,
  IconShield,
  IconAlertTriangle,
  IconCheckCircle,
} from '../components/Icons.jsx';

function formatDatePKT(val) {
  if (!val) return '—';
  return new Date(val).toLocaleString('en-PK', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTimePKT(val) {
  if (!val) return '—';
  return new Date(val).toLocaleString('en-PK', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function PlanBadge({ plan }) {
  const styles = {
    free: 'bg-slate-100 text-slate-700 border-slate-200',
    pro: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    premium: 'bg-amber-50 text-amber-800 border-amber-200',
  };
  const label = plan ? plan.charAt(0).toUpperCase() + plan.slice(1) : 'Pending';
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
        styles[plan] || 'bg-slate-50 text-slate-500 border-slate-200'
      }`}
    >
      {label}
    </span>
  );
}

function AccountStatusBadge({ status }) {
  const isSuspended = status === 'suspended';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
        isSuspended
          ? 'bg-rose-50 text-rose-700 border-rose-200'
          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${isSuspended ? 'bg-rose-500' : 'bg-emerald-500'}`} />
      {isSuspended ? 'Suspended' : 'Active'}
    </span>
  );
}

function SubscriptionStatusBadge({ status }) {
  const styles = {
    active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    inactive: 'bg-slate-100 text-slate-600 border-slate-200',
    expired: 'bg-amber-50 text-amber-700 border-amber-200',
    cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  const clean = status || 'active';
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold capitalize ${
        styles[clean] || styles.inactive
      }`}
    >
      {clean}
    </span>
  );
}

export default function AdminDashboard() {
  const { admin, logout } = useAdminAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('overview'); // 'overview', 'businesses', 'subscriptions', 'monitoring'
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionBanner, setActionBanner] = useState('');

  // Overview & Monitoring state
  const [overview, setOverview] = useState({
    stats: {
      totalBusinesses: 0,
      activeBusinesses: 0,
      suspendedBusinesses: 0,
      totalUsers: 0,
      totalOwners: 0,
      totalStaff: 0,
      totalQueues: 0,
      activeQueues: 0,
      pausedQueues: 0,
      closedQueues: 0,
      totalTokens: 0,
      customersServed: 0,
      completedTokens: 0,
      waitingTokens: 0,
      servingTokens: 0,
      skippedTokens: 0,
      cancelledTokens: 0,
      tokensToday: 0,
      completedToday: 0,
      freePlanBusinesses: 0,
      proPlanBusinesses: 0,
      premiumPlanBusinesses: 0,
      unselectedPlanBusinesses: 0,
    },
    registrationTrends: [],
    tokenActivityTrends: [],
    recentBusinesses: [],
  });

  // Businesses Management state
  const [businesses, setBusinesses] = useState([]);
  const [bizLoading, setBizLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [planFilter, setPlanFilter] = useState('all');

  // Business Details Modal
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedBusinessDetail, setSelectedBusinessDetail] = useState(null);

  // Suspend Confirmation Modal
  const [suspendTarget, setSuspendTarget] = useState(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [statusSubmitting, setStatusSubmitting] = useState(false);

  // Subscriptions Management state
  const [subData, setSubData] = useState({
    plans: [],
    unselectedPlanCount: 0,
    subscriptions: [],
  });
  const [subLoading, setSubLoading] = useState(false);
  const [manageSubTarget, setManageSubTarget] = useState(null);
  const [subForm, setSubForm] = useState({
    subscriptionStatus: 'active',
    subscriptionPlan: 'free',
    subscriptionExpiresAt: '',
  });
  const [subSaving, setSubSaving] = useState(false);

  const loadOverview = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const data = await adminApi('/admin/overview');
      setOverview(data);
      setError('');
    } catch (err) {
      setError(err.message || 'Failed to load admin overview.');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  const loadBusinesses = useCallback(async () => {
    setBizLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.append('search', searchQuery.trim());
      if (statusFilter !== 'all') params.append('accountStatus', statusFilter);
      if (planFilter !== 'all') params.append('plan', planFilter);
      const data = await adminApi(`/admin/businesses?${params.toString()}`);
      setBusinesses(data.businesses || []);
    } catch (err) {
      setError(err.message || 'Failed to load businesses.');
    } finally {
      setBizLoading(false);
    }
  }, [searchQuery, statusFilter, planFilter]);

  const loadSubscriptions = useCallback(async () => {
    setSubLoading(true);
    try {
      const data = await adminApi('/admin/subscriptions');
      setSubData(data);
    } catch (err) {
      setError(err.message || 'Failed to load subscription data.');
    } finally {
      setSubLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === 'businesses') {
      const timer = setTimeout(() => loadBusinesses(), 150);
      return () => clearTimeout(timer);
    }
    if (activeTab === 'subscriptions') {
      loadSubscriptions();
    }
  }, [activeTab, loadBusinesses, loadSubscriptions]);

  const handleRefreshAll = useCallback(async () => {
    await loadOverview(true);
    if (activeTab === 'businesses') await loadBusinesses();
    if (activeTab === 'subscriptions') await loadSubscriptions();
    toast.success('Refreshed', 'Platform metrics synced with PostgreSQL.');
  }, [loadOverview, activeTab, loadBusinesses, loadSubscriptions, toast]);

  // Listen to Command Palette actions (Ctrl+K)
  useEffect(() => {
    const handleAdminCommand = (e) => {
      const { tab, action } = e.detail || {};
      if (tab) {
        setActiveTab(tab);
        setMobileNavOpen(false);
      }
      if (action === 'refresh') {
        handleRefreshAll();
      }
    };
    window.addEventListener('queueless:admin-command', handleAdminCommand);
    return () => window.removeEventListener('queueless:admin-command', handleAdminCommand);
  }, [handleRefreshAll]);

  function showNotice(msg) {
    setActionBanner(msg);
    toast.success('Action completed', msg);
    setTimeout(() => setActionBanner(''), 4000);
  }

  async function openBusinessDetails(businessId) {
    setDetailModalOpen(true);
    setDetailLoading(true);
    setSelectedBusinessDetail(null);
    try {
      const res = await adminApi(`/admin/businesses/${businessId}`);
      setSelectedBusinessDetail(res);
    } catch (err) {
      setError(err.message || 'Failed to load business details.');
      setDetailModalOpen(false);
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleConfirmStatusChange(businessId, nextStatus, reason = '') {
    setStatusSubmitting(true);
    try {
      const res = await adminApi(`/admin/businesses/${businessId}/status`, {
        method: 'PATCH',
        body: { accountStatus: nextStatus, reason },
      });
      setSuspendTarget(null);
      setSuspendReason('');
      showNotice(res.message);
      await Promise.all([loadOverview(true), loadBusinesses()]);
      if (selectedBusinessDetail?.business?.id === businessId) {
        await openBusinessDetails(businessId);
      }
    } catch (err) {
      toast.error('Status update failed', err.message || 'Failed to update business status.');
    } finally {
      setStatusSubmitting(false);
    }
  }

  function openManageSubscription(sub) {
    setManageSubTarget(sub);
    setSubForm({
      subscriptionStatus: sub.subscriptionStatus || 'active',
      subscriptionPlan: sub.subscriptionPlan || 'free',
      subscriptionExpiresAt: sub.subscriptionExpiresAt
        ? new Date(sub.subscriptionExpiresAt).toISOString().slice(0, 10)
        : '',
    });
  }

  async function handleSaveSubscription(e) {
    e.preventDefault();
    if (!manageSubTarget) return;
    setSubSaving(true);
    try {
      const res = await adminApi(`/admin/businesses/${manageSubTarget.id}/subscription`, {
        method: 'PATCH',
        body: {
          subscriptionStatus: subForm.subscriptionStatus,
          subscriptionPlan: subForm.subscriptionPlan,
          subscriptionExpiresAt: subForm.subscriptionExpiresAt
            ? new Date(`${subForm.subscriptionExpiresAt}T23:59:59+05:00`).toISOString()
            : null,
        },
      });
      setManageSubTarget(null);
      showNotice(res.message);
      await Promise.all([loadOverview(true), loadSubscriptions()]);
    } catch (err) {
      toast.error('Subscription update failed', err.message || 'Failed to update subscription.');
    } finally {
      setSubSaving(false);
    }
  }

  function handleLogout() {
    logout();
    navigate('/admin/login', { replace: true });
  }

  const { stats, registrationTrends, tokenActivityTrends, recentBusinesses } = overview;

  const totalPlanBusinesses = Math.max(
    1,
    stats.freePlanBusinesses +
      stats.proPlanBusinesses +
      stats.premiumPlanBusinesses +
      stats.unselectedPlanBusinesses
  );
  const maxRegTrend = Math.max(1, ...registrationTrends.map((d) => d.count));
  const maxTokenTrend = Math.max(1, ...tokenActivityTrends.map((d) => d.total));

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-16">
      {/* Top Admin Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
              className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 lg:hidden"
              aria-label="Toggle admin navigation"
            >
              {mobileNavOpen ? <IconX className="h-4 w-4" /> : <IconMenu className="h-4 w-4" />}
            </button>
            <Logo to="/admin" />
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              <IconShield className="h-3 w-3" />
              Platform Admin
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={openCommandPalette}
              className="hidden md:inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
            >
              <IconSearch className="h-3.5 w-3.5 text-slate-400" />
              <span>Quick jump</span>
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={handleRefreshAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition"
              title="Refresh platform data"
            >
              <IconRefresh className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <div className="hidden sm:block text-right pr-2.5 border-r border-slate-200">
              <div className="text-xs font-bold text-slate-900">{admin?.fullName}</div>
              <div className="text-[11px] text-slate-500">{admin?.email}</div>
            </div>

            <Button variant="secondary" size="sm" onClick={handleLogout}>
              <IconLogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Log out</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sidebar Navigation (Desktop Sticky + Collapsible Mobile) */}
          <aside className={`lg:col-span-3 ${mobileNavOpen ? 'block animate-fade-up' : 'hidden lg:block'}`}>
            <div className="sticky top-24 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-card">
              <div className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Platform Controls
              </div>
              <nav className="space-y-1" aria-label="Admin Navigation">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('overview');
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    activeTab === 'overview'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <IconLayoutDashboard className="h-4 w-4 shrink-0" />
                  <span>Dashboard</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('businesses');
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    activeTab === 'businesses'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <IconBuilding className="h-4 w-4 shrink-0" />
                    <span>Businesses</span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                      activeTab === 'businesses'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {stats.totalBusinesses}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('subscriptions');
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    activeTab === 'subscriptions'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <IconCreditCard className="h-4 w-4 shrink-0" />
                  <span>Subscriptions</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('monitoring');
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    activeTab === 'monitoring'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <IconBarChart className="h-4 w-4 shrink-0" />
                  <span>Platform Statistics</span>
                </button>
              </nav>

              {/* Quick Platform Summary Box */}
              <div className="mt-6 rounded-xl border border-indigo-200/70 bg-indigo-50/60 p-3.5 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-800">
                  Live Status (PKT)
                </div>
                <div className="flex justify-between text-xs text-slate-700">
                  <span>Active Businesses</span>
                  <span className="font-mono font-extrabold text-emerald-700">{stats.activeBusinesses}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-700">
                  <span>Suspended</span>
                  <span className="font-mono font-extrabold text-rose-600">{stats.suspendedBusinesses}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-700">
                  <span>Tokens Today</span>
                  <span className="font-mono font-extrabold text-indigo-700">{stats.tokensToday}</span>
                </div>
              </div>
            </div>
          </aside>

          {/* Main Content */}
          <main className="lg:col-span-9 space-y-6 animate-fade-up">
            {error && (
              <div className="flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700">
                <IconAlertTriangle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {actionBanner && (
              <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-bold text-emerald-800">
                <IconCheckCircle className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{actionBanner}</span>
              </div>
            )}

            {/* SECTION 1: ADMIN DASHBOARD OVERVIEW */}
            {activeTab === 'overview' && (
              <>
                {loading ? (
                  <div className="space-y-6">
                    <StatCardsSkeleton count={4} />
                    <CardGridSkeleton count={2} />
                  </div>
                ) : (
                  <>
                    {/* Top 4 KPI Cards */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Registered Businesses
                        </div>
                        <div className="mt-2 text-3xl font-black text-slate-900">
                          {stats.totalBusinesses}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {stats.activeBusinesses} active · {stats.suspendedBusinesses} suspended
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Registered Users
                        </div>
                        <div className="mt-2 text-3xl font-black text-indigo-600">
                          {stats.totalUsers}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {stats.totalOwners} owners · {stats.totalStaff} staff
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Active Queues
                        </div>
                        <div className="mt-2 text-3xl font-black text-emerald-600">
                          {stats.activeQueues}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Out of {stats.totalQueues} total queues
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Customers Served
                        </div>
                        <div className="mt-2 text-3xl font-black text-slate-900">
                          {stats.customersServed}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {stats.completedToday} served today (PKT)
                        </p>
                      </div>
                    </div>

                    {/* Subscription Tier Counts */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            Free Plan Businesses
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            Rs. 0/mo
                          </span>
                        </div>
                        <div className="mt-2 text-3xl font-black text-slate-900">
                          {stats.freePlanBusinesses}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">5 active queues · 50 tokens/day</p>
                      </div>

                      <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-card">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                            Pro Plan Businesses
                          </span>
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                            Rs. 999/mo
                          </span>
                        </div>
                        <div className="mt-2 text-3xl font-black text-indigo-600">
                          {stats.proPlanBusinesses}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">10 active queues · 150 tokens/day</p>
                      </div>

                      <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-card">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                            Premium Plan Businesses
                          </span>
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            Rs. 1,999/mo
                          </span>
                        </div>
                        <div className="mt-2 text-3xl font-black text-amber-600">
                          {stats.premiumPlanBusinesses}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">20 active queues · 300 tokens/day</p>
                      </div>
                    </div>

                    {/* Charts Row: Plan Distribution & 14-Day Token Activity */}
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                      {/* Plan Distribution Chart */}
                      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
                        <div className="border-b border-slate-100 pb-3">
                          <h3 className="text-sm font-extrabold text-slate-900">Plan Breakdown</h3>
                          <p className="text-xs text-slate-500">Share of businesses across tiers</p>
                        </div>

                        <div className="space-y-3.5 pt-1">
                          <div>
                            <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                              <span>Free Plan</span>
                              <span>
                                {stats.freePlanBusinesses} (
                                {Math.round((stats.freePlanBusinesses / totalPlanBusinesses) * 100)}%)
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full bg-slate-500 transition-all duration-500"
                                style={{
                                  width: `${Math.round(
                                    (stats.freePlanBusinesses / totalPlanBusinesses) * 100
                                  )}%`,
                                }}
                              />
                            </div>
                          </div>

                          <div>
                            <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                              <span>Pro Plan</span>
                              <span>
                                {stats.proPlanBusinesses} (
                                {Math.round((stats.proPlanBusinesses / totalPlanBusinesses) * 100)}%)
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full bg-indigo-600 transition-all duration-500"
                                style={{
                                  width: `${Math.round(
                                    (stats.proPlanBusinesses / totalPlanBusinesses) * 100
                                  )}%`,
                                }}
                              />
                            </div>
                          </div>

                          <div>
                            <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                              <span>Premium Plan</span>
                              <span>
                                {stats.premiumPlanBusinesses} (
                                {Math.round((stats.premiumPlanBusinesses / totalPlanBusinesses) * 100)}%)
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full bg-amber-500 transition-all duration-500"
                                style={{
                                  width: `${Math.round(
                                    (stats.premiumPlanBusinesses / totalPlanBusinesses) * 100
                                  )}%`,
                                }}
                              />
                            </div>
                          </div>

                          {stats.unselectedPlanBusinesses > 0 && (
                            <div>
                              <div className="flex justify-between text-xs font-bold text-slate-500 mb-1">
                                <span>Pending Selection</span>
                                <span>{stats.unselectedPlanBusinesses}</span>
                              </div>
                              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full bg-slate-300 transition-all duration-500"
                                  style={{
                                    width: `${Math.round(
                                      (stats.unselectedPlanBusinesses / totalPlanBusinesses) * 100
                                    )}%`,
                                  }}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* 14-Day Platform Token Activity Chart */}
                      <div className="lg:col-span-2 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                          <div>
                            <h3 className="text-sm font-extrabold text-slate-900">
                              Platform Token Activity (Last 14 Days)
                            </h3>
                            <p className="text-xs text-slate-500">
                              Daily tokens generated across all businesses (PKT)
                            </p>
                          </div>
                          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                            {stats.totalTokens} All-Time Tokens
                          </span>
                        </div>

                        <div className="h-44 flex items-end gap-1.5 sm:gap-2 px-1 border-b border-slate-100 pb-2">
                          {tokenActivityTrends.map((d) => {
                            const hPct =
                              d.total > 0 ? Math.max(10, Math.round((d.total / maxTokenTrend) * 100)) : 6;
                            return (
                              <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                                <div className="absolute -top-10 opacity-0 group-hover:opacity-100 transition pointer-events-none z-10 bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg whitespace-nowrap shadow-lg">
                                  {d.date}: {d.total} tokens ({d.completed} served)
                                </div>
                                <div
                                  style={{ height: `${hPct}%` }}
                                  className={`w-full max-w-[26px] rounded-t transition-all ${
                                    d.total > 0 ? 'bg-indigo-500 hover:bg-indigo-600' : 'bg-slate-100'
                                  }`}
                                />
                                <span className="text-[9px] font-semibold text-slate-400 truncate w-full text-center">
                                  {d.date.slice(5)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Recent Registrations Preview */}
                    <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <div>
                          <h3 className="text-sm font-extrabold text-slate-900">
                            Recently Registered Businesses
                          </h3>
                          <p className="text-xs text-slate-500">Latest businesses onboarded to QueueLess</p>
                        </div>
                        <button
                          onClick={() => setActiveTab('businesses')}
                          className="text-xs font-bold text-indigo-600 hover:underline"
                        >
                          View All Businesses →
                        </button>
                      </div>

                      {recentBusinesses.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-400">
                          No businesses registered yet.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                              <tr>
                                <th className="py-3 px-3">Business</th>
                                <th className="py-3 px-3">Owner</th>
                                <th className="py-3 px-3">Plan</th>
                                <th className="py-3 px-3">Status</th>
                                <th className="py-3 px-3 text-right">Registered</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {recentBusinesses.map((b) => (
                                <tr key={b.id} className="hover:bg-slate-50/60">
                                  <td className="py-3 px-3 font-bold text-slate-900">{b.name}</td>
                                  <td className="py-3 px-3 text-slate-600">
                                    <div>{b.ownerName}</div>
                                    <div className="text-[11px] text-slate-400">{b.ownerEmail}</div>
                                  </td>
                                  <td className="py-3 px-3">
                                    <PlanBadge plan={b.subscriptionPlan} />
                                  </td>
                                  <td className="py-3 px-3">
                                    <AccountStatusBadge status={b.accountStatus} />
                                  </td>
                                  <td className="py-3 px-3 text-right text-slate-500">
                                    {formatDatePKT(b.createdAt)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </>
            )}

            {/* SECTION 2: BUSINESS MANAGEMENT */}
            {activeTab === 'businesses' && (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-lg font-black text-slate-900">Business Management</h2>
                    <p className="text-xs text-slate-500">
                      Search businesses, inspect owner details, and suspend or reactivate accounts without losing data.
                    </p>
                  </div>
                </div>

                {/* Search & Filters */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2 relative">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by business name or owner email…"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="all">All Account Statuses</option>
                    <option value="active">Active Only</option>
                    <option value="suspended">Suspended Only</option>
                  </select>
                  <select
                    value={planFilter}
                    onChange={(e) => setPlanFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="all">All Plans</option>
                    <option value="free">Free Plan</option>
                    <option value="pro">Pro Plan</option>
                    <option value="premium">Premium Plan</option>
                    <option value="none">Pending Selection</option>
                  </select>
                </div>

                {/* Businesses Table */}
                {bizLoading ? (
                  <div className="py-12 text-center text-xs text-slate-400">Loading businesses…</div>
                ) : businesses.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    No matching businesses found.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                        <tr>
                          <th className="py-3 px-3">Business</th>
                          <th className="py-3 px-3">Owner</th>
                          <th className="py-3 px-3">Plan</th>
                          <th className="py-3 px-3">Status</th>
                          <th className="py-3 px-3 text-center">Usage</th>
                          <th className="py-3 px-3">Registered</th>
                          <th className="py-3 px-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {businesses.map((b) => {
                          const isSuspended = b.accountStatus === 'suspended';
                          return (
                            <tr key={b.id} className="hover:bg-slate-50/60 transition">
                              <td className="py-3.5 px-3">
                                <div className="font-extrabold text-slate-900">{b.name}</div>
                                <div className="text-[11px] text-slate-500">
                                  {b.category || 'Uncategorized'} · Code:{' '}
                                  <span className="font-mono font-semibold text-indigo-600">{b.joinCode}</span>
                                </div>
                              </td>
                              <td className="py-3.5 px-3">
                                <div className="font-semibold text-slate-800">{b.owner?.fullName || '—'}</div>
                                <div className="text-[11px] text-slate-500">{b.owner?.email || '—'}</div>
                              </td>
                              <td className="py-3.5 px-3 space-y-1">
                                <div>
                                  <PlanBadge plan={b.subscriptionPlan} />
                                </div>
                                <div className="text-[10px] text-slate-400 capitalize">
                                  Sub: {b.subscriptionStatus}
                                </div>
                              </td>
                              <td className="py-3.5 px-3">
                                <AccountStatusBadge status={b.accountStatus} />
                              </td>
                              <td className="py-3.5 px-3 text-center">
                                <div className="font-bold text-slate-800">
                                  {b.metrics.activeQueues} / {b.metrics.totalQueues} queues
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {b.metrics.totalTokens} tokens ({b.metrics.tokensToday} today)
                                </div>
                              </td>
                              <td className="py-3.5 px-3 text-slate-500 whitespace-nowrap">
                                {formatDatePKT(b.createdAt)}
                              </td>
                              <td className="py-3.5 px-3 text-right whitespace-nowrap space-x-2">
                                <button
                                  onClick={() => openBusinessDetails(b.id)}
                                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 transition"
                                >
                                  Details
                                </button>
                                {isSuspended ? (
                                  <button
                                    onClick={() => handleConfirmStatusChange(b.id, 'active')}
                                    disabled={statusSubmitting}
                                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 transition"
                                  >
                                    Reactivate
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => {
                                      setSuspendTarget(b);
                                      setSuspendReason('');
                                    }}
                                    className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 transition"
                                  >
                                    Suspend
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* SECTION 3: SUBSCRIPTION MANAGEMENT */}
            {activeTab === 'subscriptions' && (
              <div className="space-y-6">
                {/* Plans Summary Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {subData.plans.map((p) => (
                    <div
                      key={p.id}
                      className={`rounded-2xl border bg-white p-5 shadow-card space-y-4 ${
                        p.featured ? 'border-indigo-300 ring-1 ring-indigo-600/10' : 'border-slate-200/80'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <h3 className="text-base font-extrabold text-slate-900">{p.name} Plan</h3>
                          <div className="mt-1 flex items-baseline gap-1">
                            <span className="text-2xl font-black text-slate-900">{p.price}</span>
                            <span className="text-xs text-slate-500">{p.period}</span>
                          </div>
                        </div>
                        <span className="rounded-full bg-indigo-50 border border-indigo-200 px-3 py-1 text-xs font-black text-indigo-700">
                          {p.subscriberCount} Businesses
                        </span>
                      </div>

                      <div className="rounded-xl bg-slate-50 p-3 text-xs border border-slate-100 space-y-1.5">
                        <div className="flex justify-between font-semibold text-slate-600">
                          <span>Active Queues Limit:</span>
                          <span className="font-bold text-slate-900">{p.maxActiveQueues} active</span>
                        </div>
                        <div className="flex justify-between font-semibold text-slate-600">
                          <span>Daily Tokens Limit:</span>
                          <span className="font-bold text-slate-900">{p.maxTokensPerDay} / day</span>
                        </div>
                        <div className="flex justify-between font-semibold text-slate-600">
                          <span>Active vs Inactive Sub:</span>
                          <span className="font-bold text-emerald-700">
                            {p.activeSubscribers} active · {p.inactiveSubscribers} other
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* All Business Subscriptions Table */}
                <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="text-lg font-black text-slate-900">Business Subscriptions</h2>
                      <p className="text-xs text-slate-500">
                        Review subscription statuses, expiry dates, and manage plan states across all businesses.
                      </p>
                    </div>
                    {subData.unselectedPlanCount > 0 && (
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
                        {subData.unselectedPlanCount} pending plan selection
                      </span>
                    )}
                  </div>

                  {subLoading ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      Loading subscriptions…
                    </div>
                  ) : subData.subscriptions.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      No subscriptions found.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                          <tr>
                            <th className="py-3 px-3">Business & Owner</th>
                            <th className="py-3 px-3">Plan</th>
                            <th className="py-3 px-3">Sub. Status</th>
                            <th className="py-3 px-3">Selected On</th>
                            <th className="py-3 px-3">Expiry Date</th>
                            <th className="py-3 px-3 text-center">Daily / Queue Usage</th>
                            <th className="py-3 px-3 text-right">Manage</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {subData.subscriptions.map((s) => (
                            <tr key={s.id} className="hover:bg-slate-50/60 transition">
                              <td className="py-3.5 px-3">
                                <div className="font-extrabold text-slate-900">{s.businessName}</div>
                                <div className="text-[11px] text-slate-500">{s.ownerEmail}</div>
                              </td>
                              <td className="py-3.5 px-3">
                                <PlanBadge plan={s.subscriptionPlan} />
                              </td>
                              <td className="py-3.5 px-3">
                                <SubscriptionStatusBadge status={s.subscriptionStatus} />
                              </td>
                              <td className="py-3.5 px-3 text-slate-500">
                                {formatDatePKT(s.planSelectedAt)}
                              </td>
                              <td className="py-3.5 px-3 text-slate-600 font-medium">
                                {s.subscriptionPlan === 'free'
                                  ? 'No Expiry'
                                  : s.subscriptionExpiresAt
                                  ? formatDatePKT(s.subscriptionExpiresAt)
                                  : 'Not Set'}
                              </td>
                              <td className="py-3.5 px-3 text-center">
                                <div className="font-semibold text-slate-700">
                                  {s.activeQueues} active queues · {s.tokensToday} tokens today
                                </div>
                              </td>
                              <td className="py-3.5 px-3 text-right">
                                <button
                                  onClick={() => openManageSubscription(s)}
                                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 transition"
                                >
                                  Manage
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SECTION 4: PLATFORM MONITORING / STATISTICS */}
            {activeTab === 'monitoring' && (
              <div className="space-y-6">
                {/* Queues & Token Totals */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Total Queues
                    </div>
                    <div className="mt-2 text-3xl font-black text-slate-900">{stats.totalQueues}</div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {stats.activeQueues} active · {stats.pausedQueues} paused · {stats.closedQueues} closed
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Total Tokens Generated
                    </div>
                    <div className="mt-2 text-3xl font-black text-indigo-600">{stats.totalTokens}</div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {stats.tokensToday} generated today (PKT)
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Completed Tokens
                    </div>
                    <div className="mt-2 text-3xl font-black text-emerald-600">
                      {stats.completedTokens}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {stats.totalTokens > 0
                        ? `${Math.round((stats.completedTokens / stats.totalTokens) * 100)}% completion rate`
                        : '0% completion rate'}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Waiting & Serving Now
                    </div>
                    <div className="mt-2 text-3xl font-black text-amber-600">
                      {stats.waitingTokens + stats.servingTokens}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {stats.waitingTokens} waiting · {stats.servingTokens} serving
                    </p>
                  </div>
                </div>

                {/* Detailed Token Status Breakdown */}
                <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
                  <div className="border-b border-slate-100 pb-3">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Platform Token Status Breakdown
                    </h3>
                    <p className="text-xs text-slate-500">
                      Actual counts across all businesses and queues in PostgreSQL
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-center">
                      <div className="text-[11px] font-bold uppercase text-emerald-700">Completed</div>
                      <div className="mt-1 text-2xl font-black text-emerald-800">{stats.completedTokens}</div>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 text-center">
                      <div className="text-[11px] font-bold uppercase text-amber-700">Waiting</div>
                      <div className="mt-1 text-2xl font-black text-amber-800">{stats.waitingTokens}</div>
                    </div>
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 text-center">
                      <div className="text-[11px] font-bold uppercase text-indigo-700">Serving</div>
                      <div className="mt-1 text-2xl font-black text-indigo-800">{stats.servingTokens}</div>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 text-center">
                      <div className="text-[11px] font-bold uppercase text-rose-700">Skipped</div>
                      <div className="mt-1 text-2xl font-black text-rose-800">{stats.skippedTokens}</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center col-span-2 sm:col-span-1">
                      <div className="text-[11px] font-bold uppercase text-slate-600">Cancelled</div>
                      <div className="mt-1 text-2xl font-black text-slate-800">{stats.cancelledTokens}</div>
                    </div>
                  </div>
                </div>

                {/* Charts: Business Registration Trends & Platform Activity */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Business Registration Trends */}
                  <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
                    <div className="border-b border-slate-100 pb-3">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Business Registration Trends (14 Days)
                      </h3>
                      <p className="text-xs text-slate-500">New business signups per day (PKT)</p>
                    </div>
                    <div className="h-44 flex items-end gap-1.5 px-1 border-b border-slate-100 pb-2">
                      {registrationTrends.map((d) => {
                        const hPct =
                          d.count > 0 ? Math.max(12, Math.round((d.count / maxRegTrend) * 100)) : 6;
                        return (
                          <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                            <div className="absolute -top-9 opacity-0 group-hover:opacity-100 transition pointer-events-none z-10 bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg whitespace-nowrap shadow-lg">
                              {d.date}: {d.count} new {d.count === 1 ? 'business' : 'businesses'}
                            </div>
                            <div
                              style={{ height: `${hPct}%` }}
                              className={`w-full max-w-[22px] rounded-t transition-all ${
                                d.count > 0 ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-slate-100'
                              }`}
                            />
                            <span className="text-[9px] font-semibold text-slate-400 truncate w-full text-center">
                              {d.date.slice(5)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Overall Platform Token Activity */}
                  <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
                    <div className="border-b border-slate-100 pb-3">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Overall Platform Activity (14 Days)
                      </h3>
                      <p className="text-xs text-slate-500">Total tokens vs served tokens per day (PKT)</p>
                    </div>
                    <div className="h-44 flex items-end gap-1.5 px-1 border-b border-slate-100 pb-2">
                      {tokenActivityTrends.map((d) => {
                        const hPct =
                          d.total > 0 ? Math.max(12, Math.round((d.total / maxTokenTrend) * 100)) : 6;
                        return (
                          <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                            <div className="absolute -top-9 opacity-0 group-hover:opacity-100 transition pointer-events-none z-10 bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg whitespace-nowrap shadow-lg">
                              {d.date}: {d.total} total · {d.completed} served
                            </div>
                            <div
                              style={{ height: `${hPct}%` }}
                              className={`w-full max-w-[22px] rounded-t transition-all ${
                                d.total > 0 ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-slate-100'
                              }`}
                            />
                            <span className="text-[9px] font-semibold text-slate-400 truncate w-full text-center">
                              {d.date.slice(5)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* MODAL: Business Details */}
      {detailModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-modal animate-modal sm:p-8 max-h-[90vh] overflow-y-auto space-y-6">
            <button
              onClick={() => setDetailModalOpen(false)}
              className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close modal"
            >
              ✕
            </button>

            {detailLoading || !selectedBusinessDetail ? (
              <div className="py-12 text-center text-xs text-slate-400">Loading business profile…</div>
            ) : (
              <>
                <div className="border-b border-slate-100 pb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="text-xl font-black text-slate-900">
                        {selectedBusinessDetail.business.name}
                      </h2>
                      <AccountStatusBadge status={selectedBusinessDetail.business.accountStatus} />
                      <PlanBadge plan={selectedBusinessDetail.business.subscriptionPlan} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Registered {formatDateTimePKT(selectedBusinessDetail.business.createdAt)} · Code:{' '}
                      <span className="font-mono font-bold text-indigo-600">
                        {selectedBusinessDetail.business.joinCode}
                      </span>
                    </p>
                  </div>
                </div>

                {selectedBusinessDetail.business.accountStatus === 'suspended' && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
                    <span className="font-bold">Suspended:</span>{' '}
                    {selectedBusinessDetail.business.suspensionReason || 'Suspended by administrator.'}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 space-y-2">
                    <div className="font-bold uppercase tracking-wider text-slate-500 text-[11px]">
                      Business Information
                    </div>
                    <div>
                      <span className="text-slate-500">Category:</span>{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedBusinessDetail.business.category || 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Phone:</span>{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedBusinessDetail.business.phone || 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Address:</span>{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedBusinessDetail.business.address || 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Hours:</span>{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedBusinessDetail.business.openingHours || 'N/A'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 space-y-2">
                    <div className="font-bold uppercase tracking-wider text-slate-500 text-[11px]">
                      Owner & Subscription
                    </div>
                    <div>
                      <span className="text-slate-500">Owner:</span>{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedBusinessDetail.owner?.fullName || 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Owner Email:</span>{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedBusinessDetail.owner?.email || 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Subscription Status:</span>{' '}
                      <SubscriptionStatusBadge
                        status={selectedBusinessDetail.business.subscriptionStatus}
                      />
                    </div>
                    <div>
                      <span className="text-slate-500">Plan Expiry:</span>{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedBusinessDetail.business.subscriptionPlan === 'free'
                          ? 'No Expiry'
                          : formatDatePKT(selectedBusinessDetail.business.subscriptionExpiresAt)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Queues & Staff Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs">
                  <div className="rounded-xl border border-slate-100 bg-white p-3">
                    <div className="text-slate-500">Total Tokens</div>
                    <div className="mt-1 text-lg font-black text-slate-900">
                      {selectedBusinessDetail.tokenSummary.total_tokens}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-white p-3">
                    <div className="text-slate-500">Completed</div>
                    <div className="mt-1 text-lg font-black text-emerald-600">
                      {selectedBusinessDetail.tokenSummary.completed_tokens}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-white p-3">
                    <div className="text-slate-500">Queues</div>
                    <div className="mt-1 text-lg font-black text-indigo-600">
                      {selectedBusinessDetail.queues.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-white p-3">
                    <div className="text-slate-500">Staff Accounts</div>
                    <div className="mt-1 text-lg font-black text-slate-900">
                      {selectedBusinessDetail.staff.length}
                    </div>
                  </div>
                </div>

                {selectedBusinessDetail.queues.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                      Queues ({selectedBusinessDetail.queues.length})
                    </h4>
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                      {selectedBusinessDetail.queues.map((q) => (
                        <div key={q.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                          <div>
                            <span className="font-bold text-slate-900">{q.name}</span>{' '}
                            <span className="font-mono text-indigo-600">({q.prefix})</span>
                          </div>
                          <div className="flex items-center gap-3 text-slate-600">
                            <span>{q.totalTokens} tokens</span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase">
                              {q.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  {selectedBusinessDetail.business.accountStatus === 'suspended' ? (
                    <Button
                      variant="primary"
                      size="md"
                      disabled={statusSubmitting}
                      onClick={() =>
                        handleConfirmStatusChange(selectedBusinessDetail.business.id, 'active')
                      }
                      className="text-xs"
                    >
                      Reactivate Account
                    </Button>
                  ) : (
                    <button
                      onClick={() => {
                        setDetailModalOpen(false);
                        setSuspendTarget({
                          id: selectedBusinessDetail.business.id,
                          name: selectedBusinessDetail.business.name,
                        });
                        setSuspendReason('');
                      }}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                      Suspend Business
                    </button>
                  )}
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => setDetailModalOpen(false)}
                    className="text-xs"
                  >
                    Close
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Confirm Business Suspension */}
      {suspendTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-modal animate-modal space-y-4">
            <h3 className="text-lg font-black text-slate-900">Suspend {suspendTarget.name}?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Suspending this business immediately blocks its owner and staff from accessing QueueLess
              operations. <strong>All queues, tokens, and user records are preserved</strong> and can
              be restored anytime.
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Reason for suspension (optional)
              </label>
              <input
                type="text"
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="e.g., Policy review or overdue billing"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                size="md"
                onClick={() => setSuspendTarget(null)}
                className="text-xs"
              >
                Cancel
              </Button>
              <button
                onClick={() =>
                  handleConfirmStatusChange(suspendTarget.id, 'suspended', suspendReason)
                }
                disabled={statusSubmitting}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {statusSubmitting ? 'Suspending…' : 'Confirm Suspend'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Manage Business Subscription */}
      {manageSubTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleSaveSubscription}
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-modal animate-modal space-y-4"
          >
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-lg font-black text-slate-900">Manage Subscription</h3>
              <p className="text-xs text-slate-500">
                {manageSubTarget.businessName} ({manageSubTarget.ownerEmail})
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Subscription Plan</label>
              <select
                value={subForm.subscriptionPlan}
                onChange={(e) => setSubForm({ ...subForm, subscriptionPlan: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                <option value="free">Free — Rs. 0/mo (5 queues, 50 tokens/day)</option>
                <option value="pro">Pro — Rs. 999/mo (10 queues, 150 tokens/day)</option>
                <option value="premium">Premium — Rs. 1,999/mo (20 queues, 300 tokens/day)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Subscription Status
              </label>
              <select
                value={subForm.subscriptionStatus}
                onChange={(e) => setSubForm({ ...subForm, subscriptionStatus: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="expired">Expired</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Expiry Date (Optional)
              </label>
              <input
                type="date"
                value={subForm.subscriptionExpiresAt}
                onChange={(e) =>
                  setSubForm({ ...subForm, subscriptionExpiresAt: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Leave empty for Free plan or ongoing access.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button
                variant="secondary"
                size="md"
                type="button"
                onClick={() => setManageSubTarget(null)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="md" disabled={subSaving} className="text-xs">
                {subSaving ? 'Saving…' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
