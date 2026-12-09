export default function AuthShell({ title, subtitle, badge, children, footer }) {
  return (
    <section className="relative overflow-hidden bg-[#F8FAFC] px-4 py-12 sm:py-20">
      <div className="pointer-events-none absolute inset-0 bg-dot-grid opacity-55" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-24 left-1/2 h-64 w-[34rem] -translate-x-1/2 rounded-full bg-indigo-100/70 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative mx-auto w-full max-w-md animate-fade-up">
        <div className="text-center">
          {badge && (
            <span className="mb-3 inline-flex rounded-full border border-indigo-200/80 bg-indigo-50 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              {badge}
            </span>
          )}
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
          <p className="mt-2 text-sm text-slate-600">{subtitle}</p>
        </div>

        <div className="mt-7 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-8">
          {children}
        </div>
        {footer && <p className="mt-6 text-center text-sm text-slate-600">{footer}</p>}
      </div>
    </section>
  );
}
