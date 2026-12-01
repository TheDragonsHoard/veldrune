import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { ConfirmContext, toConfirmOptions, type ConfirmFn, type ConfirmOptions } from './confirm';

/**
 * Provides useConfirm(): an accessible confirmation dialog (Radix AlertDialog) in place
 * of the browser's confirm box. Focus moves into the dialog, Escape cancels, and focus
 * returns to the button that opened it.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
    const [request, setRequest] = useState<Required<ConfirmOptions> | null>(null);
    const resolver = useRef<((value: boolean) => void) | null>(null);
    // The button that asked, so focus can go back to it when the dialog closes
    const returnFocusTo = useRef<HTMLElement | null>(null);

    const confirm = useCallback<ConfirmFn>((input) => {
        // A second request answers the first one with "no"
        resolver.current?.(false);
        returnFocusTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        return new Promise<boolean>((resolve) => {
            resolver.current = resolve;
            setRequest(toConfirmOptions(input));
        });
    }, []);

    function settle(value: boolean) {
        resolver.current?.(value);
        resolver.current = null;
        setRequest(null);
    }

    return (
        <ConfirmContext.Provider value={confirm}>
            {children}

            <AlertDialog.Root open={request !== null} onOpenChange={(open) => !open && settle(false)}>
                <AlertDialog.Portal>
                    <AlertDialog.Overlay className="dialog-overlay" />
                    <AlertDialog.Content
                        className="dialog dialog--confirm"
                        onCloseAutoFocus={(event) => {
                            // The dialog opens from code, not a Radix trigger, so return focus by hand
                            event.preventDefault();
                            if (returnFocusTo.current?.isConnected) returnFocusTo.current.focus();
                        }}
                    >
                        <AlertDialog.Title className="dialog__title">{request?.title}</AlertDialog.Title>
                        <AlertDialog.Description className={cn('dialog__description', !request?.description && 'sr-only')}>
                            {request?.description || 'Confirm or cancel.'}
                        </AlertDialog.Description>
                        <div className="dialog__actions">
                            <AlertDialog.Cancel className="btn btn--ghost btn--md">Cancel</AlertDialog.Cancel>
                            <AlertDialog.Action
                                className={cn('btn btn--md', request?.tone === 'danger' ? 'btn--danger' : 'btn--primary')}
                                onClick={() => settle(true)}
                            >
                                {request?.confirmLabel}
                            </AlertDialog.Action>
                        </div>
                    </AlertDialog.Content>
                </AlertDialog.Portal>
            </AlertDialog.Root>
        </ConfirmContext.Provider>
    );
}
