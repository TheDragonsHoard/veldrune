import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

interface StackProps extends HTMLAttributes<HTMLDivElement> {
    gap?: 'sm' | 'md' | 'lg' | 'xl';
    children: ReactNode;
}

export function Stack({ gap = 'md', className, children, ...props }: StackProps) {
    return (
        <div className={cn('stack', `stack--${gap}`, className)} {...props}>
            {children}
        </div>
    );
}
