import { useState, useEffect, useCallback } from 'react';
import { api } from '../api.js';
import Button from './Button.jsx';
import FormField from './FormField.jsx';

const PERM_LABELS = [
  { key: 'canCallNext', label: 'Call Next' },
  { key: 'canComplete', label: 'Complete' },
  { key: 'canSkip', label: 'Skip / Cancel' },
  { key: 'canRecall', label: 'Recall' },
  { key: 'canAddWalkIn', label: 'Add Walk-in' },
  { key: 'canManageStaff', label: 'Manage Staff', proOnly: true },
];

const DEFAULT_PERMS = {
  canCallNext: true,
  canComplete: true,
  canSkip: true,
  canRecall: true,
  canAddWalkIn: true,
  canManageStaff: false,
};

export default function StaffManagement({
  joinCode,
  copiedCode,
  onCopyCode,
  queues = [],
  branches = [],
  subscription,
  onOpenUpgrade,
}) {
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState('all');

  // Add/Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    isActive: true,
    permissions: { ...DEFAULT_PERMS },
    branchIds: [],
    counterAssignments: [], // [{ queueId, counterLabel }]
  });
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  const advancedStaff = Boolean(subscription?.advancedStaffManagement);
  const multiBranch = Boolean(subscription?.multiBranch);
  const defaultBranch = branches.find((b) => b.isDefault) || branches[0];

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.append('search', search.trim());
      if (statusFilter !== 'all') params.append('status', statusFilter);
      if (branchFilter !== 'all') params.append('branchId', branchFilter);

      const res = await api(`/staff?${params.toString()}`);
      setStaffList(res.staff || []);
      setError('');
    } catch (err) {
      setError(err.message || 'Failed to load staff members.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, branchFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadStaff();
    }, 150);
    return () => clearTimeout(t);
  }, [loadStaff]);

  function openAddModal() {
    setEditingMember(null);
    setModalError('');
    setForm({
      fullName: '',
      email: '',
      password: '',
      isActive: true,
      permissions: { ...DEFAULT_PERMS },
      branchIds: defaultBranch ? [defaultBranch.id] : [],
      counterAssignments: [],
    });
    setModalOpen(true);
  }

  function openEditModal(member) {
    setEditingMember(member);
    setModalError('');
    setForm({
      fullName: member.fullName || '',
      email: member.email || '',
      password: '',
      isActive: member.isActive !== false,
      permissions: { ...DEFAULT_PERMS, ...(member.permissions || {}) },
      branchIds:
        member.branches?.length > 0
          ? member.branches.map((b) => b.branchId)
          : defaultBranch
          ? [defaultBranch.id]
          : [],
      counterAssignments:
        member.counters?.map((c) => ({
          queueId: c.queueId,
          counterLabel: c.counterLabel || 'Counter 1',
        })) || [],
    });
    setModalOpen(true);
  }

  function toggleBranch(branchId) {
    if (!multiBranch) {
      onOpenUpgrade?.(
        'Multi-branch staff assignments are available on the Premium plan (Rs. 1,999/month). Upgrade to Premium to assign staff across multiple branches.'
      );
      return;
    }
    setForm((prev) => {
      const exists = prev.branchIds.includes(branchId);
      const nextBranchIds = exists
        ? prev.branchIds.filter((id) => id !== branchId)
        : [...prev.branchIds, branchId];
      return {
        ...prev,
        branchIds: nextBranchIds,
      };
    });
  }

  function toggleCounter(queueId) {
    setForm((prev) => {
      const exists = prev.counterAssignments.some((c) => c.queueId === queueId);
      const nextCounters = exists
        ? prev.counterAssignments.filter((c) => c.queueId !== queueId)
        : [...prev.counterAssignments, { queueId, counterLabel: 'Counter 1' }];
      return { ...prev, counterAssignments: nextCounters };
    });
  }

  function updateCounterLabel(queueId, label) {
    if (!advancedStaff) {
      onOpenUpgrade?.(
        'Assigning custom counter labels is available on Pro (Rs. 999/month) and Premium plans.'
      );
      return;
    }
    setForm((prev) => ({
      ...prev,
      counterAssignments: prev.counterAssignments.map((c) =>
        c.queueId === queueId ? { ...c, counterLabel: label } : c
      ),
    }));
  }

  function togglePermission(key, proOnly) {
    if (proOnly && !advancedStaff) {
      onOpenUpgrade?.(
        'Advanced staff permissions (such as Staff Management access) require Pro or Premium plan.'
      );
      return;
    }
    setForm((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [key]: !prev.permissions[key],
      },
    }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setModalError('');
    setSaving(true);
    try {
      const payload = {
        fullName: form.fullName.trim(),
        isActive: form.isActive,
        permissions: form.permissions,
        branchIds: form.branchIds,
        counterAssignments: form.counterAssignments,
      };

      if (editingMember) {
        await api(`/staff/${editingMember.id}`, {
          method: 'PATCH',
          body: payload,
        });
      } else {
        await api('/staff', {
          method: 'POST',
          body: {
            ...payload,
            email: form.email.trim(),
            password: form.password,
          },
        });
      }
      setModalOpen(false);
      await loadStaff();
    } catch (err) {
      if (err.code === 'UPGRADE_REQUIRED') {
        setModalOpen(false);
        onOpenUpgrade?.(err.message);
      } else {
        setModalError(err.message || 'Failed to save staff member.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(member) {
    try {
      await api(`/staff/${member.id}`, {
        method: 'PATCH',
        body: { isActive: !member.isActive },
      });
      await loadStaff();
    } catch (err) {
      alert(err.message || 'Failed to update staff status.');
    }
  }

  async function handleRemove(member) {
    if (
      !window.confirm(
        `Remove ${member.fullName} (${member.email}) from your staff? Historical token records will be preserved.`
      )
    ) {
      return;
    }
    try {
      await api(`/staff/${member.id}`, { method: 'DELETE' });
      await loadStaff();
    } catch (err) {
      alert(err.message || 'Failed to remove staff member.');
    }
  }

  // Filter queues shown inside the assignment modal based on selected branches
  const availableQueues = queues.filter(
    (q) =>
      form.branchIds.length === 0 ||
      !q.branchId ||
      form.branchIds.includes(q.branchId)
  );

  return (
    <div className="space-y-6">
      {/* Header & Join Code Card */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">Staff Management</h2>
              <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 uppercase">
                {advancedStaff ? 'Advanced Staff Access' : 'Basic Staff Access'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Add staff, control active status, assign counters & branches, and manage permissions.
            </p>
          </div>

          <Button variant="primary" size="md" onClick={openAddModal} className="text-xs shrink-0">
            + Add Staff Member
          </Button>
        </div>

        {/* Join Code Banner (Preserves existing self-registration system) */}
        {joinCode && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-900">
                Staff Self-Registration Business Code
              </span>
              <div className="mt-1 font-mono text-xl font-black tracking-widest text-indigo-700">
                {joinCode}
              </div>
              <p className="mt-0.5 text-[11px] text-indigo-800">
                Staff can also register themselves using this code at /register, or you can add them directly above.
              </p>
            </div>
            <Button variant="secondary" size="md" onClick={onCopyCode} className="text-xs shrink-0">
              {copiedCode ? 'Copied Code!' : 'Copy Code'}
            </Button>
          </div>
        )}

        {/* Plan Capability Banner for Free Plan */}
        {!advancedStaff && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs">
            <div className="text-amber-900">
              <span className="font-bold">Free Plan:</span> Basic staff & queue access on 1 branch.{' '}
              <span className="text-amber-800">
                Upgrade to Pro for custom counter labels, staff activity stats, and advanced permissions.
              </span>
            </div>
            <button
              onClick={() =>
                onOpenUpgrade?.(
                  'Upgrade to Pro (Rs. 999/month) for advanced staff management, counter assignments, and staff activity tracking.'
                )
              }
              className="text-xs font-extrabold text-indigo-600 hover:underline shrink-0 text-left sm:text-right"
            >
              Upgrade Plan →
            </button>
          </div>
        )}

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff by name or email…"
            className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            disabled={!multiBranch && branches.length <= 1}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none disabled:opacity-60"
          >
            <option value="all">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Staff Table */}
        {loading ? (
          <div className="py-10 text-center text-xs text-slate-400">Loading staff members…</div>
        ) : staffList.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-slate-200 rounded-2xl">
            <p className="text-sm font-bold text-slate-700">No staff members found</p>
            <p className="mt-1 text-xs text-slate-500">
              Click &ldquo;+ Add Staff Member&rdquo; or share your business code to onboard your team.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-3 px-3">Staff Member</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Branch & Counters</th>
                  <th className="py-3 px-3">Permissions</th>
                  <th className="py-3 px-3 text-center">Activity</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffList.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-50/60 transition align-top">
                    <td className="py-3.5 px-3">
                      <div className="font-extrabold text-slate-900">{member.fullName}</div>
                      <div className="text-[11px] text-slate-500">{member.email}</div>
                    </td>

                    <td className="py-3.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          member.isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            member.isActive ? 'bg-emerald-500' : 'bg-rose-500'
                          }`}
                        />
                        {member.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 space-y-1.5">
                      <div className="flex flex-wrap gap-1">
                        {member.branches.length > 0 ? (
                          member.branches.map((b) => (
                            <span
                              key={b.branchId}
                              className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700"
                            >
                              {b.name}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-slate-400">No branch</span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {member.counters.length > 0 ? (
                          member.counters.map((c) => (
                            <span
                              key={c.queueId}
                              className="rounded-md bg-indigo-50 border border-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700"
                            >
                              {c.queueName} · {c.counterLabel}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-amber-600 font-semibold">
                            No counters assigned
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-3">
                      <div className="flex flex-wrap gap-1 max-w-[200px]">
                        {PERM_LABELS.filter((p) => member.permissions?.[p.key]).map((p) => (
                          <span
                            key={p.key}
                            className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                          >
                            {p.label}
                          </span>
                        ))}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      {advancedStaff ? (
                        <div>
                          <div className="font-bold text-slate-900">
                            {member.activity?.servedToday || 0} today
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {member.activity?.totalServed || 0} all-time
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={() =>
                            onOpenUpgrade?.(
                              'Staff activity metrics are available on Pro and Premium plans.'
                            )
                          }
                          className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-100"
                        >
                          Pro Feature
                        </button>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        onClick={() => openEditModal(member)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleToggleActive(member)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                          member.isActive
                            ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {member.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        onClick={() => handleRemove(member)}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Staff Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleSubmit}
            className="relative w-full max-w-2xl rounded-3xl border border-slate-100 bg-white p-6 shadow-2xl sm:p-8 max-h-[90vh] overflow-y-auto space-y-5"
          >
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              ✕
            </button>

            <div>
              <h3 className="text-xl font-black text-slate-900">
                {editingMember ? `Edit Staff: ${editingMember.fullName}` : 'Add Staff Member'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure account access, branch & counter assignments, and permitted queue actions.
              </p>
            </div>

            {modalError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {modalError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                id="staffName"
                label="Full Name"
                placeholder="e.g. Ali Raza"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                required
              />

              {!editingMember ? (
                <FormField
                  id="staffEmail"
                  label="Email Address"
                  type="email"
                  placeholder="ali@business.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              ) : (
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Account Status
                  </label>
                  <select
                    value={form.isActive ? 'active' : 'inactive'}
                    onChange={(e) => setForm({ ...form, isActive: e.target.value === 'active' })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="active">Active (Can sign in and serve)</option>
                    <option value="inactive">Inactive (Login disabled)</option>
                  </select>
                </div>
              )}
            </div>

            {!editingMember && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  id="staffPassword"
                  label="Initial Password"
                  type="password"
                  placeholder="At least 8 chars, letter + number"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                />
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Account Status
                  </label>
                  <select
                    value={form.isActive ? 'active' : 'inactive'}
                    onChange={(e) => setForm({ ...form, isActive: e.target.value === 'active' })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
            )}

            {/* Branch Assignment Section */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Branch Assignment
                </span>
                {!multiBranch && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    Multi-branch on Premium
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {branches.map((b) => {
                  const checked = form.branchIds.includes(b.id);
                  return (
                    <button
                      type="button"
                      key={b.id}
                      onClick={() => toggleBranch(b.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        checked
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300'
                      }`}
                    >
                      {b.name} {b.isDefault ? '(Main)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Counter / Queue Assignments Section */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Assigned Counters & Queues
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Staff can access only the queues/counters checked below.
                  </p>
                </div>
                {!advancedStaff && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    Custom Labels on Pro
                  </span>
                )}
              </div>

              {availableQueues.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No queues available in the selected branch yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                  {availableQueues.map((q) => {
                    const assigned = form.counterAssignments.find((c) => c.queueId === q.id);
                    return (
                      <div
                        key={q.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <label className="flex items-center gap-2.5 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={Boolean(assigned)}
                            onChange={() => toggleCounter(q.id)}
                            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>
                            {q.name}{' '}
                            <span className="font-mono text-indigo-600">({q.prefix})</span>
                          </span>
                          {q.branchName && multiBranch && (
                            <span className="text-[10px] font-medium text-slate-400">
                              · {q.branchName}
                            </span>
                          )}
                        </label>

                        {assigned && (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-500">Counter:</span>
                            <input
                              type="text"
                              value={assigned.counterLabel}
                              readOnly={!advancedStaff}
                              onClick={() => {
                                if (!advancedStaff) updateCounterLabel(q.id, assigned.counterLabel);
                              }}
                              onChange={(e) => updateCounterLabel(q.id, e.target.value)}
                              placeholder="Counter 1"
                              className="w-28 rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Permissions Section */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Queue & System Permissions
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {PERM_LABELS.map((p) => {
                  const enabled = Boolean(form.permissions[p.key]);
                  return (
                    <label
                      key={p.key}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer transition ${
                        enabled
                          ? 'border-indigo-300 bg-indigo-50/70 text-indigo-900'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={() => togglePermission(p.key, p.proOnly)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                        />
                        {p.label}
                      </span>
                      {p.proOnly && !advancedStaff && (
                        <span className="rounded bg-amber-100 px-1 text-[9px] font-black text-amber-800">
                          PRO
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>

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
                {saving ? 'Saving…' : editingMember ? 'Save Changes' : 'Add Staff Member'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
