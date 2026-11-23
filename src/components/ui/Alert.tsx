import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

interface AlertProps {
    tone?: 'error' | 'success' | 'info';
    children: ReactNode;
}

export function Alert({ tone = 'info', children }: AlertProps) {
    return (
        <motion.div
            role={tone === 'error' ? 'alert' : 'status'}
            className={cn('alert', `alert--${tone}`)}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
        >
            {children}
        </motion.div>
    );
}
