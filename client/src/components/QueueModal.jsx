import { useState, useEffect } from 'react';
import FormField from './FormField.jsx';
import Button from './Button.jsx';
import { IconX, IconAlertTriangle } from './Icons.jsx';

export default function QueueModal({
  isOpen,
  onClose,
  onSave,
  initialData,
  branches = [],
  multiBranch = false,
  defaultBranchId = '',
}) {
  const isEdit = Boolean(initialData?.id);
  const [form, setForm] = useState({
    name: '',
    prefix: '',
    avgServiceTime: 5,
    status: 'active',
    description: '',
    branchId: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (initialData) {
      setForm({
        name: initialData.name || '',
        prefix: initialData.prefix || '',
        avgServiceTime: initialData.avgServiceTime || 5,
        status: initialData.status || 'active',
        description: initialData.description || '',
        branchId: initialData.branchId || defaultBranchId || branches[0]?.id || '',
      });
    } else {
      setForm({
        name: '',
        prefix: '',
        avgServiceTime: 5,
        status: 'active',
        description: '',
        branchId: defaultBranchId || branches[0]?.id || '',
      });
    }
    setError('');
  }, [initialData, isOpen, defaultBranchId, branches]);

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => {
      const updated = { ...prev, [name]: value };
      if (name === 'name' && !isEdit && (!prev.prefix || prev.prefix === prev.name.slice(0, 2).toUpperCase())) {
        const suggested = value.trim().slice(0, 2).toUpperCase();
        if (suggested) updated.prefix = suggested;
      }
      return updated;
    });
  };

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Queue name is required.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      await onSave({
        ...form,
        avgServiceTime: parseInt(form.avgServiceTime, 10) || 5,
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save queue.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-modal animate-modal sm:p-7">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close modal"
        >
          <IconX className="h-4 w-4" />
        </button>

        <h2 className="text-xl font-extrabold text-slate-900">
          {isEdit ? 'Edit Queue' : 'Create New Queue'}
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Configure your counter queue so customers can scan a QR code and join digitally.
        </p>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
            <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <FormField
            id="name"
            name="name"
            label="Queue Name"
            placeholder="e.g. General Consultation, Counter 1"
            value={form.name}
            onChange={handleChange}
            required
          />

          <div className="grid grid-cols-2 gap-4">
            <FormField
              id="prefix"
              name="prefix"
              label="Token Prefix"
              placeholder="e.g. A, C, REG"
              value={form.prefix}
              onChange={handleChange}
              hint="Shown on tokens like A-001"
              maxLength={5}
            />

            <FormField
              id="avgServiceTime"
              name="avgServiceTime"
              type="number"
              min="1"
              max="180"
              label="Avg. Time / Person"
              placeholder="5"
              value={form.avgServiceTime}
              onChange={handleChange}
              hint="Minutes (for wait estimate)"
              required
            />
          </div>

          <div>
            <label htmlFor="status" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Queue Status
            </label>
            <select
              id="status"
              name="status"
              value={form.status}
              onChange={handleChange}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-xs transition focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
            >
              <option value="active">Active (Accepting customers)</option>
              <option value="paused">Paused (Temporarily on hold)</option>
              <option value="closed">Closed (No new tokens)</option>
            </select>
          </div>

          {multiBranch && branches.length > 0 && (
            <div>
              <label htmlFor="branchId" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Branch Location
              </label>
              <select
                id="branchId"
                name="branchId"
                value={form.branchId}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-xs transition focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {b.code ? `(${b.code})` : ''} {b.status === 'inactive' ? '— Inactive' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="description" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Description or Instructions (Optional)
            </label>
            <textarea
              id="description"
              name="description"
              rows="3"
              placeholder="Any details customers should see when joining…"
              value={form.description}
              onChange={handleChange}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs transition focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
            />
          </div>

          <div className="mt-6 flex justify-end gap-2.5 pt-2">
            <Button variant="secondary" size="sm" type="button" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={loading}>
              {loading ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Queue'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
