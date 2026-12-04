import { useState } from 'react';
import { PinIcon } from '../../components/icons';
import { previewOf, type Message } from './messagesApi';

interface Props {
    pinned: Message[];
    nameOf: (personId: string) => string;
    onJump: (messageId: string) => void;
}

/** The bar at the top of a thread: how many messages are pinned, opening to a list that jumps to each. */
export function PinnedBar({ pinned, nameOf, onJump }: Props) {
    const [open, setOpen] = useState(false);
    if (pinned.length === 0) return null;
    return (
        <div className="pinned-bar">
            <button type="button" className="pinned-bar__toggle" aria-expanded={open} onClick={() => setOpen((s) => !s)}>
                <PinIcon /> {pinned.length === 1 ? '1 pinned message' : `${pinned.length} pinned messages`}
                <span className="pinned-bar__first">{open ? '' : previewOf(pinned[0])}</span>
            </button>
            {open && (
                <ul className="list-reset pinned-bar__list">
                    {pinned.map((p) => (
                        <li key={p.id}>
                            <button type="button" className="pinned-bar__item" onClick={() => onJump(p.id)}>
                                <strong>{nameOf(p.sender_id)}</strong> {previewOf(p)}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
