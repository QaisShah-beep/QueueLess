import SectionHeading from '../components/SectionHeading.jsx';
import PricingCard from '../components/PricingCard.jsx';
import { PLANS } from '../config/plans.js';

const plansList = Object.values(PLANS).map((p) => ({
  name: p.name,
  price: p.price,
  description: p.description,
  featured: p.featured,
  cta: p.id === 'free' ? 'Start Free' : `Choose ${p.name}`,
  features: p.features,
}));

export default function Pricing() {
  return (
    <section id="pricing" className="bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading
          title="Simple pricing that scales with you"
          subtitle="Choose the plan that fits your business counters and customer volume."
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
