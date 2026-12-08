import SectionHeading from '../components/SectionHeading.jsx';
import Button from '../components/Button.jsx';

export default function About() {
  return (
    <section id="about" className="bg-slate-50 py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading
          title="Built to give people their time back"
          subtitle="QueueLess started with a simple idea: nobody should stand in a crowded room just to hold their place. We build lightweight queue tools that work for clinics, salons, banks and government offices, and need nothing more than a phone."
        />
        <div className="mt-8 flex justify-center">
          <Button to="/register" size="lg">Create your free account</Button>
        </div>
      </div>
    </section>
  );
}
