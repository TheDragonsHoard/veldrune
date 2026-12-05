import { useState, type Dispatch, type SetStateAction } from 'react';
import { getErrorMessage } from '../../lib/auth';
import { editMessage, type Message } from './messagesApi';
import { canSaveEdit } from './threadState';

interface Options {
    setMessages: Dispatch<SetStateAction<Message[]>>;
    setError: (message: string | null) => void;
    /** Called after a save, so the inbox preview and badges catch up. */
    onActivity: () => Promise<void>;
}

/** The part of a text area's key event the editor needs. */
export interface EditKeyEvent {
    key: string;
    shiftKey: boolean;
    preventDefault(): void;
}

/**
 * Editing one of your own messages: which message, its draft, saving, and
 * Enter to save / Escape to cancel. ThreadView keeps only the thread itself.
 */
export function useMessageEditing({ setMessages, setError, onActivity }: Options) {
    const [editingId, setEditingId] = useState<string | null>(null);
    const [draft, setDraft] = useState('');
    const [saving, setSaving] = useState(false);

    function start(message: Message) {
        setError(null);
        setEditingId(message.id);
        setDraft(message.body);
    }

    function cancel() {
        setEditingId(null);
        setDraft('');
    }

    async function save(message: Message) {
        const body = draft.trim();
        if (!canSaveEdit(message, draft) || saving) return;
        if (body === message.body) {
            cancel();
            return;
        }

        setSaving(true);
        setError(null);
        try {
            const saved = await editMessage(message.id, body);
            setMessages((prev) => prev.map((m) => (m.id === saved.id ? { ...m, ...saved } : m)));
            cancel();
            // The inbox preview may show this message
            await onActivity();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    }

    // Enter saves, Shift+Enter adds a line, Escape cancels
    function onKeyDown(e: EditKeyEvent, message: Message) {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void save(message);
        } else if (e.key === 'Escape') {
            e.preventDefault();
            cancel();
        }
    }

    return {
        editingId,
        draft,
        saving,
        setDraft,
        canSave: (message: Message) => canSaveEdit(message, draft),
        start,
        cancel,
        save,
        onKeyDown,
    };
}
