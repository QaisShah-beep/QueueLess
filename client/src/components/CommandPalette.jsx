import { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useAdminAuth } from '../context/AdminAuthContext.jsx';
import {
  IconLayoutDashboard,
  IconBuilding,
  IconUsers,
  IconMapPin,
  IconBarChart,
  IconCreditCard,
  IconPlus,
  IconMegaphone,
  IconUserPlus,
  IconSearch,
  IconShield,
  IconRefresh,
  IconArrowRight,
  IconSliders,
} from './Icons.jsx';

export function openCommandPalette() {
  window.dispatchEvent(new CustomEvent('queueless:open-command-palette'));
}

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { admin } = useAdminAuth();

  const isCustomerScreen =
    location.pathname.startsWith('/token/') || location.pathname.startsWith('/queue/');
  const isAdminScreen =
    location.pathname === '/admin' || location.pathname.startsWith('/admin/');

  // Build strict role-scoped action list
  const commands = useMemo(() => {
    if (isCustomerScreen) return [];

    // Isolated Platform Admin Panel commands
    if (isAdminScreen) {
      if (!admin) return [];
      const emitAdmin = (detail) => {
        if (location.pathname !== '/admin') navigate('/admin');
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('queueless:admin-command', { detail }));
        }, 30);
      };
      return [
        {
          id: 'admin-overview',
          label: 'Platform Dashboard',
          group: 'Admin Panel',
          keywords: 'overview stats dashboard kpi',
          Icon: IconLayoutDashboard,
          run: () => emitAdmin({ tab: 'overview' }),
        },
        {
          id: 'admin-businesses',
          label: 'Manage Businesses',
          group: 'Admin Panel',
          keywords: 'accounts suspend reactivate search companies',
          Icon: IconBuilding,
          run: () => emitAdmin({ tab: 'businesses' }),
        },
        {
          id: 'admin-subscriptions',
          label: 'Subscriptions & Plans',
          group: 'Admin Panel',
          keywords: 'free pro premium expiry billing',
          Icon: IconCreditCard,
          run: () => emitAdmin({ tab: 'subscriptions' }),
        },
        {
          id: 'admin-monitoring',
          label: 'Platform Statistics & Trends',
          group: 'Admin Panel',
          keywords: 'monitoring queues tokens activity',
          Icon: IconBarChart,
          run: () => emitAdmin({ tab: 'monitoring' }),
        },
        {
          id: 'admin-refresh',
          label: 'Refresh Platform Data',
          group: 'Quick Actions',
          keywords: 'reload sync database',
          Icon: IconRefresh,
          run: () => emitAdmin({ action: 'refresh' }),
        },
      ];
    }

    // Authenticated Business Owner
    if (user?.role === 'owner') {
      const emitOwner = (detail) => {
        if (location.pathname !== '/dashboard') {
          navigate('/dashboard');
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent('queueless:owner-command', { detail }));
          }, 80);
        } else {
          window.dispatchEvent(new CustomEvent('queueless:owner-command', { detail }));
        }
      };

      return [
        {
          id: 'owner-overview',
          label: 'Overview & Active Queues',
          group: 'Navigation',
          keywords: 'home dashboard stats queues',
          Icon: IconLayoutDashboard,
          run: () => emitOwner({ tab: 'overview' }),
        },
        {
          id: 'owner-new-queue',
          label: 'Create New Queue',
          group: 'Quick Actions',
          keywords: 'add counter prefix qr',
          Icon: IconPlus,
          run: () => emitOwner({ action: 'new-queue' }),
        },
        {
          id: 'owner-staff',
          label: 'Staff Management',
          group: 'Navigation',
          keywords: 'team members permissions counters',
          Icon: IconUsers,
          run: () => emitOwner({ tab: 'staff' }),
        },
        {
          id: 'owner-branches',
          label: 'Branches & Locations',
          group: 'Navigation',
          keywords: 'multi branch locations',
          Icon: IconMapPin,
          run: () => emitOwner({ tab: 'branches' }),
        },
        {
          id: 'owner-analytics',
          label: 'Reports & Analytics',
          group: 'Navigation',
          keywords: 'charts exports csv pdf peak hours',
          Icon: IconBarChart,
          run: () => emitOwner({ tab: 'analytics' }),
        },
        {
          id: 'owner-subscription',
          label: 'Plan & Daily Usage',
          group: 'Navigation',
          keywords: 'free pro premium tokens limit',
          Icon: IconCreditCard,
          run: () => emitOwner({ tab: 'subscription' }),
        },
        {
          id: 'owner-upgrade',
          label: 'Upgrade / Switch Plan',
          group: 'Quick Actions',
          keywords: 'billing pricing plan modal',
          Icon: IconShield,
          run: () => emitOwner({ action: 'upgrade-modal' }),
        },
        {
          id: 'owner-profile',
          label: 'Business Profile Settings',
          group: 'Navigation',
          keywords: 'address hours category',
          Icon: IconBuilding,
          run: () => emitOwner({ tab: 'profile' }),
        },
        {
          id: 'owner-staff-console',
          label: 'Open Staff Queue Console',
          group: 'Workspace',
          keywords: 'call next serve tokens counter',
          Icon: IconMegaphone,
          run: () => navigate('/staff'),
        },
        {
          id: 'owner-account',
          label: 'Account Security & Details',
          group: 'Workspace',
          keywords: 'password user profile',
          Icon: IconSliders,
          run: () => navigate('/account'),
        },
      ];
    }

    // Authenticated Staff Member (strict permission checks)
    if (user?.role === 'staff') {
      const perms = user.permissions || {};
      const items = [
        {
          id: 'staff-console',
          label: 'Staff Queue Console',
          group: 'Workspace',
          keywords: 'queue counter serving waiting tokens',
          Icon: IconMegaphone,
          run: () => navigate('/staff'),
        },
        {
          id: 'staff-account',
          label: 'My Account Settings',
          group: 'Workspace',
          keywords: 'profile details',
          Icon: IconSliders,
          run: () => navigate('/account'),
        },
      ];

      if (perms.canAddWalkIn) {
        items.push({
          id: 'staff-walkin',
          label: 'Add Walk-In Customer',
          group: 'Quick Actions',
          keywords: 'issue token manual customer',
          Icon: IconUserPlus,
          run: () => {
            if (location.pathname !== '/staff') navigate('/staff');
            setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent('queueless:staff-command', { detail: { action: 'walk-in' } })
              );
            }, 60);
          },
        });
      }

      if (perms.canCallNext) {
        items.push({
          id: 'staff-call-next',
          label: 'Call Next Customer',
          group: 'Quick Actions',
          keywords: 'next serve counter',
          Icon: IconArrowRight,
          run: () => {
            if (location.pathname !== '/staff') navigate('/staff');
            setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent('queueless:staff-command', { detail: { action: 'call-next' } })
              );
            }, 60);
          },
        });
      }

      return items;
    }

    // Public Marketing / Auth navigation
    return [
      { id: 'pub-home', label: 'Home', group: 'QueueLess', keywords: 'hero top', Icon: IconLayoutDashboard, run: () => navigate('/') },
      { id: 'pub-features', label: 'Explore Features', group: 'QueueLess', keywords: 'qr tokens live', Icon: IconBarChart, run: () => navigate('/#features') },
      { id: 'pub-how', label: 'How It Works', group: 'QueueLess', keywords: 'steps workflow', Icon: IconArrowRight, run: () => navigate('/#how-it-works') },
      { id: 'pub-industries', label: 'Industries Served', group: 'QueueLess', keywords: 'clinics salons repair university', Icon: IconBuilding, run: () => navigate('/#industries') },
      { id: 'pub-pricing', label: 'Subscription Pricing', group: 'QueueLess', keywords: 'free pro premium pkr', Icon: IconCreditCard, run: () => navigate('/#pricing') },
      { id: 'pub-login', label: 'Sign In', group: 'Account', keywords: 'login owner staff', Icon: IconShield, run: () => navigate('/login') },
      { id: 'pub-register', label: 'Create Free Account', group: 'Account', keywords: 'signup register', Icon: IconUserPlus, run: () => navigate('/register') },
    ];
  }, [isCustomerScreen, isAdminScreen, admin, user, location.pathname, navigate]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        (c.keywords && c.keywords.toLowerCase().includes(q))
    );
  }, [commands, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (isCustomerScreen) return undefined;

    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) setQuery('');
          return next;
        });
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    const handleCustomOpen = () => {
      setQuery('');
      setOpen(true);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('queueless:open-command-palette', handleCustomOpen);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('queueless:open-command-palette', handleCustomOpen);
    };
  }, [isCustomerScreen]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open || commands.length === 0) return null;

  function execute(cmd) {
    setOpen(false);
    setQuery('');
    cmd.run();
  }

  function handleInputKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      execute(filtered[activeIndex]);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-[110] flex items-start justify-center bg-slate-900/40 px-4 pt-[12vh] backdrop-blur-xs"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-modal animate-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
          <IconSearch className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Search pages or quick actions…"
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <kbd className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No matching commands found.
            </div>
          ) : (
            filtered.map((cmd, idx) => {
              const Icon = cmd.Icon;
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => execute(cmd)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition ${
                    isSelected ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`grid h-8 w-8 place-items-center rounded-lg border ${
                        isSelected
                          ? 'border-indigo-200 bg-white text-indigo-600'
                          : 'border-slate-200/80 bg-slate-50 text-slate-500'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-xs font-semibold">{cmd.label}</div>
                      <div className="text-[11px] text-slate-400">{cmd.group}</div>
                    </div>
                  </div>
                  <IconArrowRight
                    className={`h-3.5 w-3.5 transition ${
                      isSelected ? 'translate-x-0.5 text-indigo-600 opacity-100' : 'opacity-0'
                    }`}
                  />
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-400">
          <span>Use ↑↓ to navigate, Enter to run</span>
          <span className="font-medium text-slate-500">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
