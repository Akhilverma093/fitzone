import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '../../utils/cn';

export default function Input({
  label,
  id,
  type = 'text',
  icon: Icon,
  error,
  helperText,
  className = '',
  inputClassName = '',
  ...props
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const [showPassword, setShowPassword] = useState(false);

  const isPassword = type === 'password';
  const resolvedType = isPassword && showPassword ? 'text' : type;

  return (
    <div className={cn('flex flex-col gap-1.5 w-full', className)}>
      {label ? (
        <label
          htmlFor={inputId}
          className="font-label text-label-md text-on-surface"
        >
          {label}
        </label>
      ) : null}

      <div className="relative flex items-center">
        {Icon ? (
          <Icon
            aria-hidden="true"
            className="w-5 h-5 text-on-surface-muted absolute left-3.5 pointer-events-none"
          />
        ) : null}

        <input
          id={inputId}
          type={resolvedType}
          className={cn(
            'w-full rounded bg-surface-card border border-outline py-3 text-body-md text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors duration-state-change',
            Icon ? 'pl-11' : 'px-4',
            isPassword ? 'pr-12' : Icon ? 'pr-4' : '',
            error && 'border-error focus:border-error focus:ring-error',
            inputClassName
          )}
          {...props}
        />

        {isPassword ? (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-3 text-on-surface-muted hover:text-primary p-1 transition-colors"
          >
            {showPassword ? (
              <EyeOff className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Eye className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      {error ? (
        <p className="font-body text-body-sm text-error">{error}</p>
      ) : helperText ? (
        <p className="font-body text-body-sm text-on-surface-muted">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
