import { cn } from '../../utils/cn';

export default function Container({ children, className = '', as: Component = 'div' }) {
  return (
    <Component className={cn('max-w-7xl mx-auto px-6 w-full', className)}>
      {children}
    </Component>
  );
}
