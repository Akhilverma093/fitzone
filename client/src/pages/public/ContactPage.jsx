import Container from '../../components/common/Container';
import SectionHeading from '../../components/common/SectionHeading';

export default function ContactPage() {
  return (
    <section className="py-16 md:py-24 bg-surface">
      <Container>
        <SectionHeading
          eyebrow="Public Route"
          title="CONTACT"
          highlight="FITZONE"
          subtitle="Contact page placeholder — scheduled for Phase 3 implementation."
          as="h1"
          size="lg"
        />
      </Container>
    </section>
  );
}
