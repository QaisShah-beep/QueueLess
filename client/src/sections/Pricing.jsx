import SectionHeading from '../components/SectionHeading.jsx';
import PricingCard from '../components/PricingCard.jsx';
import { PLANS } from '../config/plans.js';

const plansList = Object.values(PLANS).map((p) => ({
  name: p.name,
  price: p.price,
  description: p.description,
  featured: p.featured,
  cta: p.id === 'free' ? 'Get Started Free' : `Choose ${p.name}`,
  features: p.features,
}));

export default function Pricing() {
  return (
    <section id="pricing" className="border-t border-slate-200/70 bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHeading
          eyebrow="Transparent PKR Pricing"
          title="Simple plans that scale with your counters"
          subtitle="Start free with instant setup—no credit card required. Upgrade anytime as your daily volume grows."
        />
        <div className="mt-14 grid items-stretch gap-6 md:grid-cols-3">
          {plansList.map((p) => (
            <PricingCard key={p.name} {...p} />
          ))}
        </div>
      </div>
    </section>
  );
}
