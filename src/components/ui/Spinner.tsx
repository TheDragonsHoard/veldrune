import { cn } from '../../lib/cn';

interface SpinnerProps {
    size?: 'sm' | 'md' | 'lg';
    className?: string;
}

export function Spinner({ size = 'md', className }: SpinnerProps) {
    return (
        <span
            role="status"
            aria-label="Loading"
            className={cn('spinner', size !== 'md' && `spinner--${size}`, className)}
        />
    );
}
