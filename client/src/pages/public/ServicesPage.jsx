import Container from '../../components/common/Container';
import SectionHeading from '../../components/common/SectionHeading';
import ServiceCard from '../../components/public/ServiceCard';
import { SERVICES } from '../../data/publicData';

export default function ServicesPage() {
  return (
    <>
      <section className="py-16 md:py-20 bg-surface-secondary border-b border-outline">
        <Container>
          <SectionHeading
            eyebrow="Training Disciplines"
            title="SPECIALIZED"
            highlight="SERVICES"
            subtitle="Six structured training tracks engineered to build strength, shred body fat, and elevate athletic performance."
            as="h1"
            size="xl"
          />
        </Container>
      </section>

      <section className="py-16 md:py-24 bg-surface">
        <Container className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 items-stretch">
          {SERVICES.map((service) => (
            <ServiceCard key={service.id} service={service} />
          ))}
        </Container>
      </section>
    </>
  );
}
