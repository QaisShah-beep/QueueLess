import Button from '../components/Button.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  IconArrowRight,
  IconCheck,
  IconClock,
  IconQrCode,
  IconSparkles,
  IconUsers,
} from '../components/Icons.jsx';

const qrPattern = Array.from({ length: 25 }, (_, i) => {
  const r = Math.floor(i / 5);
  const c = i % 5;
  return (r < 2 && c < 2) || (r > 2 && c < 2) || (r < 2 && c > 2) || (r + c) % 2 === 0;
});

function ProductMockup() {
  return (
    <div className="relative mx-auto w-full max-w-xl animate-fade-up">
      {/* Subtle ambient glow */}
      <div
        className="pointer-events-none absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-tr from-indigo-100/70 via-blue-50/60 to-slate-100 blur-2xl"
        aria-hidden="true"
      />

      {/* Desktop SaaS Workspace Mockup */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-lift">
        {/* Browser Chrome */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/90 px-4 py-2.5">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          </div>
          <div className="rounded-md border border-slate-200/80 bg-white px-3 py-0.5 text-[11px] font-medium text-slate-400">
            app.queueless.pk/dashboard
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Live
          </span>
        </div>

        {/* Mockup Content */}
        <div className="grid grid-cols-12 bg-slate-50/50">
          {/* Mini Sidebar */}
          <div className="col-span-4 hidden border-r border-slate-100 bg-white p-3 sm:block">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 mb-2">
              Workspace
            </div>
            <div className="space-y-1">
              {[
                ['Overview & Queues', true],
                ['Staff Console', false],
                ['Analytics', false],
                ['Branches', false],
              ].map(([label, active]) => (
                <div
                  key={label}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                    active ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500'
                  }`}
                >
                  {label}
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/60 p-2.5">
              <div className="text-[10px] font-bold text-indigo-800">Daily Tokens</div>
              <div className="mt-1 font-mono text-xs font-bold text-slate-900">42 / 150</div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-white">
                <div className="h-full w-1/3 rounded-full bg-indigo-600" />
              </div>
            </div>
          </div>

          {/* Main Dashboard Preview */}
          <div className="col-span-12 p-4 sm:col-span-8 space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-slate-200/80 bg-white p-2.5">
                <div className="text-[10px] font-medium text-slate-500">Waiting</div>
                <div className="mt-0.5 font-mono text-lg font-extrabold text-slate-900">14</div>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-2.5">
                <div className="text-[10px] font-medium text-slate-500">Avg Wait</div>
                <div className="mt-0.5 font-mono text-lg font-extrabold text-indigo-600">06m</div>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-2.5">
                <div className="text-[10px] font-medium text-slate-500">Served</div>
                <div className="mt-0.5 font-mono text-lg font-extrabold text-emerald-600">58</div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">Dental Reception</span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  Active
                </span>
              </div>
              <div className="space-y-1.5">
                {[
                  ['A-039', 'Sara Ahmed', 'Serving · Counter 1', 'bg-indigo-50 text-indigo-700'],
                  ['A-040', 'Hamza Tariq', 'Next · ~4 min', 'bg-amber-50 text-amber-700'],
                  ['A-041', 'Zainab Ali', 'Waiting · ~9 min', 'bg-slate-100 text-slate-600'],
                ].map(([tok, name, state, cls]) => (
                  <div
                    key={tok}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900">{tok}</span>
                      <span className="text-slate-600">{name}</span>
                    </div>
                    <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${cls}`}>
                      {state}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Customer Mobile Token Card */}
      <div className="mt-4 sm:mt-0 sm:absolute sm:-bottom-6 sm:-left-6 sm:w-64 rounded-2xl border border-slate-200 bg-white p-4 shadow-lift animate-float-slow">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-slate-500">Customer Phone View</span>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-indigo-700">
            <span className="live-dot h-2 w-2 rounded-full bg-indigo-600" />
            Live
          </span>
        </div>
        <div className="mt-2.5 flex items-baseline justify-between">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Token</div>
            <div className="font-mono text-3xl font-extrabold text-indigo-600">A-042</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Est. Wait</div>
            <div className="font-mono text-xl font-bold text-slate-900 tabular-nums">12:00</div>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2.5 rounded-xl bg-slate-50 p-2">
          <div className="grid grid-cols-5 gap-[2px] rounded bg-white p-1.5 shadow-xs" aria-hidden="true">
            {qrPattern.map((on, i) => (
              <span key={i} className={`h-1.5 w-1.5 rounded-[1px] ${on ? 'bg-slate-900' : 'bg-transparent'}`} />
            ))}
          </div>
          <span className="text-[11px] leading-tight text-slate-600">
            QR check-in · WhatsApp-style desktop push alerts
          </span>
        </div>
      </div>
    </div>
  );
}

export default function Hero() {
  const { user } = useAuth();

  return (
    <section
      id="home"
      className="relative overflow-hidden border-b border-slate-200/70 bg-white"
    >
      {/* Subtle Linear/Vercel Dot Grid & Ambient Top Glow */}
      <div className="pointer-events-none absolute inset-0 bg-dot-grid opacity-60" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-28 left-1/2 h-80 w-[48rem] -translate-x-1/2 rounded-full bg-gradient-to-b from-indigo-100/70 via-blue-50/40 to-transparent blur-3xl"
        aria-hidden="true"
      />

      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200/80 bg-indigo-50/80 px-3.5 py-1 text-xs font-semibold text-indigo-700">
            <IconSparkles className="h-3.5 w-3.5" />
            <span>Smart Queue Management for Modern Businesses</span>
          </div>

          <h1 className="mt-6 text-4xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-5xl lg:text-[3.4rem]">
            Let your customers wait anywhere,{' '}
            <span className="bg-gradient-to-r from-indigo-600 to-blue-600 bg-clip-text text-transparent">
              not in line.
            </span>
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
            QueueLess turns any counter into a live digital queue. Customers scan a QR code, track a live <span className="font-mono font-semibold text-slate-800">MM:SS</span> countdown on their phone, and get alerted right as their turn arrives.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button
              to={user ? (user.role === 'owner' ? '/dashboard' : '/staff') : '/register'}
              size="lg"
            >
              <span>{user ? 'Open Dashboard' : 'Get Started'}</span>
              <IconArrowRight className="h-4 w-4" />
            </Button>
            <Button to="/#features" variant="secondary" size="lg">
              Explore Features
            </Button>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <IconCheck className="h-4 w-4 text-emerald-600" />
              Free plan included
            </span>
            <span className="inline-flex items-center gap-1.5">
              <IconQrCode className="h-4 w-4 text-indigo-600" />
              No app download needed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <IconClock className="h-4 w-4 text-blue-600" />
              2-minute setup
            </span>
            <span className="inline-flex items-center gap-1.5">
              <IconUsers className="h-4 w-4 text-indigo-600" />
              Multi-branch &amp; staff roles
            </span>
          </div>
        </div>

        <div className="lg:col-span-6 lg:pb-6">
          <ProductMockup />
        </div>
      </div>
    </section>
  );
}
