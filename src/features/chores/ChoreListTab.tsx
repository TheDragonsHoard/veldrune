import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Caps, Row, RowList, useConfirm } from '../../components/ui';
import { revealRow } from '../../lib/listReveal';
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

/**
 * Chores > Chore list: the household's own list, and the library it can draw
 * from. Both are ruled rows, each with its frequency as the quiet line and its
 * buttons at the end (Dec 6, 2026, The Estate Ledger).
 */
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
        /* A section of the Chores page, which already carries the h1 */
        <section className="section" aria-labelledby="chores-list-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="chores-list-title">
                        Chore list
                    </h2>
                    <p className="muted">
                        Only the chores that fit your home need to be here. Turn off the ones you pause.
                    </p>
                </div>
            </div>
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            {canManage && (
                <section className="section" aria-labelledby="chore-library">
                    <div className="section-head">
                        <h2 className="section-head__title" id="chore-library">
                            Add from the library
                        </h2>
                        <Button variant="secondary" size="sm" onClick={() => setEditing('new')}>
                            New custom chore
                        </Button>
                    </div>

                    {editing === 'new' && (
                        <ChoreForm initial={null} onSave={handleSave} onCancel={() => setEditing(null)} />
                    )}

                    {available.length === 0 ? (
                        <p className="empty-line">Everything in the library is already on your list.</p>
                    ) : (
                        categories.map((category) => (
                            <section key={category} className="section" aria-label={category}>
                                <div className="section-head section-head--sub">
                                    <h3 className="section-head__title">{category}</h3>
                                    <span className="section-head__figure">
                                        {available.filter((item) => item.category === category).length}
                                    </span>
                                </div>
                                <RowList label={category}>
                                    {available
                                        .filter((item) => item.category === category)
                                        .map((item) => (
                                            <Row
                                                key={item.id}
                                                ref={revealRow}
                                                title={item.name}
                                                meta={describeFrequency(item)}
                                                actions={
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
                                                }
                                            />
                                        ))}
                                </RowList>
                            </section>
                        ))
                    )}
                </section>
            )}

            <section className="section" aria-labelledby="chore-own-list">
                <div className="section-head">
                    <h2 className="section-head__title" id="chore-own-list">
                        On your list
                    </h2>
                    {board.definitions.length > 0 && (
                        <span className="section-head__figure">{board.definitions.length}</span>
                    )}
                </div>

                {board.definitions.length === 0 ? (
                    <p className="empty-line">No chores yet. Add some from the library above.</p>
                ) : (
                    <RowList label="Chores on your list">
                        {board.definitions.map((def) => {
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
                                <Row
                                    key={def.id}
                                    ref={revealRow}
                                    done={!def.active}
                                    title={
                                        <>
                                            {def.title}
                                            {!def.active && (
                                                <Caps as="span" className="pill pill--warn">
                                                    Off
                                                </Caps>
                                            )}
                                        </>
                                    }
                                    meta={[describeFrequency(def), def.minutes ? `${def.minutes} min` : null]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    actions={
                                        canManage ? (
                                            <>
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
                                            </>
                                        ) : undefined
                                    }
                                />
                            );
                        })}
                    </RowList>
                )}
            </section>
        </section>
    );
}
