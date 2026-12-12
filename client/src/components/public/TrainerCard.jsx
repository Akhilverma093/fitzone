import MediaImage from './MediaImage';
import Button from '../ui/Button';

export default function TrainerCard({ trainer, compact = false }) {
  return (
    <article className="bg-surface-card border border-outline rounded-md overflow-hidden flex flex-col hover:border-primary transition-colors duration-state-change">
      <MediaImage
        src={trainer.image}
        alt={`Coach ${trainer.name}`}
        className={compact ? 'w-full h-72 object-cover object-top' : 'w-full h-80 object-cover object-top'}
      />

      {compact ? (
        <div className="p-5 flex flex-col gap-1">
          <h3 className="font-title text-title-lg text-on-surface">
            {trainer.name}
          </h3>
          <p className="font-label text-label-md text-primary uppercase">
            {trainer.specialty}
          </p>
          <p className="font-body text-body-sm text-on-surface-muted mt-1">
            {trainer.homeExperience}
          </p>
        </div>
      ) : (
        <div className="p-6 flex-1 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-title text-title-lg text-on-surface">
                {trainer.name}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-surface-secondary border border-outline text-primary font-label text-label-md tabular-nums shrink-0">
                {trainer.experience}
              </span>
            </div>
            <p className="font-label text-label-md text-primary uppercase">
              {trainer.specialty}
            </p>
            <p className="font-body text-body-sm text-on-surface-muted">
              {trainer.bio}
            </p>
          </div>
          <Button to="/contact" variant="secondary" size="sm" fullWidth>
            Book Assessment
          </Button>
        </div>
      )}
    </article>
  );
}
