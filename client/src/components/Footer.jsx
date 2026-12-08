import { Link } from 'react-router-dom';
import Logo from './Logo.jsx';

const cols = [
  { title: 'Product', items: [['Features', '/#features'], ['How it works', '/#how-it-works'], ['Pricing', '/#pricing']] },
  { title: 'Company', items: [['About', '/#about'], ['Login', '/login'], ['Register', '/register']] },
];

export default function Footer() {
  return (
    <footer className="border-t border-slate-100 bg-slate-50">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-500">
            Smart queues for clinics, salons, banks and any business where people wait.
          </p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <h3 className="text-sm font-bold text-slate-900">{c.title}</h3>
            <ul className="mt-4 space-y-2.5">
              {c.items.map(([label, to]) => (
                <li key={label}><Link to={to} className="text-sm text-slate-500 transition hover:text-indigo-600">{label}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-slate-200 py-5 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} QueueLess. All rights reserved.
      </div>
    </footer>
  );
}
