const roles = [
  { value: 'owner', label: 'Business Owner' },
  { value: 'staff', label: 'Staff' },
];

export default function RoleTabs({ value, onChange }) {
  return (
    <div role="tablist" aria-label="Account type" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
      {roles.map((r) => (
        <button
          key={r.value}
          type="button"
          role="tab"
          aria-selected={value === r.value}
          onClick={() => onChange(r.value)}
          className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
            value === r.value ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}
