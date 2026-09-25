import React from 'react';
import { useNavigate } from 'react-router';
import { Handshake, Globe2, BarChart3, ShieldCheck } from 'lucide-react';
import { PageShell } from '../components/ui/PageShell';

const Partners: React.FC = () => {
  const navigate = useNavigate();
  const benefits = [
    {
      icon: Globe2,
      title: 'Sports Coverage',
      description: 'Explore how your organization could contribute to useful match-day coverage.',
    },
    {
      icon: BarChart3,
      title: 'Shared Goals',
      description: 'Discuss concrete outcomes and what data could be available for a collaboration.',
    },
    {
      icon: ShieldCheck,
      title: 'Fan-first Approach',
      description: 'Keep transparency and the needs of sports fans at the center of any project.',
    },
  ];

  return (
      <PageShell title="Partner With ScoreHub" subtitle="Build better experiences for sports fans together.">

        <section className="mb-12">
          <p className="text-white leading-relaxed">
            We welcome conversations with leagues, teams, media organizations, data providers, and technology companies about making sports information more useful and accessible.
          </p>
        </section>

        <section className="grid md:grid-cols-3 gap-6 mb-12">
          {benefits.map(({ icon: Icon, title, description }) => (
            <div key={title} className="bg-white/5 border border-white/10 rounded-lg p-6">
              <Icon className="w-8 h-8 text-accent mb-4" />
              <h2 className="text-lg font-semibold text-white mb-2">{title}</h2>
              <p className="text-white text-sm leading-relaxed">{description}</p>
            </div>
          ))}
        </section>

        <section className="bg-gradient-to-r from-accent/10 to-accent-deep/10 border border-accent/20 rounded-2xl p-8">
          <h2 className="text-2xl font-bold text-white mb-4">Let’s explore a partnership</h2>
          <p className="text-white mb-6">
            Tell us about your organization and what you want to build for sports fans. We will review your enquiry.
          </p>
          <button
            type="button"
            onClick={() => navigate('/contact')}
            className="inline-flex items-center px-6 py-3 bg-gradient-to-r from-accent to-accent-deep text-white font-semibold rounded-lg hover:shadow-lg hover:shadow-accent/25 transition-all"
          >
            Contact Partnerships
          </button>
        </section>
      </PageShell>
  );
};

export default Partners;
