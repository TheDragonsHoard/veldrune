import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Alert, Button, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';

interface Props {
    count: number;
    defaultTitle: string;
    onSave: (title: string) => Promise<void>;
}

/** Names and saves the previewed swaps as a new recipe linked to the original. */
export function SaveVersionDialog({ count, defaultTitle, onSave }: Props) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button size="sm">Save as a version</Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog">
                    <Dialog.Title className="dialog__title">Save as a version</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        A new recipe with {count === 1 ? 'this swap' : `these ${count} swaps`}, linked to the original, with what changed at the top of
                        the method. The original stays as it is.
                    </Dialog.Description>
                    {open && <SaveForm defaultTitle={defaultTitle} onSave={onSave} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function SaveForm({ defaultTitle, onSave }: Pick<Props, 'defaultTitle' | 'onSave'>) {
    const [title, setTitle] = useState(defaultTitle);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                if (!title.trim()) return;
                setBusy(true);
                setError(null);
                onSave(title.trim()).catch((err: unknown) => {
                    setError(getErrorMessage(err));
                    setBusy(false);
                });
            }}
        >
            <Stack gap="md">
                <FormField label="Name" htmlFor="versionTitle">
                    <Input id="versionTitle" value={title} onChange={(e) => setTitle(e.target.value)} required />
                </FormField>
                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="secondary">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy} disabled={!title.trim()}>
                        Save
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
