// @vitest-environment happy-dom
/*
  A field's message reaches the control, not just the screen's alerts (Dec 12, 2026):
  the reason is read with the box, and the box is marked invalid.
*/
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FormField } from './FormField';
import { Input } from './Input';

describe('FormField', () => {
    it('marks the control invalid and names its error', () => {
        render(
            <FormField label="Household name" htmlFor="householdName" error="Give it a name">
                <Input id="householdName" />
            </FormField>,
        );
        const input = screen.getByLabelText('Household name');
        expect(input.getAttribute('aria-invalid')).toBe('true');
        expect(input.getAttribute('aria-describedby')).toBe('householdName-error');
        expect(document.getElementById('householdName-error')?.textContent).toBe('Give it a name');
    });

    it('describes the control with its hint', () => {
        render(
            <FormField label="ZIP" htmlFor="zip" hint="Five digits">
                <Input id="zip" />
            </FormField>,
        );
        const input = screen.getByLabelText('ZIP');
        expect(input.getAttribute('aria-describedby')).toBe('zip-hint');
        expect(input.hasAttribute('aria-invalid')).toBe(false);
    });

    it('keeps a describedby the control already had', () => {
        render(
            <FormField label="Amount" htmlFor="amount" hint="In dollars">
                <Input id="amount" aria-describedby="amount-note" />
            </FormField>,
        );
        expect(screen.getByLabelText('Amount').getAttribute('aria-describedby')).toBe('amount-note amount-hint');
    });

    it('leaves a field with several elements alone', () => {
        render(
            <FormField label="Search" htmlFor="search" hint="Any word">
                <Input id="search" />
                <button type="button">Go</button>
            </FormField>,
        );
        expect(screen.getByLabelText('Search').hasAttribute('aria-describedby')).toBe(false);
        expect(screen.getByText('Any word').id).toBe('search-hint');
    });
});
