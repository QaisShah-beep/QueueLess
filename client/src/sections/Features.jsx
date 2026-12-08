import SectionHeading from '../components/SectionHeading.jsx';
import FeatureCard from '../components/FeatureCard.jsx';

const icon = (d) => (
  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);

const features = [
  {
    title: 'QR-based queues',
    text: 'Print one QR code for your counter or door. Customers scan it with their camera and join instantly, with no app to install.',
    icon: icon(<><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h3M20 17v4" /></>),
  },
  {
    title: 'Digital tokens',
    text: 'Every customer gets a numbered token on their phone. It replaces paper slips and keeps the order fair and clear.',
    icon: icon(<><path d="M3 9a2 2 0 002-2V6a1 1 0 011-1h12a1 1 0 011 1v1a2 2 0 000 4v1a2 2 0 000 4v1a1 1 0 01-1 1H6a1 1 0 01-1-1v-1a2 2 0 00-2-2z" transform="translate(0 1)" /><path d="M9 9h6M9 13h4" /></>),
  },
  {
    title: 'Real-time updates',
    text: 'Customers watch their position and estimated wait change live, so they can step out and come back right on time.',
    icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  },
];

export default function Features() {
  return (
    <section id="features" className="bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading title="Everything a queue needs, nothing it doesn't" subtitle="Simple tools that remove crowding and uncertainty for your customers and your team." />
        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {features.map((f) => <FeatureCard key={f.title} icon={f.icon} title={f.title}>{f.text}</FeatureCard>)}
        </div>
      </div>
    </section>
  );
}
