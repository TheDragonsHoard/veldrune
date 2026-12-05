import { createContext, useContext } from 'react';
import type { ResolvedMode, ThemeChoice } from './theme';

export interface ThemeContextValue {
    choice: ThemeChoice;
    /** Light or dark, with 'system' already resolved. */
    mode: ResolvedMode;
    /** The current CSS variables, for showing their contrast. */
    tokens: Record<string, string>;
    choose: (patch: Partial<ThemeChoice>) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
    const value = useContext(ThemeContext);
    if (!value) throw new Error('useTheme must be used inside ThemeProvider');
    return value;
}
