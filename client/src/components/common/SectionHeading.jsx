import { cn } from '../../utils/cn';

export default function SectionHeading({
  eyebrow,
  title,
  highlight,
  subtitle,
  align = 'left',
  as: HeadingTag = 'h2',
  size = 'lg',
  className = '',
}) {
  const isCentered = align === 'center';
  const headingSizeClass =
    size === 'xl'
      ? 'text-display-xl-mobile md:text-display-xl'
      : size === 'md'
        ? 'text-headline-lg-mobile md:text-headline-lg'
        : 'text-display-lg-mobile md:text-display-lg';

  return (
    <div
      className={cn(
        'flex flex-col gap-3',
        isCentered && 'items-center text-center mx-auto max-w-2xl',
        className
      )}
    >
      {eyebrow ? (
        <p className="font-label text-label-md uppercase tracking-wider text-primary">
          {eyebrow}
        </p>
      ) : null}

      <HeadingTag
        className={cn(
          'font-headline uppercase text-on-surface text-balance',
          headingSizeClass
        )}
      >
        {title}
        {highlight ? (
          <>
            {' '}
            <span className="text-primary">{highlight}</span>
          </>
        ) : null}
      </HeadingTag>

      {subtitle ? (
        <p className="font-body text-body-md md:text-body-lg text-on-surface-muted max-w-2xl text-pretty">
          {subtitle}
        </p>
      ) : null}
    </div>
  );
}
