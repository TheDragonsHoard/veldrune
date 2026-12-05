import { describe, expect, it } from 'vitest';
import type { Message } from './messagesApi';
import { canSaveEdit, missingQuoteIds, typingNames, upsertMessage } from './threadState';

const message = (patch: Partial<Message>): Message =>
    ({
        id: 'm1',
        conversation_id: 'c1',
        sender_id: 'p1',
        body: 'Hello',
        created_at: '2026-12-04T12:00:00Z',
        edited_at: null,
        attachments: [],
        reactions: {},
        ...patch,
    }) as Message;

describe('canSaveEdit', () => {
    it('needs text unless there is a file to carry the message', () => {
        expect(canSaveEdit(message({}), '  ')).toBe(false);
        expect(canSaveEdit(message({}), 'Changed')).toBe(true);
        expect(
            canSaveEdit(
                message({ attachments: [{ id: 'a1', storage_path: 'c1/a.jpg', file_name: 'a.jpg', mime_type: 'image/jpeg', size_bytes: 1 }] }),
                '',
            ),
        ).toBe(true);
    });
});

describe('missingQuoteIds', () => {
    it('asks once for each reply not on the page or already fetched', () => {
        const list = [message({ id: 'm1', reply_to_id: 'old1' }), message({ id: 'm2', reply_to_id: 'old1' }), message({ id: 'm3', reply_to_id: 'm1' })];
        expect(missingQuoteIds(list, new Map())).toEqual(['old1']);
        expect(missingQuoteIds(list, new Map([['old1', 'gone']]))).toEqual([]);
    });
});

describe('typingNames', () => {
    it('leaves you out and names the rest', () => {
        const typing = new Map([
            ['p1', 1],
            ['p2', 2],
        ]);
        expect(typingNames(typing, 'p1', (id) => (id === 'p2' ? 'Ana' : 'Me'))).toEqual(['Ana']);
    });
});

describe('upsertMessage', () => {
    it('replaces an existing message rather than adding it twice', () => {
        const list = [message({ id: 'm1', body: 'One' })];
        expect(upsertMessage(list, message({ id: 'm1', body: 'Two' }))).toHaveLength(1);
        expect(upsertMessage(list, message({ id: 'm2' }))).toHaveLength(2);
    });
});
