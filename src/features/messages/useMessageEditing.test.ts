// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Message } from './messagesApi';

const { editMessage } = vi.hoisted(() => ({ editMessage: vi.fn() }));

// messagesApi reaches lib/supabase.ts, which tests never load (vitest.config.ts)
vi.mock('./messagesApi', () => ({ editMessage }));
vi.mock('../../lib/auth', () => ({
    getErrorMessage: (err: unknown) => (err instanceof Error ? err.message : String(err)),
}));

import { useMessageEditing } from './useMessageEditing';

function message(overrides: Partial<Message> = {}): Message {
    return {
        id: 'm1',
        conversation_id: 'c1',
        sender_id: 'p1',
        body: 'Hello',
        created_at: '2026-12-04T10:00:00Z',
        edited_at: null,
        reply_to_id: null,
        pinned_at: null,
        pinned_by: null,
        reactions: {},
        shared_kind: null,
        shared_id: null,
        shared_household_id: null,
        shared_title: null,
        shared_detail: null,
        ...overrides,
    };
}

function setup(item = message()) {
    const setMessages = vi.fn();
    const setError = vi.fn();
    const onActivity = vi.fn().mockResolvedValue(undefined);
    const hook = renderHook(() => useMessageEditing({ setMessages, setError, onActivity }));
    return { ...hook, setMessages, setError, onActivity, item };
}

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('useMessageEditing', () => {
    it('starts on a message with its text and clears the last error', () => {
        const { result, setError, item } = setup();
        act(() => result.current.start(item));
        expect(result.current.editingId).toBe('m1');
        expect(result.current.draft).toBe('Hello');
        expect(setError).toHaveBeenCalledWith(null);
    });

    it('cancels back to no message being edited', () => {
        const { result, item } = setup();
        act(() => result.current.start(item));
        act(() => result.current.cancel());
        expect(result.current.editingId).toBeNull();
        expect(result.current.draft).toBe('');
    });

    it('will not save empty text on a message with nothing attached', async () => {
        const { result, item, setMessages } = setup();
        act(() => result.current.start(item));
        act(() => result.current.setDraft('   '));
        await act(async () => {
            await result.current.save(item);
        });
        expect(result.current.canSave(item)).toBe(false);
        expect(editMessage).not.toHaveBeenCalled();
        expect(setMessages).not.toHaveBeenCalled();
        expect(result.current.editingId).toBe('m1');
    });

    it('allows empty text when the message has a file', () => {
        const withFile = message({ attachments: [{ id: 'a1', storage_path: 'c1/a1', file_name: 'photo.jpg', mime_type: 'image/jpeg', size_bytes: 10 }] });
        const { result, item } = setup(withFile);
        act(() => result.current.start(item));
        act(() => result.current.setDraft(''));
        expect(result.current.canSave(item)).toBe(true);
    });

    it('closes without a request when the text did not change', async () => {
        const { result, item, onActivity } = setup();
        act(() => result.current.start(item));
        await act(async () => {
            await result.current.save(item);
        });
        expect(editMessage).not.toHaveBeenCalled();
        expect(onActivity).not.toHaveBeenCalled();
        expect(result.current.editingId).toBeNull();
    });

    it('saves the draft, updates the message and tells the inbox', async () => {
        const saved = message({ body: 'Hello again', edited_at: '2026-12-04T10:05:00Z' });
        editMessage.mockResolvedValue(saved);
        const { result, item, setMessages, onActivity } = setup();
        act(() => result.current.start(item));
        act(() => result.current.setDraft('  Hello again  '));
        await act(async () => {
            await result.current.save(item);
        });

        expect(editMessage).toHaveBeenCalledWith('m1', 'Hello again');
        const update = setMessages.mock.calls[0][0] as (list: Message[]) => Message[];
        expect(update([item])).toEqual([saved]);
        expect(onActivity).toHaveBeenCalledTimes(1);
        expect(result.current.editingId).toBeNull();
        expect(result.current.saving).toBe(false);
    });

    it('shows the error and keeps editing when saving fails', async () => {
        editMessage.mockRejectedValue(new Error('Only the sender can edit this'));
        const { result, item, setError } = setup();
        act(() => result.current.start(item));
        act(() => result.current.setDraft('Changed'));
        await act(async () => {
            await result.current.save(item);
        });

        expect(setError).toHaveBeenCalledWith('Only the sender can edit this');
        expect(result.current.editingId).toBe('m1');
        expect(result.current.draft).toBe('Changed');
        expect(result.current.saving).toBe(false);
    });

    it('saves on Enter and cancels on Escape', async () => {
        editMessage.mockResolvedValue(message({ body: 'Enter saves' }));
        const { result, item } = setup();
        act(() => result.current.start(item));
        act(() => result.current.setDraft('Enter saves'));

        const enter = { key: 'Enter', shiftKey: false, preventDefault: vi.fn() };
        act(() => result.current.onKeyDown(enter, item));
        await act(async () => undefined);
        expect(editMessage).toHaveBeenCalledWith('m1', 'Enter saves');

        act(() => result.current.start(item));
        const escape = { key: 'Escape', shiftKey: false, preventDefault: vi.fn() };
        act(() => result.current.onKeyDown(escape, item));
        expect(escape.preventDefault).toHaveBeenCalled();
        expect(result.current.editingId).toBeNull();
    });
});
