import SectionHeading from '../components/SectionHeading.jsx';
import {
  IconStethoscope,
  IconSparkles,
  IconScissors,
  IconWrench,
  IconGraduationCap,
} from '../components/Icons.jsx';

const industries = [
  {
    name: 'Clinics & Healthcare',
    desc: 'Let patients wait in comfort outside crowded reception rooms and alert them before their consultation.',
    tag: 'Doctor & Lab Counters',
    Icon: IconStethoscope,
  },
  {
    name: 'Salons & Spas',
    desc: 'Keep walk-in appointments organized across stylists while guests browse nearby until their chair is ready.',
    tag: 'Stylist Queues',
    Icon: IconSparkles,
  },
  {
    name: 'Barber Shops',
    desc: 'Eliminate chair confusion on busy weekends with transparent live wait estimates and instant mobile tokens.',
    tag: 'Walk-In Chairs',
    Icon: IconScissors,
  },
  {
    name: 'Repair Shops',
    desc: 'Handle device drop-offs, vehicle servicing, and pickup desks smoothly with counter-specific staff assignments.',
    tag: 'Drop-Off & Pickup',
    Icon: IconWrench,
  },
  {
    name: 'University Offices',
    desc: 'Manage admissions, student affairs, fee counters, and advising desks across multiple campus branches.',
    tag: 'Campus Multi-Branch',
    Icon: IconGraduationCap,
  },
];

export default function Industries() {
  return (
    <section id="industries" className="bg-[#F8FAFC] py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHeading
          eyebrow="Built for Real Businesses"
          title="Trusted workflows for every service counter"
          subtitle="Whether you run a single-chair studio or a multi-branch campus desk, QueueLess adapts to your floor."
        />

        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {industries.map(({ name, desc, tag, Icon }) => (
            <article
              key={name}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs transition duration-200 hover:-translate-y-1 hover:border-indigo-200 hover:shadow-card"
            >
              <div>
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-700 transition group-hover:bg-indigo-600 group-hover:text-white">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">{name}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{desc}</p>
              </div>
              <div className="mt-5 border-t border-slate-100 pt-3">
                <span className="text-[11px] font-semibold text-indigo-600">{tag}</span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
