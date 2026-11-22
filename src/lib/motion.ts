import type { Variants } from 'motion/react';

export const easeOut: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Route transitions: pages rise in and fade out. */
export const pageVariants: Variants = {
    initial: { opacity: 0, y: 12 },
    animate: {
        opacity: 1,
        y: 0,
        transition: { duration: 0.35, ease: easeOut },
    },
    exit: {
        opacity: 0,
        y: -8,
        transition: { duration: 0.2, ease: 'easeIn' },
    },
};

/** Parent for lists that animate their children in sequence. */
export const staggerContainer: Variants = {
    initial: {},
    animate: {
        transition: { staggerChildren: 0.06, delayChildren: 0.05 },
    },
};

/** Child item used inside a staggerContainer. */
export const staggerItem: Variants = {
    initial: { opacity: 0, y: 10 },
    animate: {
        opacity: 1,
        y: 0,
        transition: { duration: 0.3, ease: easeOut },
    },
};
