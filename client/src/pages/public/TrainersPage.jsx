import Container from '../../components/common/Container';
import SectionHeading from '../../components/common/SectionHeading';
import TrainerCard from '../../components/public/TrainerCard';
import { TRAINERS } from '../../data/publicData';

export default function TrainersPage() {
  return (
    <>
      <section className="py-16 md:py-20 bg-surface-secondary border-b border-outline">
        <Container>
          <SectionHeading
            eyebrow="Coaching Roster"
            title="EXPERT"
            highlight="TRAINERS"
            subtitle="Accredited strength, hypertrophy, and conditioning coaches committed to measurable member progress."
            as="h1"
            size="xl"
          />
        </Container>
      </section>

      <section className="py-16 md:py-24 bg-surface">
        <Container className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 items-stretch">
          {TRAINERS.map((trainer) => (
            <TrainerCard key={trainer.id} trainer={trainer} />
          ))}
        </Container>
      </section>
    </>
  );
}
