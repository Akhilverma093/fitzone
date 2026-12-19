import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  BadgeCheck,
  Clock,
  Dumbbell,
  Flame,
  Receipt,
  TrendingUp,
  UserCheck,
  Wind,
} from 'lucide-react';
import Container from '../../components/common/Container';
import SectionHeading from '../../components/common/SectionHeading';
import Button from '../../components/ui/Button';
import MediaImage from '../../components/public/MediaImage';
import PlanShowcaseGrid from '../../components/public/PlanShowcaseGrid';
import TrainerCard from '../../components/public/TrainerCard';
import { useActivePlans } from '../../hooks/useActivePlans';
import {
  FACILITIES,
  HERO_MEDIA,
  HOME_STATS,
  SERVICES,
  TESTIMONIALS,
  TRAINERS,
  WHY_CHOOSE_ITEMS,
} from '../../data/publicData';

const WHY_ICONS = {
  clock: Clock,
  award: Award,
  wind: Wind,
  receipt: Receipt,
};

const PROGRAM_ICONS = {
  dumbbell: Dumbbell,
  'user-check': UserCheck,
  flame: Flame,
};

export default function HomePage() {
  const featuredServices = SERVICES.filter((item) => item.featuredOnHome);
  const {
    plans,
    loading: plansLoading,
    error: plansError,
    refetch: refetchPlans,
  } = useActivePlans();

  return (
    <>
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-outline">
        <MediaImage
          src={HERO_MEDIA.homeHero}
          alt="Athlete training in FitZone gym"
          loading="eager"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-surface via-surface/85 to-surface/35" />

        <Container className="relative py-24 md:py-32 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 flex flex-col gap-6">
            <span className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-surface-card border border-outline text-primary font-label text-label-md uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-primary" />
              Premium Performance Club • Bengaluru
            </span>

            <h1 className="font-headline text-display-xl-mobile md:text-display-xl uppercase text-on-surface text-balance">
              BUILD YOUR <span className="text-primary">BODY.</span>
              <br />
              TRANSFORM YOUR <span className="text-primary">LIFE.</span>
            </h1>

            <p className="font-body text-body-lg text-on-surface-muted max-w-xl text-pretty">
              Train on competition-grade strength floors, recover in dedicated mobility zones, and hit measurable goals with certified coaches who track every milestone.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Button to="/signup" variant="primary" size="lg" rightIcon={ArrowRight}>
                JOIN FITZONE
              </Button>
              <Button to="/membership" variant="outline" size="lg">
                EXPLORE PLANS
              </Button>
            </div>

            <div className="grid grid-cols-3 gap-6 pt-6 border-t border-outline max-w-lg">
              {HOME_STATS.map((stat) => (
                <div key={stat.label}>
                  <p
                    className={`font-headline text-headline-md tabular-nums ${
                      stat.highlight ? 'text-primary' : 'text-on-surface'
                    }`}
                  >
                    {stat.value}
                  </p>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </Container>
      </section>

      {/* About FitZone */}
      <section className="py-16 md:py-24 bg-surface-secondary border-b border-outline">
        <Container className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6">
            <MediaImage
              src={HERO_MEDIA.aboutFacility}
              alt="FitZone modern gym interior"
              className="w-full h-80 md:h-96 object-cover rounded-lg border border-outline"
            />
          </div>

          <div className="lg:col-span-6 flex flex-col gap-5">
            <SectionHeading
              title="ENGINEERED FOR"
              highlight="REAL RESULTS"
              subtitle="FitZone was built to replace crowded, uninspired gyms with an athlete-first training environment. From calibrated Eleiko racks to data-backed coaching, every square foot is designed for focus."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="bg-surface-card border border-outline rounded-md p-4 flex items-start gap-3">
                <BadgeCheck className="w-[22px] h-[22px] text-primary shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="font-title text-title-md text-on-surface">
                    Pro-Grade Equipment
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    Competition racks, calibrated plates &amp; ergonomic machines.
                  </p>
                </div>
              </div>

              <div className="bg-surface-card border border-outline rounded-md p-4 flex items-start gap-3">
                <TrendingUp className="w-[22px] h-[22px] text-primary shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="font-title text-title-md text-on-surface">
                    Progress Tracking
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    Body composition scans and structured strength blocks.
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-2">
              <Link
                to="/about"
                className="inline-flex items-center gap-2 font-label text-label-lg text-primary hover:underline"
              >
                <span>Read Our Story</span>
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </Container>
      </section>

      {/* Why Choose Us */}
      <section className="py-16 md:py-24 bg-surface border-b border-outline">
        <Container className="flex flex-col gap-12">
          <SectionHeading
            title="WHY CHOOSE"
            highlight="FITZONE"
            subtitle="Four pillars that keep our members consistent year after year."
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
            {WHY_CHOOSE_ITEMS.map((item) => {
              const Icon = WHY_ICONS[item.iconKey] || Clock;
              return (
                <article
                  key={item.id}
                  className="h-full bg-surface-card border border-outline rounded-md p-6 flex flex-col gap-4 hover:border-outline-strong transition-colors duration-state-change"
                >
                  <span className="w-11 h-11 rounded bg-surface-secondary border border-outline flex items-center justify-center text-primary">
                    <Icon className="w-[22px] h-[22px]" aria-hidden="true" />
                  </span>
                  <h3 className="font-title text-title-lg text-on-surface">
                    {item.title}
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    {item.description}
                  </p>
                </article>
              );
            })}
          </div>
        </Container>
      </section>

      {/* World-Class Facilities */}
      <section className="py-16 md:py-24 bg-surface-secondary border-b border-outline">
        <Container className="flex flex-col gap-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <SectionHeading
              title="WORLD-CLASS"
              highlight="FACILITIES"
              subtitle="Purpose-built training zones tailored for heavy lifting, conditioning, and athletic turf work."
            />
            <Link
              to="/about"
              className="font-label text-label-lg text-primary hover:underline inline-flex items-center gap-1 shrink-0"
            >
              <span>Explore All Zones</span>
              <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {FACILITIES.map((zone) => (
              <article
                key={zone.id}
                className="bg-surface-card border border-outline rounded-md overflow-hidden flex flex-col"
              >
                <MediaImage
                  src={zone.image}
                  alt={zone.alt}
                  className="w-full h-56 object-cover"
                />
                <div className="p-6 flex flex-col gap-2">
                  <h3 className="font-title text-title-lg text-on-surface">
                    {zone.title}
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    {zone.description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </Container>
      </section>

      {/* Training Programs */}
      <section className="py-16 md:py-24 bg-surface border-b border-outline">
        <Container className="flex flex-col gap-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <SectionHeading
              title="TRAINING"
              highlight="PROGRAMS"
              subtitle="Targeted coaching tracks built around strength, fat loss, hypertrophy, and athletic movement."
            />
            <Link
              to="/services"
              className="font-label text-label-lg text-primary hover:underline inline-flex items-center gap-1 shrink-0"
            >
              <span>View All 6 Programs</span>
              <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {featuredServices.map((program) => {
              const Icon = PROGRAM_ICONS[program.iconKey] || Dumbbell;
              return (
                <Link
                  key={program.id}
                  to="/services"
                  className="group bg-surface-card border border-outline rounded-md p-6 flex flex-col gap-4 hover:border-primary transition-colors duration-state-change"
                >
                  <div className="flex items-center justify-between">
                    <Icon className="w-7 h-7 text-primary" aria-hidden="true" />
                    <ArrowUpRight
                      className="w-5 h-5 text-on-surface-muted group-hover:text-primary transition-colors"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="font-title text-title-lg text-on-surface">
                    {program.shortTitle || program.title}
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    {program.shortDescription || program.description}
                  </p>
                </Link>
              );
            })}
          </div>
        </Container>
      </section>

      {/* Featured Trainers */}
      <section className="py-16 md:py-24 bg-surface-secondary border-b border-outline">
        <Container className="flex flex-col gap-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <SectionHeading
              title="MEET OUR"
              highlight="TRAINERS"
              subtitle="Experienced coaches dedicated to helping you lift safer, move better, and stay accountable."
            />
            <Link
              to="/trainers"
              className="font-label text-label-lg text-primary hover:underline inline-flex items-center gap-1 shrink-0"
            >
              <span>All Trainers</span>
              <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
            {TRAINERS.map((trainer) => (
              <TrainerCard key={trainer.id} trainer={trainer} compact />
            ))}
          </div>
        </Container>
      </section>

      {/* Membership Plans Preview */}
      <section className="py-16 md:py-24 bg-surface border-b border-outline">
        <Container className="flex flex-col gap-12">
          <SectionHeading
            align="center"
            title="MEMBERSHIP"
            highlight="PLANS"
            subtitle="Simple, flexible plans with full access to our Bengaluru training floor."
          />

          <PlanShowcaseGrid
            plans={plans}
            loading={plansLoading}
            error={plansError}
            onRetry={refetchPlans}
            compact
            getActionTo={() => '/membership'}
          />
        </Container>
      </section>

      {/* Member Stories */}
      <section className="py-16 md:py-24 bg-surface-secondary border-b border-outline">
        <Container className="flex flex-col gap-12">
          <SectionHeading title="MEMBER" highlight="STORIES" />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {TESTIMONIALS.map((story) => (
              <article
                key={story.id}
                className="bg-surface-card border border-outline rounded-md p-6 flex flex-col justify-between gap-4"
              >
                <p className="font-body text-body-md text-on-surface text-pretty">
                  &ldquo;{story.quote}&rdquo;
                </p>
                <div className="pt-4 border-t border-outline">
                  <p className="font-title text-title-md text-on-surface">
                    {story.author}
                  </p>
                  <p className="font-body text-body-sm text-primary">
                    {story.tenure}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </Container>
      </section>

      {/* Final CTA */}
      <section className="py-20 bg-surface">
        <div className="max-w-5xl mx-auto px-6">
          <div className="bg-surface-card border border-primary/50 rounded-lg p-8 md:p-14 text-center flex flex-col items-center gap-6 shadow-[0_0_32px_rgba(182,255,0,0.08)]">
            <h2 className="font-headline text-display-lg-mobile md:text-display-lg uppercase text-on-surface">
              READY FOR YOUR <span className="text-primary">FIRST SESSION?</span>
            </h2>
            <p className="font-body text-body-lg text-on-surface-muted max-w-xl">
              Lock in your FitZone membership today and get a complimentary 1-on-1 movement &amp; strength assessment.
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Button to="/signup" variant="primary" size="lg">
                Start Membership
              </Button>
              <Button to="/contact" variant="secondary" size="lg">
                Book Free Tour
              </Button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
