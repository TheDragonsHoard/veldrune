import type { Transition, Variants } from 'motion/react';

/**
 * Veldrune's motion standards. This file and tokens.css are the only places
 * durations and easing curves live; motion.test.ts fails if the two drift apart.
 *
 *   fast: feedback, presses and hovers, which must never hold up a click
 *   base: something appearing above or in place on the page
 *   slow: a whole page arriving
 */
export const duration = {
    fast: 0.15,
    base: 0.25,
    slow: 0.3,
} as const;

/** The same curve as --ease-out: quick to start, gentle to settle. */
export const easeOut: [number, number, number, number] = [0.22, 1, 0.36, 1];

/* Pressing and hovering: feedback only, so it stays small and quick. */
export const hoverLift = { y: -1 };
export const press = { scale: 0.97 };
export const pressIcon = { scale: 0.92 };

/** A button's own feedback, short enough to never feel like a wait. */
export const feedbackTransition: Transition = { duration: duration.fast, ease: easeOut };

/** A spinner turns steadily until the wait is over. */
export const spinTransition: Transition = { duration: 0.9, repeat: Infinity, ease: 'linear' };

/** Route transitions: the new page rises in and the old one leaves quickly. */
export const pageVariants: Variants = {
    initial: { opacity: 0, y: 8 },
    animate: {
        opacity: 1,
        y: 0,
        transition: { duration: duration.slow, ease: easeOut },
    },
    exit: {
        opacity: 0,
        y: -6,
        transition: { duration: duration.fast, ease: 'easeIn' },
    },
};

/** Alerts and notices arriving above the page. */
export const feedbackVariants: Variants = {
    initial: { opacity: 0, y: -6 },
    animate: {
        opacity: 1,
        y: 0,
        transition: { duration: duration.base, ease: easeOut },
    },
    exit: {
        opacity: 0,
        y: -4,
        transition: { duration: duration.fast, ease: 'easeIn' },
    },
};

/** A form or section opening in place: a short rise, never a page slide. */
export const disclosureVariants: Variants = {
    initial: { opacity: 0, y: 4 },
    animate: {
        opacity: 1,
        y: 0,
        transition: { duration: duration.base, ease: easeOut },
    },
    exit: {
        opacity: 0,
        y: -4,
        transition: { duration: duration.fast, ease: 'easeIn' },
    },
};

/** A different month or period: the grid changes, the page stays put. */
export const monthVariants: Variants = {
    initial: { opacity: 0, y: 6 },
    animate: {
        opacity: 1,
        y: 0,
        transition: { duration: duration.fast, ease: easeOut },
    },
    exit: {
        opacity: 0,
        y: -6,
        transition: { duration: duration.fast, ease: 'easeIn' },
    },
};

/** Parent for lists that animate their children in sequence. */
export const staggerContainer: Variants = {
    initial: {},
    animate: {
        transition: { staggerChildren: 0.04, delayChildren: 0.03 },
    },
};

/** Child item used inside a staggerContainer. */
export const staggerItem: Variants = {
    initial: { opacity: 0, y: 10 },
    animate: {
        opacity: 1,
        y: 0,
        transition: { duration: duration.base, ease: easeOut },
    },
};

/**
 * A long list (the shopping list, shared lists, the recipe book): each row
 * settles in as it scrolls into view, once, with a short rise. It never fades:
 * a row still fading is text at below-full opacity, which can miss AA.
 */
export const listReveal: Variants = {
    below: { y: 8 },
    settled: {
        y: 0,
        transition: { duration: duration.base, ease: easeOut },
    },
};

/** Rows settle a little before they reach the bottom of the screen. */
export const listRevealViewport = {
    once: true,
    margin: '0px 0px -40px 0px',
};
