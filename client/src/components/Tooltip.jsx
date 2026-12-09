export default function Tooltip({ label, children, position = 'top' }) {
  if (!label) return children;
  const posCls =
    position === 'bottom'
      ? 'top-full mt-2 left-1/2 -translate-x-1/2'
      : 'bottom-full mb-2 left-1/2 -translate-x-1/2';

  return (
    <span className="group/tip relative inline-flex items-center">
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg transition duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100 ${posCls}`}
      >
        {label}
      </span>
    </span>
  );
}
