// @vitest-environment happy-dom
/*
  A label in capitals is drawn by the stylesheet, but Chromium puts that case into
  the accessible name: the written words are read instead, and the copy a person
  sees is kept out of it (Dec 12, 2026).
*/
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Caps } from './Caps';

describe('Caps', () => {
    it('reads the words as written, keeping the visible copy out of the name', () => {
        const { container } = render(<Caps className="eyebrow">Shopping</Caps>);
        expect(container.querySelector('.sr-only')?.textContent).toBe('Shopping');
        expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe('Shopping');
        expect(Array.from(container.querySelectorAll('.eyebrow > span')).map((s) => s.textContent)).toEqual([
            'Shopping',
            'Shopping',
        ]);
    });

    it('is read as written: the hidden copy is not capitalised by the stylesheet', () => {
        const css = readFileSync(path.join(process.cwd(), 'src/styles/base.css'), 'utf8');
        const at = css.indexOf('.sr-only {');
        expect(at).toBeGreaterThan(-1);
        const block = css.slice(at, css.indexOf('}', at) + 1);
        expect(block).toContain('text-transform: none');
    });

    it('draws the element it is asked for', () => {
        const { container } = render(<Caps as="h4">Today</Caps>);
        expect(container.querySelector('h4')).toBeTruthy();
        expect(container.querySelector('h4')?.textContent).toBe('TodayToday');
    });
});
