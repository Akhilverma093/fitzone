import Container from '../../components/common/Container';
import SectionHeading from '../../components/common/SectionHeading';

export default function MembershipPage() {
  return (
    <section className="py-16 md:py-24 bg-surface">
      <Container>
        <SectionHeading
          eyebrow="Public Route"
          title="MEMBERSHIP"
          highlight="PLANS"
          subtitle="Membership plans placeholder — scheduled for Phase 3 implementation."
          as="h1"
          size="lg"
        />
      </Container>
    </section>
  );
}
