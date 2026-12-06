import { createContext, useContext } from 'react';

export interface ConfirmOptions {
    /** The question, e.g. "Delete Braised Short Ribs?" */
    title: string;
    /** Optional detail under the question. */
    description?: string;
    /** The confirm button's label. Defaults to the question's first word when it's an action, like "Delete". */
    confirmLabel?: string;
    /** 'danger' colours the confirm button for destructive actions. */
    tone?: 'danger' | 'default';
}

/**
 * Asks the person to confirm something and resolves true if they do. Accepts a plain
 * question too: "Delete this photo? It can't be undone." uses the first question as the
 * title and the rest as the description.
 */
export type ConfirmFn = (input: string | ConfirmOptions) => Promise<boolean>;

/**
 * Without a ConfirmProvider nothing is confirmed, so the action is skipped.
 * Veldrune never falls back to the browser's confirm box.
 */
export const ConfirmContext = createContext<ConfirmFn>(() => Promise.resolve(false));

export function useConfirm(): ConfirmFn {
    return useContext(ConfirmContext);
}

const ACTIONS = ['Delete', 'Remove', 'Discard', 'Replace', 'Clear', 'Disconnect', 'Approve', 'Share', 'Make', 'Log', 'Send'];
const DESTRUCTIVE = ['Delete', 'Remove', 'Discard', 'Replace', 'Clear', 'Disconnect'];

/** Turns a plain question into a title, description, button label and tone. */
export function toConfirmOptions(input: string | ConfirmOptions): Required<ConfirmOptions> {
    const options: ConfirmOptions =
        typeof input === 'string'
            ? (() => {
                  const end = input.indexOf('?');
                  return end === -1
                      ? { title: input }
                      : { title: input.slice(0, end + 1).trim(), description: input.slice(end + 1).trim() };
              })()
            : input;

    const firstWord = options.title.split(/\s+/)[0]?.replace(/[^A-Za-z]/g, '') ?? '';
    const action = ACTIONS.find((a) => a === firstWord);

    return {
        title: options.title,
        description: options.description ?? '',
        confirmLabel: options.confirmLabel ?? action ?? 'Continue',
        tone: options.tone ?? (action && DESTRUCTIVE.includes(action) ? 'danger' : 'default'),
    };
}
