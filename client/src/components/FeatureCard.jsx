export default function FeatureCard({ icon, title, children }) {
  return (
    <article className="group rounded-2xl border border-slate-100 bg-white p-7 shadow-card transition duration-300 hover:-translate-y-1 hover:border-indigo-100 hover:shadow-lift">
      <div className="grid h-12 w-12 place-items-center rounded-xl bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white">
        {icon}
      </div>
      <h3 className="mt-5 text-lg font-bold">{title}</h3>
      <p className="mt-2 leading-relaxed text-slate-600">{children}</p>
    </article>
  );
}
