import { useState, useEffect, useCallback } from 'react';
import { api } from '../api.js';
import Button from './Button.jsx';
import FormField from './FormField.jsx';

export default function BranchManagement({
  branches = [],
  subscription,
  onBranchesChanged,
  onSelectBranchFilter,
  onOpenUpgrade,
}) {
  const [branchStats, setBranchStats] = useState([]);
  const [statsLoading, setStatsLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);
  const [form, setForm] = useState({
    name: '',
    code: '',
    address: '',
    phone: '',
    status: 'active',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isPremium = Boolean(subscription?.multiBranch);

  const loadBranchStats = useCallback(async () => {
    if (!isPremium) return;
    setStatsLoading(true);
    try {
      const res = await api('/branches/stats');
      setBranchStats(res.branches || []);
    } catch (err) {
      console.error('Error loading branch stats:', err);
    } finally {
      setStatsLoading(false);
    }
  }, [isPremium]);

  useEffect(() => {
    loadBranchStats();
  }, [loadBranchStats, branches]);

  function openCreateModal() {
    if (!isPremium) {
      onOpenUpgrade?.(
        'Creating multiple branches is available on the Premium plan (Rs. 1,999/month). Upgrade to manage multiple locations and view branch comparisons.'
      );
      return;
    }
    setEditingBranch(null);
    setError('');
    setForm({ name: '', code: '', address: '', phone: '', status: 'active' });
    setModalOpen(true);
  }

  function openEditModal(branch) {
    setEditingBranch(branch);
    setError('');
    setForm({
      name: branch.name || '',
      code: branch.code || '',
      address: branch.address || '',
      phone: branch.phone || '',
      status: branch.status || 'active',
    });
    setModalOpen(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Branch name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (editingBranch) {
        await api(`/branches/${editingBranch.id}`, { method: 'PUT', body: form });
      } else {
        await api('/branches', { method: 'POST', body: form });
      }
      setModalOpen(false);
      await onBranchesChanged?.();
      await loadBranchStats();
    } catch (err) {
      if (err.code === 'UPGRADE_REQUIRED') {
        setModalOpen(false);
        onOpenUpgrade?.(err.message);
      } else {
        setError(err.message || 'Failed to save branch.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleBranchStatus(branch) {
    if (branch.isDefault) {
      alert('Your primary Main Branch cannot be deactivated.');
      return;
    }
    const nextStatus = branch.status === 'active' ? 'inactive' : 'active';
    try {
      await api(`/branches/${branch.id}`, {
        method: 'PUT',
        body: { status: nextStatus },
      });
      await onBranchesChanged?.();
      await loadBranchStats();
    } catch (err) {
      if (err.code === 'UPGRADE_REQUIRED') {
        onOpenUpgrade?.(err.message);
      } else {
        alert(err.message || 'Failed to update branch status.');
      }
    }
  }

  const maxServed = Math.max(1, ...branchStats.map((b) => b.customersServed || 0));

  return (
    <div className="space-y-6">
      {/* Branch Management Header */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">Branch Management</h2>
              <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 uppercase">
                {isPremium ? 'Multi-Branch Enabled' : 'Single Branch'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Organize queues, counters, staff, and live metrics across your business locations.
            </p>
          </div>

          <Button variant="primary" size="md" onClick={openCreateModal} className="text-xs shrink-0">
            + Add New Branch
          </Button>
        </div>

        {/* Upgrade teaser if on Free or Pro */}
        {!isPremium && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="space-y-1">
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-black uppercase text-amber-800">
                Premium Feature
              </span>
              <h3 className="text-sm font-extrabold text-slate-900">
                Expand to Multiple Branches on Premium (Rs. 1,999/month)
              </h3>
              <p className="text-xs text-slate-600">
                Create unlimited branch locations, assign branch-specific queues and staff, switch
                dashboards by branch, and compare branch performance side-by-side.
              </p>
            </div>
            <Button
              variant="primary"
              size="md"
              onClick={() =>
                onOpenUpgrade?.(
                  'Multiple branch management and branch performance comparisons are available on the Premium plan (Rs. 1,999/month).'
                )
              }
              className="text-xs shrink-0"
            >
              Upgrade to Premium →
            </Button>
          </div>
        )}

        {/* Branches Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {branches.map((br) => {
            const lockedAfterDowngrade = !isPremium && !br.isDefault;
            return (
              <div
                key={br.id}
                className={`rounded-2xl border p-5 transition ${
                  lockedAfterDowngrade
                    ? 'border-slate-200 bg-slate-50/70 opacity-85'
                    : 'border-slate-200/90 bg-white shadow-sm hover:border-indigo-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-extrabold text-slate-900 text-base">{br.name}</h3>
                      {br.code && (
                        <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700">
                          {br.code}
                        </span>
                      )}
                      {br.isDefault && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                          Main
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {br.address || 'No street address set'} {br.phone ? `· ${br.phone}` : ''}
                    </p>
                  </div>

                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      br.status === 'active'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {br.status}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs">
                  <div>
                    <div className="text-slate-500">Active Queues</div>
                    <div className="font-black text-indigo-600">{br.activeQueues || 0}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Total Queues</div>
                    <div className="font-black text-slate-900">{br.totalQueues || 0}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Staff Assigned</div>
                    <div className="font-black text-emerald-600">{br.staffCount || 0}</div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <button
                    onClick={() => onSelectBranchFilter?.(br.id)}
                    className="text-xs font-bold text-indigo-600 hover:underline"
                  >
                    View Dashboard Queues →
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openEditModal(br)}
                      disabled={lockedAfterDowngrade}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Edit
                    </button>
                    {!br.isDefault && (
                      <button
                        onClick={() => handleToggleBranchStatus(br)}
                        disabled={lockedAfterDowngrade}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold disabled:opacity-50 ${
                          br.status === 'active'
                            ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {br.status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Premium Branch Performance Comparison */}
      {isPremium && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-base font-extrabold text-slate-900">
              Branch Performance Comparison
            </h3>
            <p className="text-xs text-slate-500">
              Compare customer traffic, active queues, completed visits, and skipped tokens across all branches.
            </p>
          </div>

          {statsLoading ? (
            <div className="py-8 text-center text-xs text-slate-400">Loading branch metrics…</div>
          ) : branchStats.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No branch metrics yet.</div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="py-3 px-3">Branch</th>
                      <th className="py-3 px-3 text-center">Active Queues</th>
                      <th className="py-3 px-3 text-center">Total Customers</th>
                      <th className="py-3 px-3 text-center">Waiting</th>
                      <th className="py-3 px-3 text-center">Customers Served</th>
                      <th className="py-3 px-3 text-center">Completed</th>
                      <th className="py-3 px-3 text-center">Skipped</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {branchStats.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-3 font-extrabold text-slate-900">
                          {b.name}{' '}
                          {b.code && <span className="font-mono text-indigo-600">({b.code})</span>}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-indigo-600">
                          {b.activeQueues}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-slate-800">
                          {b.totalCustomers}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-amber-600">
                          {b.waitingCustomers}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-emerald-700">
                          {b.customersServed}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-emerald-600">
                          {b.completedTokens}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-rose-600">
                          {b.skippedTokens}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Visual Bar Comparison */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="text-xs font-bold text-slate-700">Customers Served by Branch</div>
                {branchStats.map((b) => (
                  <div key={b.id}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-semibold text-slate-700">{b.name}</span>
                      <span className="font-bold text-slate-900">{b.customersServed} served</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 transition-all duration-500"
                        style={{
                          width: `${
                            b.customersServed > 0
                              ? Math.max(8, Math.round((b.customersServed / maxServed) * 100))
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Create / Edit Branch Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleSubmit}
            className="relative w-full max-w-md rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"
            >
              ✕
            </button>

            <h3 className="text-xl font-black text-slate-900">
              {editingBranch ? `Edit ${editingBranch.name}` : 'Create New Branch'}
            </h3>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {error}
              </div>
            )}

            <FormField
              id="branchName"
              label="Branch Name"
              placeholder="e.g. Gulberg Branch"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />

            <div className="grid grid-cols-2 gap-3">
              <FormField
                id="branchCode"
                label="Branch Code"
                placeholder="e.g. GUL"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                maxLength={20}
              />
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-800">Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  disabled={editingBranch?.isDefault}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>

            <FormField
              id="branchPhone"
              label="Phone (Optional)"
              placeholder="042-111-000-111"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />

            <FormField
              id="branchAddress"
              label="Address (Optional)"
              placeholder="Main Boulevard, Gulberg III, Lahore"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setModalOpen(false)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="md" disabled={saving} className="text-xs">
                {saving ? 'Saving…' : editingBranch ? 'Save Changes' : 'Create Branch'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
