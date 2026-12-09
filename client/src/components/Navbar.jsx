import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Logo from './Logo.jsx';
import Button from './Button.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { openCommandPalette } from './CommandPalette.jsx';
import { IconMenu, IconX, IconSearch, IconLogOut, IconLayoutDashboard, IconUserPlus } from './Icons.jsx';

const links = [
  { label: 'Features', to: '/#features' },
  { label: 'How it works', to: '/#how-it-works' },
  { label: 'Industries', to: '/#industries' },
  { label: 'Pricing', to: '/#pricing' },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const close = () => setOpen(false);

  const handleLogout = () => {
    logout();
    close();
    navigate('/');
  };

  const linkCls =
    'rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900';

  const isOwner = user?.role === 'owner';

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6" aria-label="Main">
        <div className="flex items-center gap-6">
          <Logo />
          <div className="hidden items-center gap-1 md:flex">
            {links.map((l) => (
              <Link key={l.label} to={l.to} className={linkCls}>
                {l.label}
              </Link>
            ))}
          </div>
        </div>

        <div className="hidden items-center gap-2.5 md:flex">
          <button
            type="button"
            onClick={openCommandPalette}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:border-slate-300 hover:bg-white hover:text-slate-800"
            title="Open quick navigation (Ctrl+K)"
          >
            <IconSearch className="h-3.5 w-3.5 text-slate-400" />
            <span>Quick jump</span>
            <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
              Ctrl K
            </kbd>
          </button>

          {user ? (
            <>
              <Button
                to={isOwner ? '/dashboard' : '/staff'}
                variant="primary"
                size="sm"
              >
                <IconLayoutDashboard className="h-3.5 w-3.5" />
                {isOwner ? 'Owner Dashboard' : 'Staff Console'}
              </Button>
              <Button to="/account" variant="ghost" size="sm">
                {user.fullName.split(' ')[0]}
              </Button>
              <Button variant="secondary" size="sm" onClick={handleLogout}>
                <IconLogOut className="h-3.5 w-3.5" />
                Log out
              </Button>
            </>
          ) : (
            <>
              <Button to="/login" variant="ghost" size="sm">
                Log in
              </Button>
              <Button to="/register" variant="primary" size="sm">
                Get Started
              </Button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={openCommandPalette}
            className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            aria-label="Quick command palette"
          >
            <IconSearch className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label="Toggle navigation menu"
          >
            {open ? <IconX className="h-5 w-5" /> : <IconMenu className="h-5 w-5" />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="border-t border-slate-200/80 bg-white px-4 pb-5 pt-3 shadow-lg md:hidden animate-fade-up">
          <div className="flex flex-col space-y-1">
            {links.map((l) => (
              <Link key={l.label} to={l.to} onClick={close} className={linkCls}>
                {l.label}
              </Link>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4">
            {user ? (
              <>
                <Button
                  to={isOwner ? '/dashboard' : '/staff'}
                  variant="primary"
                  size="sm"
                  className="w-full"
                  onClick={close}
                >
                  {isOwner ? 'Owner Dashboard' : 'Staff Console'}
                </Button>
                <Button to="/account" variant="secondary" size="sm" className="w-full" onClick={close}>
                  Account ({user.fullName.split(' ')[0]})
                </Button>
                <Button variant="ghost" size="sm" onClick={handleLogout} className="w-full">
                  Log out
                </Button>
              </>
            ) : (
              <>
                <Button to="/login" variant="secondary" size="sm" className="w-full" onClick={close}>
                  Log in
                </Button>
                <Button to="/register" variant="primary" size="sm" className="w-full" onClick={close}>
                  <IconUserPlus className="h-3.5 w-3.5" />
                  Get Started Free
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
