import SectionHeading from '../components/SectionHeading.jsx';

const steps = [
  { title: 'Create your queue', text: 'Register your business and set up a queue in a few minutes.' },
  { title: 'Display your QR code', text: 'Place it at your entrance or counter where customers can scan it.' },
  { title: 'Customers join and wait anywhere', text: 'They get a digital token and live updates on their phone.' },
  { title: 'Serve in order', text: 'Your staff call the next token and customers arrive as their turn comes up.' },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="bg-slate-50 py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading title="How it works" subtitle="From sign-up to a calmer waiting room in four steps." />
        <ol className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.title} className="relative rounded-2xl border border-slate-100 bg-white p-6 shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-lift">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-indigo-600 text-sm font-bold text-white">{i + 1}</span>
              <h3 className="mt-4 text-lg font-bold">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
