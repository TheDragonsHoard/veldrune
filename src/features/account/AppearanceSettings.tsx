import { Button, Caps } from '../../components/ui';
import { useTheme } from '../../lib/themeContext';
import {
    CONTRASTS,
    DEFAULT_CHOICE,
    PALETTES,
    contrastRatio,
    paletteById,
    type ThemeMode,
} from '../../lib/theme';

const MODES: { id: ThemeMode; name: string; blurb: string }[] = [
    { id: 'light', name: 'Light', blurb: 'Parchment and daylight.' },
    { id: 'dark', name: 'Dark', blurb: 'Easy on the eyes at night.' },
    { id: 'system', name: 'Follow this device', blurb: "Light or dark with your device's setting." },
];

function levelName(ratio: number): string {
    if (ratio >= 7) return 'AAA';
    if (ratio >= 4.5) return 'AA';
    return 'Below AA';
}

/**
 * Appearance (Dec 5, 2026): light, dark or the device's own; twelve colour
 * schemes, Veldrune's deep greens first; and a contrast level from soft to
 * high. Everything is checked against WCAG AA for text at every setting.
 * Saved to the person's account, so it follows them to another device, and
 * kept on this device too so the first paint is right.
 */
export function AppearanceSettings() {
    const { choice, mode, tokens, choose } = useTheme();
    const current = paletteById(choice.palette);
    const textRatio = contrastRatio(tokens['--color-ink'], tokens['--color-ground']);
    const mutedRatio = contrastRatio(tokens['--color-ink-3'], tokens['--color-ground']);

    return (
        <section className="section appearance">
            <header className="section-head">
                <h2 className="section-head__title">Appearance</h2>
            </header>
            <p className="muted">
                Make Veldrune yours. These choices are saved to your account, so they follow you to
                another device, and kept on this device so the first paint is right.
            </p>

            <fieldset className="appearance__group">
                <legend>Brightness</legend>
                <div className="appearance__options appearance__options--modes">
                    {MODES.map((option) => (
                        <label key={option.id} className="appearance-option">
                            <input
                                type="radio"
                                name="theme-mode"
                                value={option.id}
                                checked={choice.mode === option.id}
                                onChange={() => choose({ mode: option.id })}
                            />
                            <span className="appearance-option__text">
                                <span className="appearance-option__name">{option.name}</span>
                                <span className="appearance-option__blurb">{option.blurb}</span>
                            </span>
                        </label>
                    ))}
                </div>
            </fieldset>

            <fieldset className="appearance__group">
                <legend>Colour scheme</legend>
                <p className="muted appearance__hint">
                    Twelve schemes, from deep greens to lavender. {current.name} is showing now.
                </p>
                <div className="appearance__options appearance__options--palettes">
                    {PALETTES.map((palette) => {
                        const swatches = palette[mode];
                        return (
                            <label key={palette.id} className="appearance-option appearance-option--palette">
                                <input
                                    type="radio"
                                    name="theme-palette"
                                    value={palette.id}
                                    checked={choice.palette === palette.id}
                                    onChange={() => choose({ palette: palette.id })}
                                />
                                <span className="appearance-option__text">
                                    <span className="appearance-option__swatches" aria-hidden="true">
                                        <span
                                            className="appearance-swatch"
                                            style={{ background: swatches.primary }}
                                        />
                                        <span
                                            className="appearance-swatch"
                                            style={{ background: swatches.accent }}
                                        />
                                        <span
                                            className="appearance-swatch appearance-swatch--ground"
                                            style={{ background: swatches.background }}
                                        />
                                    </span>
                                    <span className="appearance-option__name">
                                        {palette.name}
                                        {palette.id === DEFAULT_CHOICE.palette && (
                                            <span className="appearance__badge">Default</span>
                                        )}
                                    </span>
                                    <span className="appearance-option__blurb">{palette.blurb}</span>
                                </span>
                            </label>
                        );
                    })}
                </div>
            </fieldset>

            <fieldset className="appearance__group">
                <legend>Contrast</legend>
                <p className="muted appearance__hint">
                    Text stays at WCAG AA or better at every level. Higher contrast also strengthens
                    borders and backgrounds.
                </p>
                <div className="appearance__options appearance__options--contrast">
                    {CONTRASTS.map((option) => (
                        <label key={option.id} className="appearance-option">
                            <input
                                type="radio"
                                name="theme-contrast"
                                value={option.id}
                                checked={choice.contrast === option.id}
                                onChange={() => choose({ contrast: option.id })}
                            />
                            <span className="appearance-option__text">
                                <span className="appearance-option__name">{option.name}</span>
                                <span className="appearance-option__blurb">{option.blurb}</span>
                            </span>
                        </label>
                    ))}
                </div>
            </fieldset>

            <section className="appearance-preview" aria-labelledby="appearance-preview-title">
                <Caps className="eyebrow">Preview</Caps>
                <h3 id="appearance-preview-title">Sunday at home</h3>
                <p>
                    Body text like this is what most of Veldrune reads like: chores, recipes and
                    lists on the surfaces you chose.
                </p>
                <p className="muted">Secondary text: dates, counts and quiet notes.</p>
                <div className="appearance-preview__row">
                    <Button size="sm">Primary button</Button>
                    <Caps as="span" className="pill">Badge</Caps>
                    <a className="link" href="#appearance-preview-title">
                        A link
                    </a>
                </div>
                <p className="appearance__ratio">
                    On this background: text {textRatio.toFixed(1)}:1 ({levelName(textRatio)}) ·
                    secondary text {mutedRatio.toFixed(1)}:1 ({levelName(mutedRatio)})
                </p>
            </section>

            <div className="appearance__actions">
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => choose({ ...DEFAULT_CHOICE })}
                    disabled={
                        choice.mode === DEFAULT_CHOICE.mode &&
                        choice.palette === DEFAULT_CHOICE.palette &&
                        choice.contrast === DEFAULT_CHOICE.contrast
                    }
                >
                    Use Veldrune's own
                </Button>
            </div>
        </section>
    );
}
