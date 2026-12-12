import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';

interface FormFieldProps {
    label: string;
    htmlFor: string;
    hint?: string;
    error?: string;
    children: ReactNode;
}

export function FormField({ label, htmlFor, hint, error, children }: FormFieldProps) {
    const errorId = `${htmlFor}-error`;
    const hintId = `${htmlFor}-hint`;
    const describedBy = error ? errorId : hint ? hintId : undefined;

    // The message is wired to the control this field labels, so a screen reader
    // reads the reason with the box rather than announcing it on its own. A field
    // holding more than one element keeps its children as they are.
    const control =
        isValidElement(children) && describedBy
            ? cloneElement(children as ReactElement<Record<string, unknown>>, {
                  'aria-describedby': [(children.props as Record<string, unknown>)['aria-describedby'], describedBy]
                      .filter(Boolean)
                      .join(' '),
                  ...(error ? { 'aria-invalid': true } : {}),
              })
            : children;

    return (
        <div className="field">
            <label className="field__label" htmlFor={htmlFor}>
                {label}
            </label>
            {control}
            {error ? (
                <p className="field__error" id={errorId} role="alert">
                    {error}
                </p>
            ) : hint ? (
                <p className="field__hint" id={hintId}>
                    {hint}
                </p>
            ) : null}
        </div>
    );
}
