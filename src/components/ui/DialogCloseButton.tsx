import * as Dialog from '@radix-ui/react-dialog';
import { CloseIcon } from '../icons';
import { Button } from './Button';

/**
 * Closes a dialog from the top, inside Dialog.Content. Long forms otherwise make
 * people scroll to the end (or know about Escape) just to get out. Pairs with
 * `dialog--with-close`, which leaves room for it beside the title.
 */
export function DialogCloseButton() {
    return (
        <Dialog.Close asChild>
            <Button variant="ghost" size="sm" className="dialog__close" aria-label="Close">
                <CloseIcon />
            </Button>
        </Dialog.Close>
    );
}
