import Container from '../../components/common/Container';
import SectionHeading from '../../components/common/SectionHeading';
import PlanCard from '../../components/public/PlanCard';
import { DEFAULT_PLANS } from '../../data/publicData';
import { useAuth } from '../../hooks/useAuth';

export default function MembershipPage() {
  const { isAuthenticated } = useAuth();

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
        <Container className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch">
          {DEFAULT_PLANS.map((plan) => (
            <PlanCard
              key={plan.slug}
              plan={plan}
              actionTo={
                isAuthenticated
                  ? `/dashboard/membership?plan=${plan.slug}`
                  : `/signup?plan=${plan.slug}`
              }
            />
          ))}
        </Container>
      </section>
    </>
  );
}
