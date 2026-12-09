import { useState, useEffect, useCallback, useId } from 'react';
import { api } from '../api.js';
import { useToast } from '../context/ToastContext.jsx';
import Button from './Button.jsx';
import { IconBarChart, IconCheck, IconArrowRight } from './Icons.jsx';

export default function ReportsAnalytics({
  businessName,
  subscription,
  onOpenUpgrade,
  queues = [],
}) {
  const toast = useToast();
  const [period, setPeriod] = useState('today'); // 'today', 'week', 'month', 'custom'
  const [selectedQueueId, setSelectedQueueId] = useState('all');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().split('T')[0]);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const isFreePlan = subscription?.plan === 'free' || !subscription?.canAccessReports;
  const isPremiumPlan = subscription?.plan === 'premium' || subscription?.advancedAnalytics;

  const loadAnalytics = useCallback(async () => {
    if (isFreePlan) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.append('period', period);
      if (period === 'custom' && startDate && endDate) {
        params.append('startDate', startDate);
        params.append('endDate', endDate);
      }
      if (selectedQueueId && selectedQueueId !== 'all') {
        params.append('queueId', selectedQueueId);
      }

      const res = await api(`/reports/analytics?${params.toString()}`);
      setData(res);
    } catch (err) {
      if (err.code === 'UPGRADE_REQUIRED' || err.status === 403) {
        setError('Reports & Analytics require an active Pro or Premium subscription.');
      } else {
        setError(err.message || 'Failed to load analytics.');
      }
    } finally {
      setLoading(false);
    }
  }, [isFreePlan, period, startDate, endDate, selectedQueueId]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  // Handle CSV Export (Premium only)
  async function handleExportCSV() {
    if (!isPremiumPlan) {
      onOpenUpgrade('CSV and PDF export is available on the Premium plan. Upgrade to download detailed performance logs.');
      return;
    }

    setExporting(true);
    try {
      const params = new URLSearchParams();
      params.append('period', period);
      if (period === 'custom' && startDate && endDate) {
        params.append('startDate', startDate);
        params.append('endDate', endDate);
      }
      if (selectedQueueId && selectedQueueId !== 'all') {
        params.append('queueId', selectedQueueId);
      }

      const token = localStorage.getItem('queueless_token');
      const response = await fetch(`/api/reports/export?${params.toString()}`, {
        headers: {
          Authorization: token ? `Bearer ${token}` : '',
        },
      });

      if (!response.ok) {
        const errJson = await response.json();
        throw new Error(errJson.message || 'Export failed.');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `queueless_report_${period}_${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Report exported', 'CSV analytics report downloaded.');
    } catch (err) {
      toast.error('Export failed', err.message || 'Failed to export CSV report.');
    } finally {
      setExporting(false);
    }
  }

  // Handle PDF / Print Report
  function handlePrintReport() {
    if (!isPremiumPlan) {
      onOpenUpgrade('PDF and formatted printable reports are available on the Premium plan. Upgrade to unlock.');
      return;
    }
    window.print();
  }

  // --- FREE PLAN RESTRICTION VIEW ---
  if (isFreePlan) {
    return (
      <div className="rounded-2xl border border-slate-200/90 bg-white p-8 shadow-card text-center space-y-6">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-indigo-100 bg-indigo-50 text-indigo-600">
          <IconBarChart className="h-7 w-7" />
        </div>
        <div className="max-w-md mx-auto space-y-2">
          <span className="inline-flex rounded-full bg-amber-50 border border-amber-200 px-3 py-0.5 text-[11px] font-bold text-amber-800 uppercase tracking-wider">
            Pro &amp; Premium Feature
          </span>
          <h2 className="text-2xl font-extrabold text-slate-900">
            Unlock Reports &amp; Analytics
          </h2>
          <p className="text-sm text-slate-600">
            Understand your customer traffic, track peak service hours, and analyze queue wait times with real-time analytics.
          </p>
        </div>

        {/* Feature comparison teaser */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-xl mx-auto text-left pt-2">
          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-indigo-900 text-sm">Pro Plan</span>
              <span className="font-mono font-bold text-indigo-600 text-sm">Rs. 999/mo</span>
            </div>
            <ul className="text-xs text-slate-600 space-y-1.5">
              <li className="flex items-center gap-2"><IconCheck className="h-3.5 w-3.5 text-indigo-600 shrink-0" />Daily, weekly &amp; monthly reports</li>
              <li className="flex items-center gap-2"><IconCheck className="h-3.5 w-3.5 text-indigo-600 shrink-0" />Total customers served &amp; rates</li>
              <li className="flex items-center gap-2"><IconCheck className="h-3.5 w-3.5 text-indigo-600 shrink-0" />Average waiting &amp; service durations</li>
              <li className="flex items-center gap-2"><IconCheck className="h-3.5 w-3.5 text-indigo-600 shrink-0" />Peak business operating hours</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-slate-900 text-sm">Premium Plan</span>
              <span className="font-mono font-bold text-slate-900 text-sm">Rs. 1,999/mo</span>
            </div>
            <ul className="text-xs text-slate-600 space-y-1.5">
              <li className="flex items-center gap-2"><IconCheck className="h-3.5 w-3.5 text-indigo-600 shrink-0" />Everything in Pro plan</li>
              <li className="flex items-center gap-2"><IconCheck className="h-3.5 w-3.5 text-indigo-600 shrink-0" />Advanced queue comparisons</li>
              <li className="flex items-center gap-2"><IconCheck className="h-3.5 w-3.5 text-indigo-600 shrink-0" />Customer traffic trend charts</li>
              <li className="flex items-center gap-2"><IconCheck className="h-3.5 w-3.5 text-indigo-600 shrink-0" />Export reports as CSV &amp; PDF</li>
            </ul>
          </div>
        </div>

        <div className="pt-2">
          <Button
            variant="primary"
            size="lg"
            onClick={() => onOpenUpgrade('Upgrade to Pro or Premium to view real-time Reports & Analytics for your business.')}
          >
            <span>Upgrade to Pro to Unlock Analytics</span>
            <IconArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    );
  }

  const summary = data?.summary || {};
  const hourly = data?.hourlyDistribution || [];
  const daily = data?.dailyTrend || [];
  const queuePerf = data?.queuePerformance || [];

  const maxHourlyCount = Math.max(1, ...hourly.map((h) => h.count));
  const maxDailyCount = Math.max(1, ...daily.map((d) => d.total));

  return (
    <div className="space-y-6">
      {/* Header & Controls Toolbar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-black text-slate-900">Reports & Analytics</h2>
              <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 uppercase">
                {subscription?.planName} Plan
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time operational metrics & throughput tracked in Pakistan Standard Time (PKT).
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={loadAnalytics}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
              title="Refresh Analytics"
            >
              <svg className={`h-4 w-4 text-slate-500 ${loading ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span>Refresh</span>
            </button>

            {/* Export CSV Button */}
            <button
              onClick={handleExportCSV}
              disabled={exporting}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                isPremiumPlan
                  ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 shadow-sm'
                  : 'border border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100'
              }`}
              title={isPremiumPlan ? 'Download CSV file' : 'Requires Premium Plan'}
            >
              <svg className="h-4 w-4 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
              {!isPremiumPlan && <span className="text-[10px] bg-amber-200 px-1.5 py-0.2 rounded font-black">PRO</span>}
            </button>

            {/* Print / PDF Button */}
            <button
              onClick={handlePrintReport}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                isPremiumPlan
                  ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 shadow-sm'
                  : 'border border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100'
              }`}
              title={isPremiumPlan ? 'Print or Save as PDF' : 'Requires Premium Plan'}
            >
              <svg className="h-4 w-4 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
              <span>Print / PDF</span>
              {!isPremiumPlan && <span className="text-[10px] bg-amber-200 px-1.5 py-0.2 rounded font-black">PRO</span>}
            </button>
          </div>
        </div>

        {/* Filter Presets & Selectors */}
        <div className="mt-4 flex flex-col md:flex-row md:items-center justify-between gap-3 flex-wrap">
          {/* Period selector */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setPeriod('today')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                period === 'today' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Today
            </button>
            <button
              onClick={() => setPeriod('week')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                period === 'week' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Last 7 Days
            </button>
            <button
              onClick={() => setPeriod('month')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                period === 'month' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Last 30 Days
            </button>
            <button
              onClick={() => {
                if (!isPremiumPlan) {
                  onOpenUpgrade('Custom date range analytics are available on the Premium plan. Upgrade to select custom date ranges.');
                  return;
                }
                setPeriod('custom');
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition flex items-center gap-1 ${
                period === 'custom' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Custom Range</span>
              {!isPremiumPlan && <span className="text-[9px] bg-slate-200 text-slate-600 px-1 rounded font-bold">PREMIUM</span>}
            </button>
          </div>

          {/* Queue selector (Premium allows individual queue filtering) */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Queue:</span>
            <select
              value={selectedQueueId}
              onChange={(e) => {
                if (e.target.value !== 'all' && !isPremiumPlan) {
                  onOpenUpgrade('Queue-wise performance filtering is available on the Premium plan. Upgrade to filter by individual counters.');
                  return;
                }
                setSelectedQueueId(e.target.value);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Queues</option>
              {queues.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name} ({q.prefix}) {!isPremiumPlan ? '★ Premium' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Custom date range picker if custom selected */}
        {period === 'custom' && isPremiumPlan && (
          <div className="mt-4 flex items-center gap-3 border-t border-slate-100 pt-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-600">From:</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-800"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-600">To:</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-800"
              />
            </div>
            <button
              onClick={loadAnalytics}
              className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-bold text-white hover:bg-indigo-700"
            >
              Apply Filter
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* 4 Summary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Served */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Customers Served
            </span>
            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-black text-emerald-700">
              {summary.completionRate || 0}% Served
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900">
              {summary.completedCustomers || 0}
            </span>
            <span className="text-xs text-slate-500">
              / {summary.totalCustomers || 0} total
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            {summary.waitingCustomers || 0} waiting · {summary.skippedCustomers || 0} skipped
          </p>
        </div>

        {/* Card 2: Avg Wait Time */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Avg Waiting Time
            </span>
            <span className="text-base">⏳</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-3xl font-black text-indigo-600">
              {summary.avgWaitTimeMinutes || 0}
            </span>
            <span className="text-sm font-bold text-slate-500">minutes</span>
          </div>
          <p className="text-[11px] text-slate-500">
            From token creation until called by staff
          </p>
        </div>

        {/* Card 3: Avg Service Duration */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Avg Service Duration
            </span>
            <span className="text-base">⏱️</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-3xl font-black text-emerald-600">
              {summary.avgServiceDurationMinutes || 0}
            </span>
            <span className="text-sm font-bold text-slate-500">minutes</span>
          </div>
          <p className="text-[11px] text-slate-500">
            Actual duration counter staff spent per customer
          </p>
        </div>

        {/* Card 4: Peak Business Hour */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Peak Business Hour
            </span>
            <span className="text-base">🔥</span>
          </div>
          <div className="text-base font-black text-slate-900 leading-tight">
            {summary.peakBusinessHour || 'No peak traffic'}
          </div>
          <p className="text-[11px] text-slate-500">
            Busiest time of arrival in Pakistan Time (PKT)
          </p>
        </div>
      </div>

      {/* Charts Grid: Hourly Traffic & Status Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Hourly Traffic Bar Chart */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Peak Hours & Hourly Traffic</h3>
              <p className="text-xs text-slate-500">Customer arrivals across operating hours (PKT)</p>
            </div>
            <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-full">
              Busiest: {summary.peakBusinessHour || 'N/A'}
            </span>
          </div>

          {/* Bar Chart Visualization */}
          <div className="pt-2">
            <div className="h-48 flex items-end gap-2 sm:gap-3 px-2 border-b border-slate-100 pb-2">
              {hourly.map((h) => {
                const heightPercent = Math.max(8, Math.round((h.count / maxHourlyCount) * 100));
                const isPeak = h.count > 0 && h.count === summary.peakCount;
                return (
                  <div key={h.hour} className="flex-1 flex flex-col items-center gap-1 group relative">
                    {/* Tooltip */}
                    <div className="absolute -top-10 opacity-0 group-hover:opacity-100 transition pointer-events-none z-10 bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg whitespace-nowrap shadow-lg">
                      {h.label}: {h.count} tokens ({h.completed} served)
                    </div>

                    <div
                      style={{ height: `${heightPercent}%` }}
                      className={`w-full max-w-[28px] rounded-t-lg transition-all duration-300 ${
                        isPeak
                          ? 'bg-indigo-600 shadow-sm'
                          : h.count > 0
                          ? 'bg-indigo-300 hover:bg-indigo-400'
                          : 'bg-slate-100'
                      }`}
                    />
                    <span className="text-[10px] font-bold text-slate-400 truncate w-full text-center">
                      {h.label.replace(' ', '')}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-slate-500 px-2">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded bg-indigo-600 inline-block" /> Peak Volume Hour
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded bg-indigo-300 inline-block" /> Regular Operating Hours
              </span>
            </div>
          </div>
        </div>

        {/* Status Breakdown Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-extrabold text-slate-900">Token Status Distribution</h3>
            <p className="text-xs text-slate-500">Breakdown of customer tokens in this period</p>
          </div>

          <div className="space-y-3.5 pt-1">
            {/* Completed */}
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Completed
                </span>
                <span>{summary.completedCustomers || 0}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-500"
                  style={{
                    width: `${summary.totalCustomers > 0 ? (summary.completedCustomers / summary.totalCustomers) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>

            {/* Waiting */}
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-500" /> Waiting
                </span>
                <span>{summary.waitingCustomers || 0}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all duration-500"
                  style={{
                    width: `${summary.totalCustomers > 0 ? (summary.waitingCustomers / summary.totalCustomers) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>

            {/* Serving */}
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-indigo-500" /> Serving
                </span>
                <span>{summary.servingCustomers || 0}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-indigo-500 transition-all duration-500"
                  style={{
                    width: `${summary.totalCustomers > 0 ? (summary.servingCustomers / summary.totalCustomers) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>

            {/* Skipped */}
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-rose-500" /> Skipped
                </span>
                <span>{summary.skippedCustomers || 0}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-rose-500 transition-all duration-500"
                  style={{
                    width: `${summary.totalCustomers > 0 ? (summary.skippedCustomers / summary.totalCustomers) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>

            {/* Cancelled */}
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-slate-400" /> Cancelled
                </span>
                <span>{summary.cancelledCustomers || 0}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-slate-400 transition-all duration-500"
                  style={{
                    width: `${summary.totalCustomers > 0 ? (summary.cancelledCustomers / summary.totalCustomers) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Daily Traffic Trends (shown for week/month/custom) */}
      {daily.length > 1 && (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-extrabold text-slate-900">Daily Customer Traffic Trends</h3>
            <p className="text-xs text-slate-500">Day-by-day customer token volume across the selected period</p>
          </div>

          <div className="h-44 flex items-end gap-2 px-2 border-b border-slate-100 pb-2">
            {daily.map((d) => {
              const heightPercent = Math.max(10, Math.round((d.total / maxDailyCount) * 100));
              return (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                  <div className="absolute -top-10 opacity-0 group-hover:opacity-100 transition pointer-events-none z-10 bg-slate-900 text-white text-[10px] font-bold py-1 px-2 rounded-lg whitespace-nowrap shadow-lg">
                    {d.date}: {d.total} total ({d.completed} completed)
                  </div>
                  <div
                    style={{ height: `${heightPercent}%` }}
                    className="w-full max-w-[32px] rounded-t bg-indigo-500 hover:bg-indigo-600 transition"
                  />
                  <span className="text-[10px] font-semibold text-slate-400 truncate w-full text-center">
                    {d.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Queue Performance Comparison Table (Module 5) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">Queue Performance Comparison</h3>
            <p className="text-xs text-slate-500">Side-by-side performance metrics across all business queues</p>
          </div>
          {!isPremiumPlan && (
            <button
              onClick={() => onOpenUpgrade('Upgrade to Premium to export queue performance reports and unlock detailed comparisons.')}
              className="text-xs font-bold text-indigo-600 hover:underline text-left sm:text-right"
            >
              ★ Upgrade to Premium for detailed comparisons & CSV export
            </button>
          )}
        </div>

        {queuePerf.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No queue performance records found for this period.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-3 px-3">Queue Name</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-center">Total Tokens</th>
                  <th className="py-3 px-3 text-center">Served (Rate)</th>
                  <th className="py-3 px-3 text-center">Skipped</th>
                  <th className="py-3 px-3 text-right">Avg Wait Time</th>
                  <th className="py-3 px-3 text-right">Avg Service Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {queuePerf.map((q) => (
                  <tr key={q.id} className="hover:bg-slate-50/60 transition">
                    <td className="py-3.5 px-3 font-extrabold text-slate-900">
                      {q.name} <span className="font-mono text-indigo-600 font-bold">({q.prefix})</span>
                    </td>
                    <td className="py-3.5 px-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          q.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {q.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-center font-bold text-slate-800">
                      {q.totalTokens}
                    </td>
                    <td className="py-3.5 px-3 text-center">
                      <span className="font-bold text-emerald-600">{q.completedTokens}</span>
                      <span className="text-[11px] text-slate-400 ml-1">({q.completionRate}%)</span>
                    </td>
                    <td className="py-3.5 px-3 text-center">
                      <span className="font-bold text-rose-600">{q.skippedTokens}</span>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono font-bold text-slate-700">
                      {q.avgWaitMinutes} min
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono font-bold text-emerald-700">
                      {q.avgServiceMinutes} min
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
