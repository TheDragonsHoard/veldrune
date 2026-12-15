// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ChartCard } from './AdminCharts';

describe('ChartCard', () => {
    afterEach(cleanup);

    it('hides Show as table when the card is already a table', () => {
        render(
            <ChartCard title="What the database holds" note="Rows per table">
                <p>Table rows</p>
            </ChartCard>,
        );

        expect(screen.getByText('Table rows')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Show as table' })).toBeNull();
    });

    it('swaps between the chart and its table when a table is given', () => {
        render(
            <ChartCard title="Growth" note="Accounts" table={<p>Table numbers</p>}>
                <p>Chart shape</p>
            </ChartCard>,
        );

        expect(screen.getByText('Chart shape')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Show as table' }));
        expect(screen.getByText('Table numbers')).toBeTruthy();
        expect(screen.queryByText('Chart shape')).toBeNull();
    });
});
