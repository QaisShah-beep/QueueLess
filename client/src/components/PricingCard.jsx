import Button from './Button.jsx';

export default function PricingCard({ name, price, period = '/month', description, features, featured, cta }) {
  return (
    <article
      className={`relative flex flex-col rounded-2xl border bg-white p-8 transition duration-300 hover:-translate-y-1 ${
        featured ? 'border-indigo-600 shadow-lift' : 'border-slate-100 shadow-card hover:border-indigo-100 hover:shadow-lift'
      }`}
    >
      {featured && (
        <span className="absolute -top-3 left-8 rounded-full bg-indigo-600 px-3 py-1 text-xs font-bold text-white">Most popular</span>
      )}
      <h3 className="text-xl font-bold">{name}</h3>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
      <p className="mt-6 flex items-baseline gap-1">
        <span className="text-4xl font-extrabold text-slate-900">{price}</span>
        <span className="text-sm text-slate-500">{period}</span>
      </p>
      <ul className="mt-6 flex-1 space-y-3">
        {features.map((f) => (
          <li key={f} className="flex items-start gap-2.5 text-sm text-slate-600">
            <svg viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" fill="currentColor" aria-hidden="true">
              <path fillRule="evenodd" d="M16.7 5.3a1 1 0 010 1.4l-7.5 7.5a1 1 0 01-1.4 0L3.3 9.7a1 1 0 011.4-1.4l3.8 3.8 6.8-6.8a1 1 0 011.4 0z" clipRule="evenodd" />
            </svg>
            {f}
          </li>
        ))}
      </ul>
      <Button to="/register" variant={featured ? 'primary' : 'secondary'} className="mt-8 w-full">{cta}</Button>
    </article>
  );
}
