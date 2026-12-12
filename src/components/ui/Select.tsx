import type { SelectHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

/**
 * A dropdown, styled like Input. The class the select styles use is supplied
 * here, so a caller passes only what it adds (a width, a filter's class).
 */
export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
    return <select className={cn('input', className)} {...props} />;
}
