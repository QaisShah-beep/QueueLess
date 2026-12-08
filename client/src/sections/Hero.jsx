import Button from '../components/Button.jsx';
import { useAuth } from '../context/AuthContext.jsx';

// Deterministic pseudo-QR pattern for the illustration
const cells = Array.from({ length: 49 }, (_, i) => {
  const r = Math.floor(i / 7), c = i % 7;
  const finder = (r < 3 && c < 3) || (r < 3 && c > 3) || (r > 3 && c < 3);
  return finder || (i * 7 + r * 3 + c) % 3 === 0;
});

function TicketCard() {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-indigo-100/60 blur-2xl" aria-hidden="true" />
      <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-lift">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-500">Sunrise Dental Clinic</span>
          <span className="flex items-center gap-2 text-xs font-bold text-indigo-700">
            <span className="live-dot h-2.5 w-2.5 rounded-full bg-indigo-600" /> Live
          </span>
        </div>
        <p className="mt-6 text-sm text-slate-500">Your token</p>
        <p className="text-6xl font-extrabold tracking-tight text-indigo-600">A-042</p>
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full w-3/4 rounded-full bg-indigo-500" />
        </div>
        <div className="mt-3 flex justify-between text-sm">
          <span className="text-slate-500">Now serving <b className="text-slate-900">A-038</b></span>
          <span className="font-semibold text-slate-900">~12 min</span>
        </div>
        <div className="mt-6 flex items-center gap-4 rounded-2xl bg-slate-50 p-4">
          <div className="grid grid-cols-7 gap-[3px] rounded-lg bg-white p-2 shadow-sm" aria-hidden="true">
            {cells.map((on, i) => <span key={i} className={`h-2 w-2 rounded-[2px] ${on ? 'bg-slate-900' : 'bg-transparent'}`} />)}
          </div>
          <p className="text-sm leading-snug text-slate-600">Scan at the door to join the queue. No app needed.</p>
        </div>
      </div>
    </div>
  );
}

export default function Hero() {
  const { user } = useAuth();

  return (
    <section id="home" className="overflow-hidden bg-gradient-to-b from-indigo-50/70 via-white to-white">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-2">
        <div>
          <h1 className="text-4xl font-extrabold leading-[1.1] sm:text-5xl lg:text-6xl">
            Let your customers wait anywhere but in line.
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-slate-600">
            QueueLess turns a QR code into a digital queue. Customers join from their phone, see their turn move in real time, and arrive when it's time.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button
              to={user ? (user.role === 'owner' ? '/dashboard' : '/staff') : '/register'}
              size="lg"
            >
              {user ? 'Open Dashboard' : 'Get Started'}
            </Button>
            <Button to="/#how-it-works" variant="secondary" size="lg">See how it works</Button>
          </div>
          <p className="mt-5 text-sm text-slate-500">Free plan available. No credit card required.</p>
        </div>
        <TicketCard />
      </div>
    </section>
  );
}
