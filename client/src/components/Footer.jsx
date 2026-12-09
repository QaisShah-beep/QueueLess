import { Link } from 'react-router-dom';
import Logo from './Logo.jsx';

const cols = [
  {
    title: 'Product',
    items: [
      ['Features', '/#features'],
      ['How it works', '/#how-it-works'],
      ['Industries', '/#industries'],
      ['Pricing', '/#pricing'],
    ],
  },
  {
    title: 'Platform',
    items: [
      ['Business Login', '/login'],
      ['Create Account', '/register'],
      ['Forgot Password', '/forgot-password'],
      ['Admin Portal', '/admin/login'],
    ],
  },
];

export default function Footer() {
  return (
    <footer className="border-t border-slate-200/80 bg-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.7fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-500">
            Modern digital queue infrastructure for clinics, salons, repair shops, and service counters. Replace waiting rooms with real-time clarity.
          </p>
          <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Real-time Socket.IO &amp; Desktop Push Ready
          </div>
        </div>

        {cols.map((c) => (
          <div key={c.title}>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">{c.title}</h3>
            <ul className="mt-4 space-y-2.5">
              {c.items.map(([label, to]) => (
                <li key={label}>
                  <Link
                    to={to}
                    className="text-sm text-slate-500 transition hover:text-indigo-600"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-slate-100 bg-slate-50/60 py-5">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 text-xs text-slate-500 sm:flex-row sm:px-6">
          <span>© {new Date().getFullYear()} QueueLess. All rights reserved.</span>
          <span>Smart Queue Management System</span>
        </div>
      </div>
    </footer>
  );
}
