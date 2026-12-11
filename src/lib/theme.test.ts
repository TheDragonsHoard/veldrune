import { describe, expect, it } from 'vitest';
import {
    CONTRASTS,
    DEFAULT_CHOICE,
    PALETTES,
    SEMANTIC_ROLES,
    contrastRatio,
    normalizeChoice,
    paletteById,
    themeTokens,
} from './theme';

const MODES = ['light', 'dark'] as const;

function tokensFor(paletteId: string, mode: (typeof MODES)[number], contrast: (typeof CONTRASTS)[number]['id']) {
    return themeTokens(paletteId, mode, contrast);
}

describe('normalizeChoice', () => {
    it('keeps a choice the device or the account stored, and replaces anything unknown', () => {
        expect(normalizeChoice({ mode: 'dark', palette: 'ocean', contrast: 'high' })).toEqual({
            mode: 'dark',
            palette: 'ocean',
            contrast: 'high',
        });
        expect(normalizeChoice({ mode: 'sideways', palette: 'nope', contrast: 'nonsense' })).toEqual(DEFAULT_CHOICE);
        expect(normalizeChoice(null)).toEqual(DEFAULT_CHOICE);
    });
});

describe('palettes', () => {
    it('offers at least ten schemes', () => {
        expect(PALETTES.length).toBeGreaterThanOrEqual(10);
    });

    it('has unique ids and a name for each', () => {
        expect(new Set(PALETTES.map((palette) => palette.id)).size).toBe(PALETTES.length);
        for (const palette of PALETTES) {
            expect(palette.name.length).toBeGreaterThan(0);
            expect(palette.blurb.length).toBeGreaterThan(0);
        }
    });

    it("keeps deep greens as the default and includes lavender", () => {
        expect(PALETTES[0].id).toBe('forest');
        expect(paletteById('forest').name).toBe('Deep Forest');
        expect(PALETTES.some((palette) => palette.id === 'lavender')).toBe(true);
    });

    it('has three contrast levels from soft to high', () => {
        expect(CONTRASTS.map((level) => level.id)).toEqual(['soft', 'standard', 'high']);
    });
});

describe('theme contrast', () => {
    for (const palette of PALETTES) {
        for (const mode of MODES) {
            for (const level of CONTRASTS) {
                it(`${palette.name}, ${mode}, ${level.name}: text meets AA`, () => {
                    const tokens = tokensFor(palette.id, mode, level.id);
                    const backgrounds = [
                        tokens['--color-ground'],
                        tokens['--color-panel'],
                        tokens['--color-well'],
                    ];

                    for (const background of backgrounds) {
                        expect(contrastRatio(tokens['--color-ink'], background)).toBeGreaterThanOrEqual(4.5);
                        expect(contrastRatio(tokens['--color-ink-3'], background)).toBeGreaterThanOrEqual(4.5);
                        expect(contrastRatio(tokens['--color-index'], background)).toBeGreaterThanOrEqual(4.5);
                    }

                    expect(contrastRatio(tokens['--color-on-primary'], tokens['--color-primary'])).toBeGreaterThanOrEqual(4.5);
                    expect(contrastRatio(tokens['--color-on-accent'], tokens['--color-accent'])).toBeGreaterThanOrEqual(4.5);
                    expect(contrastRatio(tokens['--color-focus'], tokens['--color-ground'])).toBeGreaterThanOrEqual(3);
                    expect(contrastRatio(tokens['--color-focus'], tokens['--color-panel'])).toBeGreaterThanOrEqual(3);

                    expect(contrastRatio(tokens['--color-danger'], tokens['--color-danger-bg'])).toBeGreaterThanOrEqual(4.5);
                    expect(contrastRatio(tokens['--color-success'], tokens['--color-success-bg'])).toBeGreaterThanOrEqual(4.5);
                    expect(contrastRatio(tokens['--color-info'], tokens['--color-info-bg'])).toBeGreaterThanOrEqual(4.5);
                });

                if (level.id === 'high') {
                    it(`${palette.name}, ${mode}, high contrast: body text is AAA`, () => {
                        const tokens = tokensFor(palette.id, mode, level.id);
                        expect(contrastRatio(tokens['--color-ink'], tokens['--color-ground'])).toBeGreaterThanOrEqual(7);
                    });
                }
            }
        }
    }
});

describe('the design system roles', () => {
    it('names every role the stylesheets use', () => {
        expect([...SEMANTIC_ROLES]).toEqual([
            'ground',
            'panel',
            'raised',
            'well',
            'rule',
            'rule-strong',
            'index-rule',
            'index',
            'ink',
            'ink-2',
            'ink-3',
        ]);
    });

    for (const palette of PALETTES) {
        for (const mode of MODES) {
            for (const level of CONTRASTS) {
                it(`${palette.name}, ${mode}, ${level.name}: every role is a colour`, () => {
                    const tokens = tokensFor(palette.id, mode, level.id);
                    for (const role of SEMANTIC_ROLES) {
                        expect(tokens[`--color-${role}`], role).toMatch(/^(#[0-9a-f]{6}|rgb)/i);
                    }
                });

                it(`${palette.name}, ${mode}, ${level.name}: all three voices of text meet AA on every layer`, () => {
                    const tokens = tokensFor(palette.id, mode, level.id);
                    const layers = ['ground', 'panel', 'raised', 'well'].map(
                        (role) => tokens[`--color-${role}`],
                    );
                    for (const layer of layers) {
                        for (const role of ['ink', 'ink-2', 'ink-3', 'index']) {
                            expect(
                                contrastRatio(tokens[`--color-${role}`], layer),
                                `${role} on ${layer}`,
                            ).toBeGreaterThanOrEqual(4.5);
                        }
                    }
                });
            }
        }
    }
});

describe('contrast level changes', () => {
    it('keeps the palette when only the contrast changes', () => {
        const soft = tokensFor('lavender', 'light', 'soft');
        const high = tokensFor('lavender', 'light', 'high');
        expect(soft['--color-primary']).toBe(high['--color-primary']);
        expect(soft['--color-ink']).not.toBe(high['--color-ink']);
    });

    it('gives high contrast a pure white or black ground', () => {
        expect(tokensFor('ocean', 'light', 'high')['--color-ground']).toBe('#ffffff');
        expect(tokensFor('ocean', 'dark', 'high')['--color-ground']).toBe('#000000');
    });
});
