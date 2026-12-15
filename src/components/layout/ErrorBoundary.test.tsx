// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/errorReport', () => ({ reportError: vi.fn() }));

import { ErrorBoundary } from './ErrorBoundary';

function Broken(): never {
    throw new Error('render failed');
}

describe('ErrorBoundary', () => {
    afterEach(cleanup);

    it('offers Reload, the start and Report a problem, without claiming a report was sent', () => {
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        render(
            <ErrorBoundary>
                <Broken />
            </ErrorBoundary>,
        );
        quiet.mockRestore();

        expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
        expect(screen.queryByText(/has been reported/)).toBeNull();
        expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Go to the start' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Report a problem' })).toBeTruthy();
    });
});
