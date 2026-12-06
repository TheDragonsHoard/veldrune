import { m } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { feedbackVariants } from '../../lib/motion';

interface AlertProps {
    tone?: 'error' | 'success' | 'info';
    children: ReactNode;
}

export function Alert({ tone = 'info', children }: AlertProps) {
    return (
        <m.div
            role={tone === 'error' ? 'alert' : 'status'}
            className={cn('alert', `alert--${tone}`)}
            variants={feedbackVariants}
            initial="initial"
            animate="animate"
        >
            {children}
        </m.div>
    );
}
