import type { ReactNode } from 'react';

interface FormFieldProps {
    label: string;
    htmlFor: string;
    hint?: string;
    error?: string;
    children: ReactNode;
}

export function FormField({ label, htmlFor, hint, error, children }: FormFieldProps) {
    return (
        <div className="field">
            <label className="field__label" htmlFor={htmlFor}>
                {label}
            </label>
            {children}
            {error ? (
                <p className="field__error" role="alert">
                    {error}
                </p>
            ) : hint ? (
                <p className="field__hint">{hint}</p>
            ) : null}
        </div>
    );
}
