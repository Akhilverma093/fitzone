import Container from '../../components/common/Container';
import SectionHeading from '../../components/common/SectionHeading';
import PlanShowcaseGrid from '../../components/public/PlanShowcaseGrid';
import { useActivePlans } from '../../hooks/useActivePlans';
import { useAuth } from '../../hooks/useAuth';

export default function MembershipPage() {
  const { isAuthenticated } = useAuth();
  const { plans, loading, error, refetch } = useActivePlans();

  return (
    <>
      <section className="py-16 md:py-20 bg-surface-secondary border-b border-outline text-center">
        <div className="max-w-3xl mx-auto px-6">
          <SectionHeading
            align="center"
            eyebrow="Membership Tiers"
            title="CHOOSE YOUR"
            highlight="MEMBERSHIP"
            subtitle="No joining fees. Instant digital activation. Manage renewals anytime from your member dashboard."
            as="h1"
            size="xl"
          />
        </div>
      </section>

      <section className="py-16 md:py-24 bg-surface">
        <Container>
          <PlanShowcaseGrid
            plans={plans}
            loading={loading}
            error={error}
            onRetry={refetch}
            getActionTo={(plan) =>
              isAuthenticated
                ? `/dashboard/membership?plan=${plan.slug}`
                : `/signup?plan=${plan.slug}`
            }
          />
        </Container>
      </section>
    </>
  );
}
