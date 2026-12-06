/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Variants } from 'motion/react';
import {
    disclosureVariants,
    duration,
    easeOut,
    feedbackVariants,
    hoverLift,
    monthVariants,
    pageVariants,
    press,
    pressIcon,
    rowReveal,
    staggerContainer,
    staggerItem,
} from './motion';


const tokensCss = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');

function tokenMs(name: string): number | null {
    const match = tokensCss.match(new RegExp(`--${name}:\\s*(\\d+)ms`));
    return match ? Number(match[1]) : null;
}

/** The properties a state animates, leaving out its transition settings. */
function animatedProperties(variants: Variants): string[] {
    return Object.values(variants).flatMap((variant) =>
        typeof variant === 'object' && variant !== null
            ? Object.keys(variant).filter((key) => key !== 'transition')
            : [],
    );
}

function timing(variants: Variants, state: 'animate' | 'exit'): number | undefined {
    const target = variants[state];
    if (!target || typeof target !== 'object') return undefined;
    return (target as { transition?: { duration?: number } }).transition?.duration;
}

const fadeVariants = {
    pageVariants,
    feedbackVariants,
    disclosureVariants,
    monthVariants,
};

describe('motion standards', () => {
    it('uses durations that match the CSS tokens', () => {
        expect(tokenMs('duration-fast')).toBe(duration.fast * 1000);
        expect(tokenMs('duration-base')).toBe(duration.base * 1000);
        expect(tokenMs('duration-slow')).toBe(duration.slow * 1000);
    });

    it('turns CSS motion off when the device asks for less', () => {
        const reduced = tokensCss.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/);
        expect(reduced).not.toBeNull();
        for (const name of ['duration-fast', 'duration-base', 'duration-slow', 'duration-reveal']) {
            expect(reduced?.[1]).toContain(`--${name}: 0ms`);
        }
    });

    it('uses the same easing curve as the CSS tokens', () => {
        const match = tokensCss.match(/--ease-out:\s*cubic-bezier\(([^)]+)\)/);
        expect(match).not.toBeNull();
        expect(match?.[1].split(',').map(Number)).toEqual(easeOut);
    });

    it('lets long-list rows settle on their own gentler, slower curve', () => {
        expect(tokenMs('duration-reveal')).toBe(rowReveal.duration * 1000);
        // Slower than a page arriving: the row's short rise is meant to be seen
        expect(tokenMs('duration-reveal')!).toBeGreaterThan(tokenMs('duration-slow')!);
        const match = tokensCss.match(/--ease-reveal:\s*cubic-bezier\(([^)]+)\)/);
        expect(match).not.toBeNull();
        expect(match?.[1].split(',').map(Number)).toEqual(rowReveal.ease);
        // Gentler than the page's ease, which starts at its fastest
        expect(rowReveal.ease[0]).toBeGreaterThan(easeOut[0]);
    });

    it('moves only opacity and transforms, never the layout', () => {
        const all = { ...fadeVariants, staggerContainer, staggerItem };
        for (const [name, variants] of Object.entries(all)) {
            for (const property of animatedProperties(variants)) {
                expect(['opacity', 'x', 'y', 'scale', 'rotate'], `${name} animates ${property}`)
                    .toContain(property);
            }
        }
    });

    it('leaves more quickly than it arrives', () => {
        for (const [name, variants] of Object.entries(fadeVariants)) {
            const enter = timing(variants, 'animate');
            const exit = timing(variants, 'exit');
            expect(typeof enter, name).toBe('number');
            expect(typeof exit, name).toBe('number');
            expect(exit!, name).toBeLessThanOrEqual(enter!);
        }
    });

    it('gives presses and hovers small, quick feedback', () => {
        expect(press.scale).toBeLessThan(1);
        expect(pressIcon.scale).toBeLessThan(1);
        expect(hoverLift.y).toBeLessThan(0);
    });
});
