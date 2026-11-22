import { motion } from 'motion/react';
import { easeOut } from '../../lib/motion';
import { cn } from '../../lib/cn';

interface CrestProps {
    className?: string;
}

export function Crest({ className }: CrestProps) {
    return (
        <motion.img
            src="/veldrune-logo.png"
            alt="Veldrune: Intelligent Stewardship"
            className={cn('crest', className)}
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.6, ease: easeOut }}
        />
    );
}
