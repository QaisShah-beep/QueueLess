import SectionHeading from '../components/SectionHeading.jsx';
import { IconQrCode, IconTicket, IconMegaphone } from '../components/Icons.jsx';

const steps = [
  {
    num: '01',
    title: 'Create Queues & Print QR',
    text: 'Sign up in seconds, set up counters for your business, and print or display your unique queue QR code at the entrance.',
    Icon: IconQrCode,
    pill: 'Owner Dashboard',
  },
  {
    num: '02',
    title: 'Customers Scan & Track Live',
    text: 'Visitors scan with their phone camera, receive a digital token, watch a live MM:SS countdown, and enable desktop push alerts.',
    Icon: IconTicket,
    pill: 'Mobile Web View',
  },
  {
    num: '03',
    title: 'Call Next With One Click',
    text: 'Counter staff serve in fair order with Call Next, Complete, Skip, and Recall—automatically updating everyone ahead and behind.',
    Icon: IconMegaphone,
    pill: 'Staff Console',
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="border-y border-slate-200/70 bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHeading
          eyebrow="Workflow"
          title="From crowded lobby to calm in 3 steps"
          subtitle="Zero hardware terminals or app downloads. Everything runs smoothly in any modern browser."
        />

        <div className="relative mt-14 grid gap-6 md:grid-cols-3">
          {/* Subtle connecting line on desktop */}
          <div
            className="pointer-events-none absolute left-16 right-16 top-12 hidden h-px bg-gradient-to-r from-indigo-100 via-indigo-300 to-indigo-100 md:block"
            aria-hidden="true"
          />

          {steps.map(({ num, title, text, Icon, pill }) => (
            <article
              key={num}
              className="group relative flex flex-col rounded-2xl border border-slate-200/80 bg-white p-7 shadow-card transition duration-200 hover:-translate-y-1 hover:border-indigo-200 hover:shadow-lift"
            >
              <div className="flex items-center justify-between">
                <div className="relative z-10 grid h-11 w-11 place-items-center rounded-xl border border-indigo-100 bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white">
                  <Icon className="h-5 w-5" />
                </div>
                <span className="font-mono text-xs font-bold text-slate-400">STEP {num}</span>
              </div>

              <span className="mt-5 inline-flex w-fit rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                {pill}
              </span>
              <h3 className="mt-3 text-lg font-bold text-slate-900">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
