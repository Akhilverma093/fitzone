import Container from '../../components/common/Container';
import SectionHeading from '../../components/common/SectionHeading';
import Button from '../../components/ui/Button';

export default function HomePage() {
  return (
    <section className="py-16 md:py-24 bg-surface">
      <Container className="flex flex-col gap-8">
        <SectionHeading
          eyebrow="Phase 2 Foundation"
          title="FITZONE"
          highlight="PLATFORM"
          subtitle="Frontend foundation shell is active. Full Home page sections will be implemented in Phase 3."
          as="h1"
          size="xl"
        />
        <div className="flex flex-wrap items-center gap-4">
          <Button to="/membership" variant="primary" size="lg">
            Explore Plans
          </Button>
          <Button to="/about" variant="secondary" size="lg">
            About FitZone
          </Button>
        </div>
      </Container>
    </section>
  );
}
