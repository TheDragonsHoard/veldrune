import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShareDialog } from '../messages/ShareDialog';
import {
    Alert,
    Button,
    FormField,
    Input,
    Row,
    RowList,
    Spinner,
    useConfirm,
} from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { revealRow } from '../../lib/listReveal';
import { useAccess } from '../members';
import {
    addListItem,
    clearCheckedListItems,
    createList,
    deleteList,
    deleteListItem,
    isPrivate,
    renameList,
    setListItemChecked,
    setListPrivate,
    type ListItem,
    type SharedList,
} from './listsApi';
import { useLists } from './useLists';

/**
 * Shared lists, shown as the Shopping tab's Lists section. The open list lives in
 * ?list=, alongside the tab, so refreshing keeps it.
 */
export function ListsPanel({ householdId }: { householdId: string }) {
    const { lists, items, myPersonId, loading, error, refresh } = useLists(householdId);
    const access = useAccess(householdId);
    const canManage = access.can('manage_content');

    const [params, setParams] = useSearchParams();
    const [actionError, setActionError] = useState<string | null>(null);

    // Default to the first list, so opening the tab shows something to read
    const requested = params.get('list');
    const selected = lists.find((l) => l.id === requested) ?? lists[0] ?? null;

    function selectList(listId: string | null) {
        const next = new URLSearchParams(params);
        if (listId) next.set('list', listId);
        else next.delete('list');
        setParams(next, { replace: true });
    }

    /** Runs a change, shows any error, and refreshes. Returns true on success. */
    async function run(action: () => Promise<unknown>): Promise<boolean> {
        setActionError(null);
        try {
            await action();
            await refresh();
            return true;
        } catch (err) {
            setActionError(getErrorMessage(err));
            return false;
        }
    }

    async function handleCreate(name: string, makePrivate: boolean): Promise<boolean> {
        setActionError(null);
        try {
            const id = await createList(householdId, name, makePrivate);
            await refresh();
            selectList(id);
            return true;
        } catch (err) {
            setActionError(getErrorMessage(err));
            return false;
        }
    }

    const openCount = (listId: string) =>
        items.filter((i) => i.list_id === listId && !i.checked_at).length;

    return (
        /* A section of the Shopping page, which already carries the h1 */
        <section className="section shopping-tab" aria-labelledby="lists-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="lists-title">
                        Lists
                    </h2>
                    <p className="muted">
                        Anything that isn't a shopping trip: packing, errands, gift ideas.
                    </p>
                </div>
            </div>
            <section className="section" aria-label="Your lists">
                    {error && <Alert tone="error">{error}</Alert>}
                    {actionError && <Alert tone="error">{actionError}</Alert>}

                    <NewListForm onCreate={handleCreate} />

                    {lists.length > 0 && (
                        <nav className="list-picker" aria-label="Your lists">
                            {lists.map((list) => (
                                <button
                                    key={list.id}
                                    type="button"
                                    className={cn('list-tab', list.id === selected?.id && 'list-tab--active')}
                                    aria-pressed={list.id === selected?.id}
                                    onClick={() => selectList(list.id)}
                                >
                                    <span>{list.name}</span>
                                    {isPrivate(list) && <span className="list-tab__private">Private</span>}
                                    <span className="list-tab__count">{openCount(list.id)}</span>
                                </button>
                            ))}
                        </nav>
                    )}
            </section>

            {loading ? (
                <div className="center">
                    <Spinner size="lg" />
                </div>
            ) : !selected ? (
                <p className="muted">No lists yet. Name one above to get started.</p>
            ) : (
                <ListCard
                    key={selected.id}
                    list={selected}
                    items={items.filter((i) => i.list_id === selected.id)}
                    myPersonId={myPersonId}
                    canManage={canManage}
                    run={run}
                    onDeleted={() => selectList(null)}
                />
            )}
        </section>
    );
}

interface NewListFormProps {
    onCreate: (name: string, makePrivate: boolean) => Promise<boolean>;
}

function NewListForm({ onCreate }: NewListFormProps) {
    const [name, setName] = useState('');
    const [makePrivate, setMakePrivate] = useState(false);
    const [busy, setBusy] = useState(false);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        const ok = await onCreate(name, makePrivate);
        setBusy(false);
        if (ok) {
            setName('');
            setMakePrivate(false);
        }
    }

    return (
        <form className="list-new" onSubmit={handleSubmit}>
            <div className="store-add">
                <FormField label="New list" htmlFor="newListName">
                    <Input
                        id="newListName"
                        maxLength={60}
                        placeholder="Packing for the lake, gift ideas, errands"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />
                </FormField>
                <Button type="submit" variant="secondary" loading={busy}>
                    Create list
                </Button>
            </div>
            <label className="share-option">
                <input
                    type="checkbox"
                    checked={makePrivate}
                    onChange={(e) => setMakePrivate(e.target.checked)}
                />
                <span>Just me. Nobody else in the household can see a private list.</span>
            </label>
        </form>
    );
}

interface ListCardProps {
    list: SharedList;
    items: ListItem[];
    myPersonId: string | null;
    canManage: boolean;
    run: (action: () => Promise<unknown>) => Promise<boolean>;
    onDeleted: () => void;
}

function ListCard({ list, items, myPersonId, canManage, run, onDeleted }: ListCardProps) {
    const confirm = useConfirm();
    const isCreator = list.created_by === myPersonId;
    const ownsList = isCreator || canManage;
    const priv = isPrivate(list);
    const [renaming, setRenaming] = useState(false);

    async function handlePrivacy() {
        const message = priv
            ? `Share "${list.name}" with the household? Everyone will be able to see and add to it.`
            : `Make "${list.name}" private? Only you will be able to see it.`;
        if (!await confirm(message)) return;
        void run(() => setListPrivate(list, !priv));
    }

    const open = items.filter((i) => !i.checked_at);
    const checked = items
        .filter((i) => i.checked_at)
        .sort((a, b) => (a.checked_at ?? '').localeCompare(b.checked_at ?? ''));

    async function handleDelete() {
        const count = items.length;
        const detail = count === 0 ? '' : ` Its ${count} item${count === 1 ? '' : 's'} will be removed too.`;
        if (!await confirm(`Delete "${list.name}"?${detail}`)) return;
        if (await run(() => deleteList(list.id))) onDeleted();
    }

    async function handleClear() {
        if (!await confirm(`Remove every checked item from "${list.name}"?`)) return;
        void run(() => clearCheckedListItems(list.id));
    }

    return (
        <section className="section" aria-labelledby={`list-${list.id}`}>
                {renaming ? (
                    <RenameForm
                        initial={list.name}
                        onCancel={() => setRenaming(false)}
                        onSave={async (name) => {
                            const ok = await run(() => renameList(list.id, name));
                            if (ok) setRenaming(false);
                            return ok;
                        }}
                    />
                ) : (
                    <div className="list-card__header">
                        <div className="list-card__title">
                            <h2 className="section-head__title" id={`list-${list.id}`}>
                                {list.name}
                            </h2>
                            <p className="muted list-card__scope">
                                {priv ? 'Private. Only you can see this list.' : 'Shared with the household.'}
                            </p>
                        </div>
                        <div className="list-card__actions">
                            <ShareDialog kind="list" id={list.id} title={list.name} />
                            {ownsList && (
                                <>
                                <Button variant="ghost" size="sm" onClick={() => setRenaming(true)}>
                                    Rename
                                </Button>
                                {isCreator && (
                                    <Button variant="ghost" size="sm" onClick={handlePrivacy}>
                                        {priv ? 'Share with household' : 'Make private'}
                                    </Button>
                                )}
                                <Button variant="ghost" size="sm" onClick={() => void handleDelete()}>
                                    Delete list
                                </Button>
                                </>
                            )}
                        </div>
                    </div>
                )}

                <AddItemForm onAdd={(text) => run(() => addListItem(list.id, text))} />

                {items.length === 0 ? (
                    <p className="empty-line">Nothing on this list yet. Type an item above to add the first one.</p>
                ) : (
                    <RowList label={list.name}>
                        {[...open, ...checked].map((item) => (
                            <ListRow
                                key={item.id}
                                item={item}
                                canDelete={item.created_by === myPersonId || canManage}
                                onToggle={(value) => run(() => setListItemChecked(item.id, value))}
                                onDelete={() => run(() => deleteListItem(item.id))}
                            />
                        ))}
                    </RowList>
                )}

                {ownsList && checked.length > 0 && (
                    <div className="shopping-toolbar">
                        <Button variant="ghost" size="sm" onClick={handleClear}>
                            Clear checked ({checked.length})
                        </Button>
                    </div>
                )}
        </section>
    );
}

interface RenameFormProps {
    initial: string;
    onSave: (name: string) => Promise<boolean>;
    onCancel: () => void;
}

function RenameForm({ initial, onSave, onCancel }: RenameFormProps) {
    const [name, setName] = useState(initial);
    const [busy, setBusy] = useState(false);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        await onSave(name);
        setBusy(false);
    }

    return (
        <form className="store-add" onSubmit={handleSubmit}>
            <FormField label="List name" htmlFor="renameList">
                <Input
                    id="renameList"
                    required
                    maxLength={60}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                />
            </FormField>
            <Button type="submit" loading={busy}>
                Save
            </Button>
            <Button type="button" variant="ghost" onClick={onCancel}>
                Cancel
            </Button>
        </form>
    );
}

function AddItemForm({ onAdd }: { onAdd: (text: string) => Promise<boolean> }) {
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!text.trim()) return;
        setBusy(true);
        const ok = await onAdd(text);
        setBusy(false);
        if (ok) setText('');
    }

    return (
        <form className="store-add" onSubmit={handleSubmit}>
            <FormField label="Add an item" htmlFor="listItemText">
                <Input
                    id="listItemText"
                    maxLength={200}
                    placeholder="Sunscreen"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                />
            </FormField>
            <Button type="submit" loading={busy}>
                Add
            </Button>
        </form>
    );
}

interface ListRowProps {
    item: ListItem;
    canDelete: boolean;
    onToggle: (checked: boolean) => Promise<boolean>;
    onDelete: () => Promise<boolean>;
}

function ListRow({ item, canDelete, onToggle, onDelete }: ListRowProps) {
    const done = Boolean(item.checked_at);

    const inputId = `list-item-${item.id}`;

    return (
        <Row
            ref={revealRow}
            done={done}
            leading={
                <input
                    id={inputId}
                    type="checkbox"
                    checked={done}
                    onChange={(e) => void onToggle(e.target.checked)}
                />
            }
            title={<label htmlFor={inputId}>{item.text}</label>}
            actions={
                canDelete ? (
                    <Button variant="ghost" size="sm" onClick={() => void onDelete()}>
                        Remove
                    </Button>
                ) : undefined
            }
        />
    );
}
