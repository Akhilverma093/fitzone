import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Dumbbell,
  Flame,
  TrendingUp,
  UserCheck,
  Zap,
} from 'lucide-react';
import MediaImage from './MediaImage';

const SERVICE_ICONS = {
  dumbbell: Dumbbell,
  'user-check': UserCheck,
  activity: Activity,
  flame: Flame,
  'trending-up': TrendingUp,
  zap: Zap,
};

export default function ServiceCard({ service }) {
  const Icon = SERVICE_ICONS[service.iconKey] || Dumbbell;

  return (
    <article className="bg-surface-card border border-outline rounded-md overflow-hidden flex flex-col hover:border-primary transition-colors duration-state-change">
      <MediaImage
        src={service.image}
        alt={service.title}
        className="w-full h-56 object-cover"
      />
      <div className="p-6 flex-1 flex flex-col justify-between gap-4">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="w-10 h-10 rounded bg-surface-secondary border border-outline flex items-center justify-center text-primary">
              <Icon className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="font-label text-label-md text-on-surface-muted uppercase">
              {service.category}
            </span>
          </div>
          <h2 className="font-title text-title-lg text-on-surface">
            {service.title}
          </h2>
          <p className="font-body text-body-sm text-on-surface-muted">
            {service.description}
          </p>
        </div>
        <Link
          to={service.ctaTo}
          className="inline-flex items-center gap-1.5 font-label text-label-lg text-primary hover:underline self-start"
        >
          <span>{service.ctaLabel}</span>
          <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
