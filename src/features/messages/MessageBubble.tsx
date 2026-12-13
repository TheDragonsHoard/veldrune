import { formatMomentDateTime } from '../../lib/dates';
import * as Popover from '@radix-ui/react-popover';
import type { KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { Caps } from '../../components/ui';
import { cn } from '../../lib/cn';
import { AttachmentList } from './AttachmentList';
import { previewOf, REACTIONS, type Message } from './messagesApi';


/** Where a shared card opens. */
function sharedLink(m: Message): string | null {
    if (!m.shared_household_id || !m.shared_id) return null;
    const h = `/h/${m.shared_household_id}`;
    if (m.shared_kind === 'recipe') return `${h}/kitchen/${m.shared_id}`;
    if (m.shared_kind === 'list') return `${h}/shopping?tab=lists&list=${m.shared_id}`;
    if (m.shared_kind === 'event') return `${h}/calendar?event=${m.shared_id}`;
    return null;
}

const KIND_LABELS = { recipe: 'Recipe', list: 'List', event: 'Event' } as const;

interface Props {
    message: Message;
    mine: boolean;
    names: Map<string, string>;
    myPersonId: string;
    /** The message this one replies to: loaded, gone (deleted), or not yet known. */
    quoted: Message | 'gone' | undefined;
    /** People whose latest read is this message. */
    seen: string[];
    highlighted: boolean;
    editing: boolean;
    editDraft: string;
    savingEdit: boolean;
    canSaveEdit: boolean;
    onEditDraft: (text: string) => void;
    onEditKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
    onSaveEdit: () => void;
    onCancelEdit: () => void;
    onStartEdit: () => void;
    onDelete: () => void;
    onReply: () => void;
    onReact: (emoji: string) => void;
    onPin: () => void;
    onJump: (messageId: string) => void;
}

/** One message: the quoted reply, files, text or a shared card, reactions, actions and who has read it. */
export function MessageBubble(props: Props) {
    const { message, mine, names, myPersonId, quoted, seen, highlighted, editing } = props;
    const attachments = message.attachments ?? [];
    const reactions = Object.entries(message.reactions).filter(([, people]) => people.length > 0);
    const nameOf = (id: string) => (id === myPersonId ? 'You' : (names.get(id) ?? 'Someone'));
    const link = sharedLink(message);

    return (
        <div id={`msg-${message.id}`} className={cn('message', mine && 'message--mine', highlighted && 'message--highlight')}>
            <div className={cn('bubble', mine && 'bubble--mine', editing && 'bubble--editing')}>
                {!mine && <span className="bubble__name">{names.get(message.sender_id) ?? 'Someone'}</span>}
                {message.pinned_at && <span className="bubble__pinned">Pinned{message.pinned_by ? ` by ${nameOf(message.pinned_by)}` : ''}</span>}

                {message.reply_to_id && (
                    <button
                        type="button"
                        className="bubble__quote"
                        disabled={quoted === 'gone' || quoted === undefined}
                        onClick={() => props.onJump(message.reply_to_id!)}
                    >
                        {quoted === 'gone' || quoted === undefined ? (
                            <span>{quoted === 'gone' ? 'A deleted message' : 'Loading…'}</span>
                        ) : (
                            <>
                                <strong>{nameOf(quoted.sender_id)}</strong>
                                <span className="bubble__quote-text">{previewOf(quoted)}</span>
                            </>
                        )}
                    </button>
                )}

                {attachments.length > 0 && <AttachmentList attachments={attachments} />}

                {message.shared_kind && message.shared_title && (
                    <div className="shared-card">
                        <Caps as="span" className="shared-card__kind">
                            {KIND_LABELS[message.shared_kind]}
                        </Caps>
                        {link ? (
                            <Link to={link} className="shared-card__title">
                                {message.shared_title}
                            </Link>
                        ) : (
                            <span className="shared-card__title">{message.shared_title}</span>
                        )}
                        {message.shared_detail && <span className="shared-card__detail">{message.shared_detail}</span>}
                    </div>
                )}

                {editing ? (
                    <textarea
                        className="input bubble__edit"
                        rows={3}
                        maxLength={4000}
                        aria-label="Edit message. Enter saves, Escape cancels."
                        autoFocus
                        value={props.editDraft}
                        onChange={(e) => props.onEditDraft(e.target.value)}
                        onKeyDown={props.onEditKeyDown}
                    />
                ) : (
                    message.body && <p className="bubble__text">{message.body}</p>
                )}

                <span className="bubble__meta">
                    {formatMomentDateTime(message.created_at)}
                    {message.edited_at && <span title={`Edited ${formatMomentDateTime(message.edited_at)}`}>(edited)</span>}
                    {editing && (
                        <>
                            <button type="button" className="bubble__delete" disabled={props.savingEdit || !props.canSaveEdit} onClick={props.onSaveEdit}>
                                {props.savingEdit ? 'Saving…' : 'Save'}
                            </button>
                            <button type="button" className="bubble__delete" disabled={props.savingEdit} onClick={props.onCancelEdit}>
                                Cancel
                            </button>
                        </>
                    )}
                </span>
            </div>

            {reactions.length > 0 && (
                <ul className="list-reset reactions" aria-label="Reactions">
                    {reactions.map(([emoji, people]) => {
                        const minePressed = people.includes(myPersonId);
                        const who = people.map(nameOf).join(', ');
                        return (
                            <li key={emoji}>
                                <button
                                    type="button"
                                    className={cn('reaction', minePressed && 'reaction--mine')}
                                    aria-pressed={minePressed}
                                    aria-label={`${emoji} ${people.length} from ${who}. ${minePressed ? 'Take yours back' : 'Add yours'}`}
                                    title={who}
                                    onClick={() => props.onReact(emoji)}
                                >
                                    <span aria-hidden="true">{emoji}</span> {people.length}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}

            {!editing && (
                <div className="message__actions">
                    <button type="button" className="bubble__delete" onClick={props.onReply}>
                        Reply
                    </button>
                    <Popover.Root>
                        <Popover.Trigger asChild>
                            <button type="button" className="bubble__delete">
                                React
                            </button>
                        </Popover.Trigger>
                        <Popover.Portal>
                            <Popover.Content className="popover reaction-picker" sideOffset={4} aria-label="Pick a reaction">
                                {REACTIONS.map((emoji) => (
                                    <Popover.Close asChild key={emoji}>
                                        <button
                                            type="button"
                                            className={cn('reaction-picker__emoji', message.reactions[emoji]?.includes(myPersonId) && 'reaction--mine')}
                                            aria-label={`React with ${emoji}`}
                                            onClick={() => props.onReact(emoji)}
                                        >
                                            {emoji}
                                        </button>
                                    </Popover.Close>
                                ))}
                            </Popover.Content>
                        </Popover.Portal>
                    </Popover.Root>
                    <button type="button" className="bubble__delete" onClick={props.onPin}>
                        {message.pinned_at ? 'Unpin' : 'Pin'}
                    </button>
                    {mine && (
                        <>
                            <button type="button" className="bubble__delete" onClick={props.onStartEdit}>
                                Edit
                            </button>
                            <button type="button" className="bubble__delete" onClick={props.onDelete}>
                                Delete
                            </button>
                        </>
                    )}
                </div>
            )}

            {seen.length > 0 && <span className="message__seen">Seen by {seen.map(nameOf).join(', ')}</span>}
        </div>
    );
}
