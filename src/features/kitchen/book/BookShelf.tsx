import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { cn } from '../../../lib/cn';
import { deleteRecipeBook, renameRecipeBook, saveRecipeBook, type RecipeBook } from '../booksApi';

type FormMode = 'create' | 'rename' | null;

/**
 * The book shelf above the recipe book (owner, Dec 4, 2026): All books, each
 * named book, and a way to make another. A book can be renamed or deleted by
 * anyone in the household; its recipes stay when it goes.
 */
export function BookShelf({
    householdId,
    books,
    activeId,
    onSelect,
    onChanged,
}: {
    householdId: string;
    books: RecipeBook[];
    activeId: string | null;
    onSelect: (bookId: string | null) => void;
    onChanged: () => Promise<void> | void;
}) {
    const confirm = useConfirm();
    const [mode, setMode] = useState<FormMode>(null);
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const active = books.find((book) => book.id === activeId) ?? null;

    function start(next: Exclude<FormMode, null>) {
        setMode(next);
        setName(next === 'rename' ? (active?.name ?? '') : '');
        setError(null);
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        setError(null);
        try {
            if (mode === 'rename' && active) {
                await renameRecipeBook(active.id, name);
            } else {
                onSelect(await saveRecipeBook(householdId, name));
            }
            setMode(null);
            await onChanged();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function remove() {
        if (!active) return;
        if (
            !(await confirm(
                `Delete the book "${active.name}"? Its recipes stay in the recipe book, just not in a book.`,
            ))
        ) {
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await deleteRecipeBook(active.id);
            onSelect(null);
            await onChanged();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="book-shelf" aria-label="Recipe books">
            <div className="book-shelf__chips" role="group" aria-label="Choose a recipe book">
                <button
                    type="button"
                    className={cn('diet-chip', !activeId && 'diet-chip--on')}
                    aria-pressed={!activeId}
                    onClick={() => onSelect(null)}
                >
                    All books
                </button>
                {books.map((book) => (
                    <button
                        key={book.id}
                        type="button"
                        className={cn('diet-chip', activeId === book.id && 'diet-chip--on')}
                        aria-pressed={activeId === book.id}
                        onClick={() => onSelect(book.id)}
                    >
                        {book.name}
                    </button>
                ))}
                <Button variant="ghost" size="sm" onClick={() => start('create')}>
                    New book
                </Button>
            </div>

            {active && mode !== 'rename' && (
                <div className="book-shelf__actions">
                    <Button variant="ghost" size="sm" onClick={() => start('rename')}>
                        Rename this book
                    </Button>
                    <Button variant="ghost" size="sm" loading={busy} onClick={() => void remove()}>
                        Delete this book
                    </Button>
                </div>
            )}

            {mode && (
                <form className="book-shelf__form" onSubmit={(event) => void submit(event)}>
                    <FormField
                        label={mode === 'rename' ? 'New name' : 'Book name'}
                        htmlFor="bookShelfName"
                    >
                        <Input
                            id="bookShelfName"
                            maxLength={80}
                            autoFocus
                            placeholder="Weeknights"
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                        />
                    </FormField>
                    <Button type="submit" size="sm" loading={busy} disabled={!name.trim()}>
                        {mode === 'rename' ? 'Rename' : 'Create book'}
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setMode(null)}>
                        Cancel
                    </Button>
                </form>
            )}

            {error && <Alert tone="error">{error}</Alert>}
        </section>
    );
}
