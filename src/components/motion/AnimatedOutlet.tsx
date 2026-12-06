import { AnimatePresence, m } from 'motion/react';
import { Suspense } from 'react';
import { useLocation, useOutlet } from 'react-router-dom';
import { cn } from '../../lib/cn';
import { pageVariants } from '../../lib/motion';
import { Spinner } from '../ui';

export function AnimatedOutlet({ className }: { className?: string }) {
    const location = useLocation();
    const outlet = useOutlet();

    return (
        /* popLayout lifts the leaving page out of the flow, so the next one
           arrives at once while the old one fades out beneath it. */
        <AnimatePresence mode="popLayout" initial={false}>
            <m.div
                key={location.pathname}
                className={cn(className)}
                variants={pageVariants}
                initial="initial"
                animate="animate"
                exit="exit"
            >
                {/* Pages download on first visit (see App.tsx); the header stays put meanwhile */}
                <Suspense
                    fallback={
                        <div className="center page-loading">
                            <Spinner size="lg" />
                        </div>
                    }
                >
                    {outlet}
                </Suspense>
            </m.div>
        </AnimatePresence>
    );
}
