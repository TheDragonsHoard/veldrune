import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Stack, useConfirm } from '../../components/ui';
import { m } from 'motion/react';
import { cn } from '../../lib/cn';
import { listReveal, listRevealViewport } from '../../lib/motion';
import { getErrorMessage } from '../../lib/auth';
import {
    addFromLibrary,
    deleteChore,
    fetchLibrary,
    saveChore,
    type ChoreDefinition,
    type ChoreInput,
    type LibraryChore,
} from './choreApi';
import { ChoreForm } from './ChoreForm';
import { describeFrequency, toInput } from './choreUtils';
import type { ChoreBoard } from './useChoreBoard';

interface ChoreListTabProps {
    householdId: string;
    board: ChoreBoard;
    canManage: boolean;
}

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

export function ChoreListTab({ householdId, board, canManage }: ChoreListTabProps) {
    const confirm = useConfirm();
    const [library, setLibrary] = useState<LibraryChore[]>([]);
    const [editing, setEditing] = useState<ChoreDefinition | 'new' | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);

    useEffect(() => {
        fetchLibrary()
            .then(setLibrary)
            .catch((err) => setNotice({ tone: 'error', text: getErrorMessage(err) }));
    }, []);

    const addedLibraryIds = useMemo(
        () =>
            new Set(
                board.definitions
                    .map((d) => d.source_library_id)
                    .filter((id): id is string => Boolean(id)),
            ),
        [board.definitions],
    );

    // Only chores not already on the list. Anything left out takes no space.
    const available = library.filter((item) => !addedLibraryIds.has(item.id));
    const categories = [...new Set(available.map((item) => item.category))];

    async function run(key: string, action: () => Promise<unknown>, success?: string) {
        setBusy(key);
        setNotice(null);
        try {
            await action();
            if (success) setNotice({ tone: 'success', text: success });
            await board.refresh();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    async function handleSave(input: ChoreInput) {
        await saveChore(householdId, input);
        setEditing(null);
        setNotice({ tone: 'success', text: `Saved ${input.title}.` });
        await board.refresh();
    }

    async function handleDelete(def: ChoreDefinition) {
        if (!await confirm(`Delete ${def.title} from the list?`)) return;
        void run(`delete-${def.id}`, () => deleteChore(def.id), `${def.title} deleted.`);
    }

    return (
        <Card elevated>
            <Stack gap="lg">
                <header className="page-heading">
                    <p className="eyebrow">Household</p>
                    <h2>Chore list</h2>
                    <p className="muted">
                        Only the chores that fit your home need to be here. Turn off the ones you pause.
                    </p>
                </header>

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

                {canManage && (
                    <Stack gap="md">
                        <div className="row row-between">
                            <h3 className="chore-group__label">Add from the library</h3>
                            <Button variant="secondary" size="sm" onClick={() => setEditing('new')}>
                                New custom chore
                            </Button>
                        </div>

                        {editing === 'new' && (
                            <ChoreForm
                                initial={null}
                                onSave={handleSave}
                                onCancel={() => setEditing(null)}
                            />
                        )}

                        {available.length === 0 ? (
                            <p className="muted">Everything in the library is already on your list.</p>
                        ) : (
                            categories.map((category) => (
                                <section key={category} className="library-category">
                                    <h4 className="chore-day__label">{category}</h4>
                                    <div className="library-grid">
                                        {available
                                            .filter((item) => item.category === category)
                                            .map((item) => (
                                                <div key={item.id} className="library-item">
                                                    <div className="library-item__body">
                                                        <span className="library-item__name">{item.name}</span>
                                                        <span className="muted">{describeFrequency(item)}</span>
                                                    </div>
                                                    <Button
                                                        variant="secondary"
                                                        size="sm"
                                                        loading={busy === `add-${item.id}`}
                                                        onClick={() =>
                                                            void run(
                                                                `add-${item.id}`,
                                                                () => addFromLibrary(householdId, item.id),
                                                                `${item.name} added.`,
                                                            )
                                                        }
                                                    >
                                                        Add
                                                    </Button>
                                                </div>
                                            ))}
                                    </div>
                                </section>
                            ))
                        )}
                    </Stack>
                )}

                <Stack gap="sm">
                    <h3 className="chore-group__label">On your list</h3>

                    {board.definitions.length === 0 ? (
                        <p className="muted">No chores yet. Add some from the library above.</p>
                    ) : (
                        board.definitions.map((def) => {
                            if (editing && editing !== 'new' && editing.id === def.id) {
                                return (
                                    <ChoreForm
                                        key={def.id}
                                        initial={def}
                                        onSave={handleSave}
                                        onCancel={() => setEditing(null)}
                                    />
                                );
                            }

                            return (
                                <m.div
                                    key={def.id}
                                    className={cn('chore-def', !def.active && 'chore-def--off')}
                                    variants={listReveal}
                                    initial="below"
                                    whileInView="settled"
                                    viewport={listRevealViewport}
                                >
                                    <div className="chore-def__body">
                    <span className="chore-row__title">
                      {def.title}
                        {!def.active && <span className="pill pill--warn">Off</span>}
                    </span>
                                        <span className="muted chore-def__meta">
                      {describeFrequency(def)}
                                            {def.minutes ? ` · ${def.minutes} min` : ''}
                    </span>
                                    </div>

                                    {canManage && (
                                        <div className="chore-def__actions">
                                            <Button variant="ghost" size="sm" onClick={() => setEditing(def)}>
                                                Edit
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                loading={busy === `toggle-${def.id}`}
                                                onClick={() =>
                                                    void run(
                                                        `toggle-${def.id}`,
                                                        () => saveChore(householdId, toInput(def, !def.active)),
                                                        def.active ? `${def.title} turned off.` : `${def.title} turned on.`,
                                                    )
                                                }
                                            >
                                                {def.active ? 'Turn off' : 'Turn on'}
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                loading={busy === `delete-${def.id}`}
                                                onClick={() => handleDelete(def)}
                                            >
                                                Delete
                                            </Button>
                                        </div>
                                    )}
                                </m.div>
                            );
                        })
                    )}
                </Stack>
            </Stack>
        </Card>
    );
}
