export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <section className="bg-gradient-to-b from-indigo-50/60 to-white px-4 py-12 sm:py-16">
      <div className="mx-auto w-full max-w-md">
        <h1 className="text-center text-3xl font-extrabold">{title}</h1>
        <p className="mt-2 text-center text-slate-600">{subtitle}</p>
        <div className="mt-8 rounded-2xl border border-slate-100 bg-white p-6 shadow-card sm:p-8">{children}</div>
        <p className="mt-6 text-center text-sm text-slate-600">{footer}</p>
      </div>
    </section>
  );
}
