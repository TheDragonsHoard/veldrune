// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { PrivacyPage } from './PrivacyPage';
import { TermsPage } from './TermsPage';

describe('legal pages', () => {
    afterEach(cleanup);

    it.each([
        ['Privacy', PrivacyPage],
        ['Terms', TermsPage],
    ])('%s says it is a draft awaiting legal review', (_name, Page) => {
        render(
            <MemoryRouter>
                <Page />
            </MemoryRouter>,
        );
        expect(screen.getByText('Draft: requires legal review before publishing.')).toBeTruthy();
    });

    it('Privacy names the health, emergency and support records it keeps', () => {
        render(
            <MemoryRouter>
                <PrivacyPage />
            </MemoryRouter>,
        );
        expect(screen.getByText(/emergency cards \(date of\s+birth, blood type/)).toBeTruthy();
        expect(screen.getByText(/Problems you report: the title/)).toBeTruthy();
        expect(screen.getByText(/The day you last opened Veldrune/)).toBeTruthy();
        expect(screen.getByText(/Error reports: 90 days/)).toBeTruthy();
    });
});
