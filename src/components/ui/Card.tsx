import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
    elevated?: boolean;
    children: ReactNode;
}

export function Card({ elevated = false, className, children, ...props }: CardProps) {
    return (
        <div className={cn('card', elevated && 'card--elevated', className)} {...props}>
            {children}
        </div>
    );
}
