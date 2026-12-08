import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Logo from './Logo.jsx';
import Button from './Button.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const links = [
  { label: 'Home', to: '/#home' },
  { label: 'Features', to: '/#features' },
  { label: 'Pricing', to: '/#pricing' },
  { label: 'About', to: '/#about' },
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
    'rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700';

  const isOwner = user?.role === 'owner';

  return (
    <header className="sticky top-0 z-50 border-b border-slate-100 bg-white/85 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6" aria-label="Main">
        <Logo />

        <div className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <Link key={l.label} to={l.to} className={linkCls}>
              {l.label}
            </Link>
          ))}
        </div>

        <div className="hidden items-center gap-2 md:flex">
          {user ? (
            <>
              <Button
                to={isOwner ? '/dashboard' : '/staff'}
                variant="primary"
                className="text-xs !py-2 !px-3.5"
              >
                {isOwner ? 'Owner Dashboard' : 'Staff Console'}
              </Button>
              <Button to="/account" variant="ghost" className="text-xs !py-2">
                {user.fullName.split(' ')[0]}
              </Button>
              <Button variant="secondary" onClick={handleLogout} className="text-xs !py-2 !px-3">
                Log out
              </Button>
            </>
          ) : (
            <>
              <Button to="/login" variant="ghost">
                Login
              </Button>
              <Button to="/register">Register</Button>
            </>
          )}
        </div>

        <button
          className="grid h-10 w-10 place-items-center rounded-lg text-slate-700 hover:bg-indigo-50 md:hidden"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label="Toggle menu"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
      </nav>

      {open && (
        <div className="border-t border-slate-100 bg-white px-4 pb-4 pt-2 md:hidden">
          <div className="flex flex-col">
            {links.map((l) => (
              <Link key={l.label} to={l.to} onClick={close} className={linkCls}>
                {l.label}
              </Link>
            ))}
          </div>
          <div className="mt-3 flex flex-col gap-2">
            {user ? (
              <>
                <Button
                  to={isOwner ? '/dashboard' : '/staff'}
                  variant="primary"
                  className="w-full text-xs"
                  onClick={close}
                >
                  {isOwner ? 'Owner Dashboard' : 'Staff Console'}
                </Button>
                <div className="flex gap-2">
                  <Button to="/account" variant="secondary" className="flex-1 text-xs" onClick={close}>
                    Account
                  </Button>
                  <Button variant="secondary" className="flex-1 text-xs" onClick={handleLogout}>
                    Log out
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex gap-2">
                <Button to="/login" variant="secondary" className="flex-1 text-xs" onClick={close}>
                  Login
                </Button>
                <Button to="/register" className="flex-1 text-xs" onClick={close}>
                  Register
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
