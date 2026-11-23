import { AnimatePresence, motion } from 'motion/react';
import { useLocation, useOutlet } from 'react-router-dom';
import { cn } from '../../lib/cn';
import { pageVariants } from '../../lib/motion';

export function AnimatedOutlet({ className }: { className?: string }) {
    const location = useLocation();
    const outlet = useOutlet();

    return (
        <AnimatePresence mode="wait" initial={false}>
            <motion.div
                key={location.pathname}
                className={cn(className)}
                variants={pageVariants}
                initial="initial"
                animate="animate"
                exit="exit"
            >
                {outlet}
            </motion.div>
        </AnimatePresence>
    );
}
