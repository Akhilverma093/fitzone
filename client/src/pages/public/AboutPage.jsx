import { Eye, Target } from 'lucide-react';
import Container from '../../components/common/Container';
import SectionHeading from '../../components/common/SectionHeading';
import MediaImage from '../../components/public/MediaImage';
import {
  ABOUT_STATS,
  FACILITIES,
  HERO_MEDIA,
  PHILOSOPHY_PILLARS,
} from '../../data/publicData';

export default function AboutPage() {
  return (
    <>
      {/* Hero Banner */}
      <section className="relative overflow-hidden border-b border-outline">
        <MediaImage
          src={HERO_MEDIA.aboutFacility}
          alt="Inside FitZone Training Facility"
          loading="eager"
          className="absolute inset-0 w-full h-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-surface via-surface/75 to-surface/50" />

        <Container className="relative py-24 md:py-32">
          <p className="font-label text-label-md uppercase tracking-wider text-primary mb-3">
            About FitZone
          </p>
          <h1 className="font-headline text-display-xl-mobile md:text-display-xl uppercase text-on-surface max-w-3xl text-balance">
            BUILT FOR THOSE WHO <span className="text-primary">SHOW UP</span> EVERY DAY
          </h1>
          <p className="font-body text-body-lg text-on-surface-muted max-w-2xl mt-4 text-pretty">
            Since 2021, FitZone has combined competition-grade equipment, evidence-based coaching, and a disciplined community in the heart of Bengaluru.
          </p>
        </Container>
      </section>

      {/* Our Story */}
      <section className="py-16 md:py-24 bg-surface-secondary border-b border-outline">
        <Container className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 flex flex-col gap-5">
            <SectionHeading title="OUR" highlight="STORY" />
            <p className="font-body text-body-lg text-on-surface-muted text-pretty">
              FitZone started with a simple frustration: commercial gyms were either overcrowded with poorly maintained machines or intimidating for newcomers trying to build a sustainable routine.
            </p>
            <p className="font-body text-body-md text-on-surface-muted text-pretty">
              Our founders—former collegiate strength athletes and sports physiotherapists—designed a 18,000 sq. ft. training space where serious lifters and first-time members train side by side with clear programming, clean air, and zero guesswork.
            </p>
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 gap-4">
            <MediaImage
              src={FACILITIES[0].image}
              alt="Strength floor"
              className="w-full h-64 object-cover rounded-md border border-outline"
            />
            <MediaImage
              src={FACILITIES[2].image}
              alt="Functional turf"
              className="w-full h-64 object-cover rounded-md border border-outline"
            />
          </div>
        </Container>
      </section>

      {/* Mission & Vision */}
      <section className="py-16 md:py-24 bg-surface border-b border-outline">
        <Container className="grid grid-cols-1 md:grid-cols-2 gap-8 items-stretch">
          <article className="bg-surface-card border border-outline rounded-md p-8 flex flex-col gap-4">
            <span className="w-12 h-12 rounded bg-surface-secondary border border-outline flex items-center justify-center text-primary">
              <Target className="w-6 h-6" aria-hidden="true" />
            </span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg uppercase text-on-surface">
              Our Mission
            </h2>
            <p className="font-body text-body-md text-on-surface-muted text-pretty">
              To make high-performance strength training, metabolic conditioning, and personalized coaching accessible through transparent memberships and measurable progress tracking.
            </p>
          </article>

          <article className="bg-surface-card border border-outline rounded-md p-8 flex flex-col gap-4">
            <span className="w-12 h-12 rounded bg-surface-secondary border border-outline flex items-center justify-center text-primary">
              <Eye className="w-6 h-6" aria-hidden="true" />
            </span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg uppercase text-on-surface">
              Our Vision
            </h2>
            <p className="font-body text-body-md text-on-surface-muted text-pretty">
              To set the benchmark for modern urban fitness clubs across India—spaces defined by longevity, athletic discipline, and supportive community culture.
            </p>
          </article>
        </Container>
      </section>

      {/* Statistics Section */}
      <section className="py-16 bg-surface-secondary border-b border-outline">
        <Container className="grid grid-cols-2 lg:grid-cols-4 gap-8 text-center">
          {ABOUT_STATS.map((stat) => (
            <div
              key={stat.label}
              className="bg-surface-card border border-outline rounded-md p-6"
            >
              <p
                className={`font-headline text-display-lg tabular-nums ${
                  stat.highlight ? 'text-primary' : 'text-on-surface'
                }`}
              >
                {stat.value}
              </p>
              <p className="font-body text-body-md text-on-surface-muted mt-1">
                {stat.label}
              </p>
            </div>
          ))}
        </Container>
      </section>

      {/* Fitness Philosophy */}
      <section className="py-16 md:py-24 bg-surface">
        <Container className="flex flex-col gap-12">
          <SectionHeading
            title="OUR FITNESS"
            highlight="PHILOSOPHY"
            subtitle="Three training principles guide every program and facility zone at FitZone."
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {PHILOSOPHY_PILLARS.map((pillar) => (
              <article
                key={pillar.id}
                className="bg-surface-card border border-outline rounded-md overflow-hidden flex flex-col"
              >
                <MediaImage
                  src={pillar.image}
                  alt={pillar.alt}
                  className="w-full h-52 object-cover"
                />
                <div className="p-6 flex flex-col gap-2">
                  <h3 className="font-title text-title-lg text-on-surface">
                    {pillar.title}
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    {pillar.description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </Container>
      </section>
    </>
  );
}
