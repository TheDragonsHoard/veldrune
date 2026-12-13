// @vitest-environment happy-dom
/*
  Two rules the Ledger has to keep (Dec 12, 2026): `stack` marks the table so a
  phone turns its rows into cards, and the scroll box is a named region and a Tab
  stop only while it really overflows — a table that fits must not add a stop.
*/
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Ledger } from './Ledger';

/** Layout doesn't exist in happy-dom, so the observer's callback is called by hand. */
let measure: (() => void) | null = null;

class FakeObserver {
    constructor(callback: () => void) {
        measure = callback;
    }
    observe() {}
    disconnect() {}
}

beforeEach(() => {
    measure = null;
    vi.stubGlobal('ResizeObserver', FakeObserver);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

/** Tells the browser's own numbers to the wrapper. */
function size(el: Element, scrollWidth: number, clientWidth: number) {
    Object.defineProperty(el, 'scrollWidth', { configurable: true, value: scrollWidth });
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: clientWidth });
}

function renderLedger(props: { stack?: boolean } = {}) {
    const view = render(
        <Ledger
            columns={[
                { key: 'fee', label: 'Fee' },
                { key: 'amount', label: 'Amount', numeric: true },
            ]}
            caption="Fees this month"
            {...props}
        >
            <tr>
                <th scope="row">Water</th>
                <td className="ledger__num" data-label="Amount">
                    $30.00
                </td>
            </tr>
        </Ledger>,
    );
    const wrap = view.container.querySelector('.ledger-wrap');
    if (!wrap) throw new Error('no wrapper');
    return { wrap, table: view.container.querySelector('table') as HTMLTableElement };
}

describe('Ledger', () => {
    it('writes the columns, the caption and the cells', () => {
        const { table } = renderLedger();
        expect(screen.getByText('Fees this month')).toBeTruthy();
        expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Fee', 'Amount']);
        expect(screen.getByRole('rowheader').textContent).toBe('Water');
        expect(table.querySelector('td')?.getAttribute('data-label')).toBe('Amount');
    });

    it('marks a stacked table and leaves one that fits unmarked', () => {
        const stacked = renderLedger({ stack: true });
        expect(stacked.table.classList.contains('ledger--stack')).toBe(true);
        stacked.wrap.remove();
        const plain = renderLedger();
        expect(plain.table.classList.contains('ledger--stack')).toBe(false);
    });

    it('keeps every column name in a stacked table, so a card is not figures without meaning', () => {
        const { table } = renderLedger({ stack: true });
        const columns = ['Fee', 'Amount'];
        // The head stays in the table, one scoped heading per column
        expect(Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent)).toEqual(columns);
        for (const heading of table.querySelectorAll('thead th')) expect(heading.getAttribute('scope')).toBe('col');
        expect(table.querySelector('caption')?.textContent).toBe('Fees this month');
        // And each figure carries the name of a column that exists
        const labelled = Array.from(table.querySelectorAll('tbody td[data-label]'));
        expect(labelled.length).toBeGreaterThan(0);
        for (const cell of labelled) expect(columns).toContain(cell.getAttribute('data-label'));
        expect(table.querySelector('tbody th[scope="row"]')?.textContent).toBe('Water');
    });

    it('names each column the way it was written, whatever case the head is drawn in', () => {
        const { table } = renderLedger({ stack: true });
        const heads = Array.from(table.querySelectorAll('thead th'));
        expect(heads.map((th) => th.getAttribute('aria-label'))).toEqual(['Fee', 'Amount']);
        // The words themselves are untouched: the small caps are the stylesheet's job
        expect(heads.map((th) => th.textContent)).toEqual(['Fee', 'Amount']);
    });

    it('gives a stacked table the structure its phone layout would otherwise lose', () => {
        const { table } = renderLedger({ stack: true });
        expect(table.getAttribute('role')).toBe('table');
        const groups = Array.from(table.children).filter((el) => el.getAttribute('role') === 'rowgroup');
        expect(groups.length).toBe(2);
        expect(table.querySelector('thead tr')?.getAttribute('role')).toBe('row');
        expect(Array.from(table.querySelectorAll('thead th')).map((th) => th.getAttribute('role'))).toEqual([
            'columnheader',
            'columnheader',
        ]);
        expect(table.querySelector('tbody tr')?.getAttribute('role')).toBe('row');
        expect(table.querySelector('tbody th')?.getAttribute('role')).toBe('rowheader');
        expect(table.querySelector('tbody td')?.getAttribute('role')).toBe('cell');
    });

    it('leaves a table that fits its native markup alone', () => {
        const { table } = renderLedger();
        expect(table.hasAttribute('role')).toBe(false);
        expect(table.querySelector('tbody tr')?.hasAttribute('role')).toBe(false);
        expect(table.querySelector('tbody td')?.hasAttribute('role')).toBe(false);
    });

    it("hides a stacked table's head from sight only, never from a screen reader", () => {
        const css = readFileSync(path.join(process.cwd(), 'src/styles/primitives.css'), 'utf8');
        const headAt = css.indexOf('.ledger--stack thead {');
        expect(headAt).toBeGreaterThan(-1);
        // It has to sit in the phone block, with the rest of the stacking rules
        expect(css.lastIndexOf('@media (max-width: 600px)', headAt)).toBeGreaterThan(-1);
        const head = css.slice(headAt, css.indexOf('}', headAt) + 1);
        expect(head).not.toMatch(/display:\s*none/);
        expect(head).not.toMatch(/visibility:\s*hidden/);
        expect(head).toMatch(/clip-path|(^|[^-])clip:/);
        const labelAt = css.indexOf('.ledger--stack td[data-label]::before');
        expect(labelAt).toBeGreaterThan(-1);
        const label = css.slice(labelAt, css.indexOf('}', labelAt) + 1);
        expect(label).toContain('content: attr(data-label)');
    });

    it('is not a Tab stop while the table fits', () => {
        const { wrap } = renderLedger();
        expect(wrap.hasAttribute('role')).toBe(false);
        expect(wrap.hasAttribute('aria-label')).toBe(false);
        expect(wrap.getAttribute('tabindex')).toBeNull();
    });

    it('becomes a named region and a Tab stop once it overflows, and stops again when it fits', () => {
        const { wrap } = renderLedger();
        size(wrap, 600, 320);
        act(() => measure?.());
        expect(wrap.getAttribute('tabindex')).toBe('0');
        expect(wrap.getAttribute('role')).toBe('region');
        expect(wrap.getAttribute('aria-label')).toBe('Fees this month');

        size(wrap, 320, 320);
        act(() => measure?.());
        expect(wrap.hasAttribute('tabindex')).toBe(false);
        expect(wrap.hasAttribute('role')).toBe(false);
    });
});
