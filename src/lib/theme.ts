/**
 * Themes (Dec 5, 2026).
 *
 * A palette is two colour schemes, light and dark. Each scheme is a small set
 * of base colours; every design token the app uses (surfaces, borders, gold
 * text, charts, shadows) is derived from them here, so a new palette is a dozen
 * values rather than a stylesheet. The chosen palette, light or dark mode and
 * contrast level are applied to <html> as CSS variables; tokens.css carries
 * Veldrune's own scheme so the first paint is right before this runs.
 *
 * Contrast levels: text keeps WCAG AA (4.5:1) at every level. Soft softens
 * borders and tints; High contrast moves text, borders and surfaces to their
 * strongest sensible values. theme.test.ts checks every palette, mode and
 * level against the chosen surfaces.
 */

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedMode = 'light' | 'dark';
export type ContrastId = 'soft' | 'standard' | 'high';

export interface ThemeChoice {
    mode: ThemeMode;
    palette: string;
    contrast: ContrastId;
}

interface Scheme {
    background: string;
    surface: string;
    ink: string;
    muted: string;
    line: string;
    /** Borders and small accents: gold in the forest scheme. */
    accent: string;
    /** The accent when it carries text; dark enough for AA on the background. */
    accentText: string;
    /** Buttons and links. */
    primary: string;
    /** Text on primary. */
    primaryText: string;
}

export interface Palette {
    id: string;
    name: string;
    blurb: string;
    light: Scheme;
    dark: Scheme;
}

export const PALETTES: Palette[] = [
    {
        id: 'forest',
        name: 'Deep Forest',
        blurb: "Veldrune's own: deep greens, antique gold and parchment.",
        light: {
            background: '#f5f0e1',
            surface: '#fbf8ef',
            ink: '#0f2216',
            muted: '#556459',
            line: '#d6cba9',
            accent: '#b8914f',
            accentText: '#785c30',
            primary: '#1f4a33',
            primaryText: '#f5f0e1',
        },
        dark: {
            background: '#0f2216',
            surface: '#163121',
            ink: '#efe8d2',
            muted: '#a7b5a6',
            line: '#2c4d37',
            accent: '#d4ae6b',
            accentText: '#e3c28a',
            primary: '#d4ae6b',
            primaryText: '#0f2216',
        },
    },
    {
        id: 'lavender',
        name: 'Lavender Fields',
        blurb: 'Soft lavender, plum and lilac.',
        light: {
            background: '#f3effa',
            surface: '#fbf9ff',
            ink: '#211a30',
            muted: '#574d68',
            line: '#d9cfe8',
            accent: '#8a6bbf',
            accentText: '#5b3f8a',
            primary: '#4b3573',
            primaryText: '#f7f2ff',
        },
        dark: {
            background: '#171223',
            surface: '#211a30',
            ink: '#ece6f6',
            muted: '#b3a7c4',
            line: '#382c4a',
            accent: '#c9a9ef',
            accentText: '#d9c2f5',
            primary: '#c9a9ef',
            primaryText: '#171223',
        },
    },
    {
        id: 'ocean',
        name: 'Deep Ocean',
        blurb: 'Teal, sea glass and deep water.',
        light: {
            background: '#eaf2f4',
            surface: '#f7fbfc',
            ink: '#0d2630',
            muted: '#48626c',
            line: '#bcd3da',
            accent: '#2f7d8c',
            accentText: '#1f5f6b',
            primary: '#134b5a',
            primaryText: '#eef8fa',
        },
        dark: {
            background: '#0a1e24',
            surface: '#102b33',
            ink: '#e2f1f4',
            muted: '#9db8bf',
            line: '#1f4650',
            accent: '#6fc3d2',
            accentText: '#8fd6e2',
            primary: '#6fc3d2',
            primaryText: '#071a1f',
        },
    },
    {
        id: 'terracotta',
        name: 'Terracotta',
        blurb: 'Warm clay, ochre and sand.',
        light: {
            background: '#f7ede4',
            surface: '#fdf8f2',
            ink: '#2c1a12',
            muted: '#63483c',
            line: '#e0c7b4',
            accent: '#b45f3c',
            accentText: '#8a4527',
            primary: '#7a3b22',
            primaryText: '#fdf2e8',
        },
        dark: {
            background: '#20120c',
            surface: '#2b1a12',
            ink: '#f6e6db',
            muted: '#c0a596',
            line: '#463024',
            accent: '#e09a72',
            accentText: '#efb493',
            primary: '#e09a72',
            primaryText: '#1e110b',
        },
    },
    {
        id: 'rose',
        name: 'Rosewood',
        blurb: 'Dusty rose, wine and blush.',
        light: {
            background: '#f9eef0',
            surface: '#fff8f9',
            ink: '#2d1620',
            muted: '#6b4652',
            line: '#e4c6cd',
            accent: '#b35a72',
            accentText: '#8a3d52',
            primary: '#6e2940',
            primaryText: '#fff3f5',
        },
        dark: {
            background: '#21121a',
            surface: '#2d1a24',
            ink: '#f7e7ec',
            muted: '#c4a3ae',
            line: '#472c37',
            accent: '#e79ab0',
            accentText: '#f0b3c4',
            primary: '#e79ab0',
            primaryText: '#20111a',
        },
    },
    {
        id: 'slate',
        name: 'Slate & Copper',
        blurb: 'Cool grey with warm copper.',
        light: {
            background: '#eef0f2',
            surface: '#f8f9fa',
            ink: '#161b1f',
            muted: '#4b555d',
            line: '#cbd2d7',
            accent: '#a06a3b',
            accentText: '#7a4e28',
            primary: '#2f3e4a',
            primaryText: '#f2f5f7',
        },
        dark: {
            background: '#111619',
            surface: '#182025',
            ink: '#e7ecef',
            muted: '#a4b0b8',
            line: '#2a363d',
            accent: '#d3a06b',
            accentText: '#e4b684',
            primary: '#d3a06b',
            primaryText: '#111619',
        },
    },
    {
        id: 'plum',
        name: 'Midnight Plum',
        blurb: 'Deep plum and orchid.',
        light: {
            background: '#f4edf5',
            surface: '#fcf8fd',
            ink: '#241528',
            muted: '#5c4a61',
            line: '#ddcbdf',
            accent: '#9a5a9e',
            accentText: '#743a78',
            primary: '#4d2451',
            primaryText: '#fbf3fc',
        },
        dark: {
            background: '#1a101d',
            surface: '#241729',
            ink: '#f0e6f3',
            muted: '#bda6c6',
            line: '#3c2843',
            accent: '#d19bd6',
            accentText: '#e0b5e4',
            primary: '#d19bd6',
            primaryText: '#1a101d',
        },
    },
    {
        id: 'sage',
        name: 'Sage Garden',
        blurb: 'Muted sage and olive gold.',
        light: {
            background: '#eff2ea',
            surface: '#f9faf6',
            ink: '#1b241a',
            muted: '#4f5c4a',
            line: '#cfd8c6',
            accent: '#8a7d3f',
            accentText: '#655b26',
            primary: '#3c5232',
            primaryText: '#f4f7ef',
        },
        dark: {
            background: '#141a12',
            surface: '#1d261a',
            ink: '#e8eedf',
            muted: '#a9b6a0',
            line: '#2f3d29',
            accent: '#cbbd7a',
            accentText: '#ddd196',
            primary: '#cbbd7a',
            primaryText: '#141a12',
        },
    },
    {
        id: 'sand',
        name: 'Desert Sand',
        blurb: 'Sun-warmed sand and amber.',
        light: {
            background: '#f7f0e2',
            surface: '#fdf9f0',
            ink: '#2a2113',
            muted: '#5e5342',
            line: '#e2d3b7',
            accent: '#c2862f',
            accentText: '#7d520f',
            primary: '#6b4a1f',
            primaryText: '#fdf7ea',
        },
        dark: {
            background: '#1e1810',
            surface: '#292217',
            ink: '#f4ead8',
            muted: '#c3b39a',
            line: '#413728',
            accent: '#e0ac5c',
            accentText: '#ecc37f',
            primary: '#e0ac5c',
            primaryText: '#1d170f',
        },
    },
    {
        id: 'coastal',
        name: 'Coastal',
        blurb: 'Sea blue-grey with coral shells.',
        light: {
            background: '#e9f1f3',
            surface: '#f6fbfc',
            ink: '#102a30',
            muted: '#43606a',
            line: '#c3d6da',
            accent: '#b05a45',
            accentText: '#8a3f2e',
            primary: '#1d5460',
            primaryText: '#eff9fa',
        },
        dark: {
            background: '#0b1d22',
            surface: '#12282e',
            ink: '#e3f0f2',
            muted: '#a1bcc1',
            line: '#24444a',
            accent: '#e79a82',
            accentText: '#f2b29c',
            primary: '#e79a82',
            primaryText: '#0a1b20',
        },
    },
    {
        id: 'ember',
        name: 'Ember',
        blurb: 'Charcoal, smoke and burnt orange.',
        light: {
            background: '#f7ece7',
            surface: '#fdf6f2',
            ink: '#2b1610',
            muted: '#654638',
            line: '#e2c8ba',
            accent: '#b5522c',
            accentText: '#8a3718',
            primary: '#6d2d16',
            primaryText: '#fdf1ea',
        },
        dark: {
            background: '#1f110b',
            surface: '#2a1810',
            ink: '#f7e8e1',
            muted: '#c5a597',
            line: '#452b20',
            accent: '#e89266',
            accentText: '#f2ab84',
            primary: '#e89266',
            primaryText: '#1e100a',
        },
    },
    {
        id: 'ink',
        name: 'Ink & Bone',
        blurb: 'Near-black and bone, with steel blue.',
        light: {
            background: '#f4f4f3',
            surface: '#fbfbfa',
            ink: '#121212',
            muted: '#525252',
            line: '#d4d4d0',
            accent: '#4a5f7a',
            accentText: '#35485f',
            primary: '#1f2933',
            primaryText: '#f7f7f5',
        },
        dark: {
            background: '#121212',
            surface: '#1b1b1b',
            ink: '#f2f2f0',
            muted: '#b4b4b0',
            line: '#383838',
            accent: '#93b4d8',
            accentText: '#aecbe9',
            primary: '#93b4d8',
            primaryText: '#121212',
        },
    },
];

export const CONTRASTS: { id: ContrastId; name: string; blurb: string }[] = [
    { id: 'soft', name: 'Soft', blurb: 'Gentler borders and tints; text still meets AA.' },
    { id: 'standard', name: 'Standard', blurb: "Veldrune's usual balance." },
    { id: 'high', name: 'High contrast', blurb: 'Stronger text, borders and surfaces.' },
];

export const DEFAULT_CHOICE: ThemeChoice = { mode: 'system', palette: 'forest', contrast: 'standard' };
export const STORAGE_KEY = 'veldrune-theme';

export function paletteById(id: string): Palette {
    return PALETTES.find((palette) => palette.id === id) ?? PALETTES[0];
}

function hexToRgb(hex: string): [number, number, number] {
    const value = hex.replace('#', '');
    const full =
        value.length === 3
            ? value
                  .split('')
                  .map((part) => part + part)
                  .join('')
            : value;
    return [
        parseInt(full.slice(0, 2), 16),
        parseInt(full.slice(2, 4), 16),
        parseInt(full.slice(4, 6), 16),
    ];
}

function toHex([r, g, b]: [number, number, number]): string {
    const part = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');
    return `#${part(r)}${part(g)}${part(b)}`;
}

/** A colour `amount` of the way from `from` to `to` (0 to 1). */
export function mix(from: string, to: string, amount: number): string {
    const a = hexToRgb(from);
    const b = hexToRgb(to);
    return toHex([a[0] + (b[0] - a[0]) * amount, a[1] + (b[1] - a[1]) * amount, a[2] + (b[2] - a[2]) * amount]);
}

function rgba(hex: string, alpha: number): string {
    const [r, g, b] = hexToRgb(hex);
    return `rgb(${r} ${g} ${b} / ${alpha})`;
}

/** WCAG contrast ratio between two hex colours, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
    const luminance = (hex: string) => {
        const [r, g, b] = hexToRgb(hex).map((value) => {
            const channel = value / 255;
            return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
}

/** The scheme after the chosen contrast level has had its say. */
function withContrast(scheme: Scheme, mode: ResolvedMode, contrast: ContrastId): Scheme {
    if (contrast === 'soft') {
        return {
            ...scheme,
            line: mix(scheme.line, scheme.background, 0.35),
            accent: mix(scheme.accent, scheme.background, 0.12),
        };
    }
    if (contrast === 'high') {
        return mode === 'light'
            ? {
                  ...scheme,
                  background: '#ffffff',
                  surface: '#ffffff',
                  ink: '#000000',
                  muted: '#333333',
                  line: '#767676',
              }
            : {
                  ...scheme,
                  background: '#000000',
                  surface: '#0a0a0a',
                  ink: '#ffffff',
                  muted: '#cccccc',
                  line: '#8a8a8a',
              };
    }
    return scheme;
}

/** The colour roles the design system names, which must always be present. */
export const SEMANTIC_ROLES = [
    'ground',
    'panel',
    'raised',
    'well',
    'rule',
    'rule-strong',
    'index',
    'ink',
    'ink-2',
    'ink-3',
] as const;

/** The CSS variables for one palette, mode and contrast level. */
export function themeTokens(
    paletteId: string,
    mode: ResolvedMode,
    contrast: ContrastId,
): Record<string, string> {
    const palette = paletteById(paletteId);
    const scheme = withContrast(palette[mode], mode, contrast);
    const surfaceMuted =
        mode === 'light'
            ? mix(scheme.background, scheme.ink, contrast === 'high' ? 0.06 : 0.08)
            : mix(scheme.surface, scheme.ink, contrast === 'high' ? 0.1 : 0.06);

    return {
        '--color-bg': scheme.background,
        '--color-surface': scheme.surface,
        '--color-surface-muted': surfaceMuted,
        '--color-text': scheme.ink,
        '--color-text-muted': scheme.muted,
        '--color-border': scheme.line,
        '--color-border-strong': scheme.accent,

        /*
          The Estate Ledger's roles (Dec 6, 2026): ground, panel and well are
          layers; raised is for overlays only; rule and rule-strong are the
          hairlines; index is the accent when it carries structure or figures,
          so it is always the text-safe accent. ink-2 and ink-3 are the second
          and third voices of text. theme.test.ts proves all three voices and
          the index meet AA on every surface.
        */
        '--color-ground': scheme.background,
        '--color-panel': scheme.surface,
        '--color-raised':
            mode === 'light'
                ? mix(scheme.surface, '#ffffff', 0.6)
                : mix(scheme.surface, '#ffffff', contrast === 'high' ? 0.08 : 0.05),
        '--color-well': surfaceMuted,
        '--color-rule': scheme.line,
        '--color-rule-strong': mix(scheme.line, scheme.ink, 0.35),
        '--color-index': scheme.accentText,
        '--color-ink': scheme.ink,
        '--color-ink-2': mix(scheme.ink, scheme.background, 0.15),
        '--color-ink-3': scheme.muted,

        '--color-primary': scheme.primary,
        '--color-primary-strong':
            mode === 'light' ? mix(scheme.primary, '#000000', 0.22) : mix(scheme.primary, '#ffffff', 0.15),
        '--color-on-primary': scheme.primaryText,
        '--color-accent': scheme.accent,
        // Text on an accent-filled badge (a recipe seal, the bookmarklet): black or
        // white, whichever the accent carries more clearly
        '--color-on-accent':
            contrastRatio(scheme.accent, '#000000') >= contrastRatio(scheme.accent, '#ffffff')
                ? '#000000'
                : '#ffffff',
        '--color-focus': scheme.accentText,
        '--color-scrim': rgba(scheme.ink, mode === 'light' ? 0.82 : 0.85),

        // Older names kept for the stylesheets that still use them
        '--color-parchment': scheme.background,
        '--color-parchment-deep': surfaceMuted,
        '--color-forest': scheme.primary,
        '--color-forest-deep': mix(scheme.primary, '#000000', 0.22),
        '--color-forest-ink': scheme.ink,
        '--color-gold': scheme.accent,
        '--color-gold-bright': mode === 'light' ? scheme.accent : scheme.accentText,
        '--color-gold-muted': mix(scheme.accent, scheme.background, 0.3),
        '--color-gold-text': scheme.accentText,

        '--chart-1': mode === 'light' ? '#2e8a57' : '#43a86d',
        '--chart-2': mode === 'light' ? '#3f7fc4' : '#5f97da',
        '--chart-3': mode === 'light' ? '#d9822b' : '#d4853a',

        '--color-danger': mode === 'light' ? '#9a3a2b' : '#e7a093',
        '--color-danger-bg': mode === 'light' ? '#f6e3dc' : '#3a2019',
        '--color-success': mode === 'light' ? '#2e6b4c' : '#9fd7b1',
        '--color-success-bg': mode === 'light' ? '#e1efe5' : '#1a3324',
        '--color-info': mode === 'light' ? '#2b4f7a' : '#a9c8ea',
        '--color-info-bg': mode === 'light' ? '#e5ecf6' : '#1b2a3a',

        '--shadow-sm': `0 1px 2px ${rgba(scheme.ink, mode === 'light' ? 0.08 : 0.3)}`,
        '--shadow-md':
            mode === 'light'
                ? `0 10px 28px ${rgba(scheme.ink, 0.12)}`
                : '0 10px 28px rgb(0 0 0 / 0.4)',
    };
}

export function prefersDark(): boolean {
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}

export function resolveMode(mode: ThemeMode): ResolvedMode {
    if (mode === 'system') return prefersDark() ? 'dark' : 'light';
    return mode;
}

/** A choice read from the device or the account, with anything unknown replaced. */
export function normalizeChoice(value: unknown): ThemeChoice {
    if (!value || typeof value !== 'object') return DEFAULT_CHOICE;
    const raw = value as Partial<ThemeChoice>;
    const mode: ThemeMode =
        raw.mode === 'light' || raw.mode === 'dark' || raw.mode === 'system' ? raw.mode : DEFAULT_CHOICE.mode;
    const palette = PALETTES.some((item) => item.id === raw.palette) ? raw.palette! : DEFAULT_CHOICE.palette;
    const contrast: ContrastId = CONTRASTS.some((item) => item.id === raw.contrast)
        ? raw.contrast!
        : DEFAULT_CHOICE.contrast;
    return { mode, palette, contrast };
}

/** The saved choice, or Veldrune's own. A device asking for more contrast gets it. */
export function savedChoice(): ThemeChoice {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return normalizeChoice(JSON.parse(raw));
    } catch {
        // A corrupted or unavailable store falls back to Veldrune's own
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-contrast: more)').matches) {
        return { ...DEFAULT_CHOICE, contrast: 'high' };
    }
    return DEFAULT_CHOICE;
}

export function saveChoice(choice: ThemeChoice): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
    } catch {
        // Private modes can refuse storage; the theme still applies for this visit
    }
}

/** Updates the browser bar's colour to the theme actually showing. */
function paintBrowserBar(color: string): void {
    const metas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
    metas.forEach((meta, index) => {
        if (index === 0) {
            meta.removeAttribute('media');
            meta.setAttribute('content', color);
        } else {
            meta.remove();
        }
    });
}

export function applyTheme(choice: ThemeChoice): void {
    const palette = paletteById(choice.palette);
    const mode = resolveMode(choice.mode);
    const tokens = themeTokens(palette.id, mode, choice.contrast);
    const root = document.documentElement;

    for (const [name, value] of Object.entries(tokens)) root.style.setProperty(name, value);
    root.dataset.theme = mode;
    root.dataset.palette = palette.id;
    root.dataset.contrast = choice.contrast;
    root.style.colorScheme = mode;
    paintBrowserBar(mode === 'dark' ? palette.dark.background : palette.light.background);
}

/** Applies the saved theme before React renders, so the first paint is right. */
export function applySavedTheme(): void {
    applyTheme(savedChoice());
}
