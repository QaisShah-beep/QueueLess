import Button from './Button.jsx';
import { IconCheck } from './Icons.jsx';

export default function PricingCard({ name, price, period = '/month', description, features, featured, cta }) {
  return (
    <article
      className={`relative flex flex-col rounded-2xl border bg-white p-7 transition duration-200 hover:-translate-y-1 ${
        featured
          ? 'border-indigo-600 shadow-lift ring-1 ring-indigo-600/15'
          : 'border-slate-200/90 shadow-card hover:border-indigo-200 hover:shadow-lift'
      }`}
    >
      {featured && (
        <span className="absolute -top-3 left-7 rounded-full bg-indigo-600 px-3 py-0.5 text-[11px] font-bold text-white shadow-xs">
          Most popular
        </span>
      )}
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-extrabold text-slate-900">{name}</h3>
      </div>
      <p className="mt-1.5 text-sm text-slate-500 min-h-[2.5rem]">{description}</p>
      <div className="mt-5 flex items-baseline gap-1 border-b border-slate-100 pb-5">
        <span className="font-mono text-3xl font-extrabold text-slate-900 sm:text-4xl">{price}</span>
        <span className="text-sm font-medium text-slate-500">{period}</span>
      </div>
      <ul className="mt-6 flex-1 space-y-3">
        {features.map((f) => (
          <li key={f} className="flex items-start gap-2.5 text-sm text-slate-600">
            <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-indigo-50 text-indigo-600">
              <IconCheck className="h-3 w-3" />
            </span>
            <span>{f}</span>
          </li>
        ))}
      </ul>
      <Button to="/register" variant={featured ? 'primary' : 'secondary'} className="mt-8 w-full">
        {cta}
      </Button>
    </article>
  );
}
