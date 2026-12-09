import Button from '../components/Button.jsx';
import { IconArrowRight } from '../components/Icons.jsx';

export default function About() {
  return (
    <section id="about" className="bg-[#F8FAFC] py-20 sm:py-24">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-8 text-center shadow-card sm:p-14">
          <div
            className="pointer-events-none absolute -top-24 left-1/2 h-48 w-96 -translate-x-1/2 rounded-full bg-indigo-100/70 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative">
            <span className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              Built to give people their time back
            </span>
            <h2 className="mt-5 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Ready to eliminate waiting-room friction?
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-600">
              Create your Free QueueLess workspace in under two minutes, print your counter QR code, and give every visitor a live digital ticket.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button to="/register" size="lg">
                <span>Create Free Account</span>
                <IconArrowRight className="h-4 w-4" />
              </Button>
              <Button to="/login" variant="secondary" size="lg">
                Sign in to Workspace
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
