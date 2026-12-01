import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Alert, Button, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import {
    addComment,
    deleteComment,
    editComment,
    fetchComments,
    markRecipeRead,
    subscribeToComments,
    type RecipeComment,
} from './recipeCommentsApi';

interface RecipeDiscussionProps {
    recipeId: string;
    recipeTitle: string;
    names: Map<string, string>;
    myPersonId: string | null;
    /** Everyone's items: can delete anyone's comment. */
    canModerate: boolean;
}

const NO_COMMENTS: RecipeComment[] = [];

function formatWhen(iso: string): string {
    return new Date(iso).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}

export function RecipeDiscussion({ recipeId, recipeTitle, names, myPersonId, canModerate }: RecipeDiscussionProps) {
    const confirm = useConfirm();
    const load = useCallback(() => fetchComments(recipeId), [recipeId]);
    const { data, error: loadError, refresh } = useAsyncData(['recipe-comments', recipeId], load);
    const comments = data ?? NO_COMMENTS;

    const [draft, setDraft] = useState('');
    const [posting, setPosting] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editDraft, setEditDraft] = useState('');
    const [error, setError] = useState<string | null>(null);

    // Reading the discussion clears its bell notification, including for comments
    // that arrive while it's open
    useEffect(() => {
        void markRecipeRead(recipeId).catch(() => undefined);
        return subscribeToComments(recipeId, () => {
            void refresh();
            void markRecipeRead(recipeId).catch(() => undefined);
        });
    }, [recipeId, refresh]);

    async function post() {
        const body = draft.trim();
        if (!body || posting) return;
        setPosting(true);
        setError(null);
        try {
            await addComment(recipeId, body);
            setDraft('');
            await refresh();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setPosting(false);
        }
    }

    function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        void post();
    }

    // Ctrl or Cmd + Enter posts; plain Enter adds a line, since comments run longer than chat
    function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void post();
        }
    }

    async function saveEdit(comment: RecipeComment) {
        const body = editDraft.trim();
        if (!body) return;
        setError(null);
        try {
            await editComment(comment.id, body);
            setEditingId(null);
            await refresh();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    async function remove(comment: RecipeComment) {
        if (!await confirm('Delete this comment?')) return;
        setError(null);
        try {
            await deleteComment(comment.id);
            await refresh();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    return (
        <section className="discussion" aria-label={`Discussion about ${recipeTitle}`}>
            <header className="discussion__head">
                <h3 className="section-title">At the table</h3>
                <p className="muted">
                    Notes, tweaks, and how it went. The person who added this recipe and anyone in the
                    conversation hear about new comments.
                </p>
            </header>

            {(loadError || error) && <Alert tone="error">{error ?? loadError}</Alert>}

            {comments.length === 0 ? (
                <p className="muted discussion__empty">No one has said anything yet. Be the first.</p>
            ) : (
                <ol className="list-reset discussion__list">
                    {comments.map((comment) => {
                        const mine = comment.person_id === myPersonId;
                        const editing = mine && editingId === comment.id;
                        return (
                            <li key={comment.id} className="remark">
                                <div className="remark__head">
                                    <span className="remark__author">{names.get(comment.person_id) ?? 'Someone'}</span>
                                    <span className="remark__when">
                                        {formatWhen(comment.created_at)}
                                        {comment.edited_at && ' · edited'}
                                    </span>
                                </div>

                                {editing ? (
                                    <div className="remark__edit">
                                        <textarea
                                            className="input"
                                            rows={3}
                                            maxLength={2000}
                                            aria-label="Edit your comment"
                                            autoFocus
                                            value={editDraft}
                                            onChange={(e) => setEditDraft(e.target.value)}
                                        />
                                        <div className="row">
                                            <Button size="sm" disabled={!editDraft.trim()} onClick={() => void saveEdit(comment)}>
                                                Save
                                            </Button>
                                            <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                                                Cancel
                                            </Button>
                                        </div>
                                    </div>
                                ) : (
                                    <p className="remark__body">{comment.body}</p>
                                )}

                                {!editing && (mine || canModerate) && (
                                    <div className="remark__actions">
                                        {mine && (
                                            <button
                                                type="button"
                                                className="text-button"
                                                onClick={() => {
                                                    setEditingId(comment.id);
                                                    setEditDraft(comment.body);
                                                }}
                                            >
                                                Edit
                                            </button>
                                        )}
                                        <button type="button" className="text-button" onClick={() => void remove(comment)}>
                                            Delete
                                        </button>
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ol>
            )}

            <form className="discussion__compose" onSubmit={handleSubmit}>
                <label className="sr-only" htmlFor={`comment-${recipeId}`}>
                    Add a comment
                </label>
                <textarea
                    id={`comment-${recipeId}`}
                    className="input"
                    rows={3}
                    maxLength={2000}
                    placeholder="Doubled the garlic and it was perfect…"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleKeyDown}
                />
                <div className="discussion__compose-row">
                    <span className="muted discussion__hint">Ctrl + Enter to post</span>
                    <Button type="submit" size="sm" loading={posting} disabled={!draft.trim()}>
                        Post comment
                    </Button>
                </div>
            </form>
        </section>
    );
}
