import SectionHeading from '../components/SectionHeading.jsx';
import FeatureCard from '../components/FeatureCard.jsx';
import {
  IconQrCode,
  IconTicket,
  IconClock,
  IconBell,
  IconBarChart,
  IconUsers,
} from '../components/Icons.jsx';

const features = [
  {
    title: 'Instant QR Check-In',
    text: 'Generate downloadable QR codes for every counter or waiting area. Customers scan and join in seconds without installing any app.',
    icon: <IconQrCode className="h-5 w-5" />,
  },
  {
    title: 'Digital Mobile Tokens',
    text: 'Issue sequential tokens synced to PostgreSQL. Eliminate paper slips, manual guesswork, and crowded front desks.',
    icon: <IconTicket className="h-5 w-5" />,
  },
  {
    title: 'Live MM:SS Countdown',
    text: 'Timestamp-accurate waiting countdowns update every second on mobile and desktop without resetting on page refresh.',
    icon: <IconClock className="h-5 w-5" />,
  },
  {
    title: 'In-App & Desktop Push Alerts',
    text: 'Real-time Socket.IO status updates plus native browser push alerts when a customer’s turn approaches or is called.',
    icon: <IconBell className="h-5 w-5" />,
  },
  {
    title: 'Staff & Branch Permissions',
    text: 'Assign staff members to specific counters and branches with fine-grained permissions for Call Next, Complete, Skip, and Recall.',
    icon: <IconUsers className="h-5 w-5" />,
  },
  {
    title: 'Real-Time Analytics & Exports',
    text: 'Track peak business hours, average waiting time, service duration, and queue comparisons with CSV & PDF exports.',
    icon: <IconBarChart className="h-5 w-5" />,
  },
];

export default function Features() {
  return (
    <section id="features" className="bg-[#F8FAFC] py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHeading
          eyebrow="Capabilities"
          title="Everything a modern queue needs"
          subtitle="Built with real-time precision so customers stay informed and your front-desk team stays calm."
        />
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <FeatureCard key={f.title} icon={f.icon} title={f.title}>
              {f.text}
            </FeatureCard>
          ))}
        </div>
      </div>
    </section>
  );
}
