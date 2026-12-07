import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SearchIcon } from '../../components/icons';
import { Alert, Input, Row, RowList, Spinner } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useAsyncData } from '../../lib/useAsyncData';
import type { InboxItem } from './messagesApi';
import { searchMessages } from './threadExtras';

/** The search box above the inbox. The query lives in ?q=, so a refresh or the back button keeps the results. */
export function MessageSearchBox() {
    const [params, setParams] = useSearchParams();
    const committed = params.get('q') ?? '';
    const [text, setText] = useState(committed);

    // Search once typing pauses, rather than on every key
    useEffect(() => {
        if (text.trim() === committed) return;
        const timer = window.setTimeout(() => {
            setParams(
                (prev) => {
                    const next = new URLSearchParams(prev);
                    if (text.trim()) next.set('q', text.trim());
                    else next.delete('q');
                    next.delete('m');
                    return next;
                },
                { replace: true },
            );
        }, 300);
        return () => window.clearTimeout(timer);
    }, [text, committed, setParams]);

    return (
        <div className="message-search">
            <label className="sr-only" htmlFor="messageSearch">
                Search messages
            </label>
            <SearchIcon />
            <Input id="messageSearch" type="search" placeholder="Search messages" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
    );
}

/** Marks each searched word in the text. */
function Highlighted({ text, query }: { text: string; query: string }) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return <>{text}</>;
    const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
    return (
        <>
            {text.split(pattern).map((part, i) => (words.includes(part.toLowerCase()) ? <mark key={i}>{part}</mark> : <span key={i}>{part}</span>))}
        </>
    );
}

/** Around the first match, so long messages show the part that matched. */
function snippet(body: string, query: string): string {
    const first = query.toLowerCase().split(/\s+/).find(Boolean) ?? '';
    const at = body.toLowerCase().indexOf(first);
    if (body.length <= 140 || at < 60) return body.length > 140 ? `${body.slice(0, 139)}…` : body;
    const start = Math.max(0, at - 50);
    return `…${body.slice(start, start + 130)}${start + 130 < body.length ? '…' : ''}`;
}

/** Search results in place of the inbox while there's a query. */
export function MessageSearchResults({ query, inbox, activeMessageId }: { query: string; inbox: InboxItem[]; activeMessageId: string | null }) {
    const load = useCallback(() => searchMessages(query), [query]);
    const { data, loading, error } = useAsyncData(['message-search', query], load);
    const labels = new Map(inbox.map((i) => [i.id, i.label]));

    if (query.length < 2) return <p className="muted">Type at least two letters.</p>;
    if (error) return <Alert tone="error">{error}</Alert>;
    if (loading) return <Spinner />;
    const hits = data ?? [];
    return (
        <div className="search-results">
            <p className="section__note search-results__count" aria-live="polite">
                {hits.length === 0 ? 'No messages match.' : hits.length === 50 ? 'The 50 newest matches' : `${hits.length} match${hits.length === 1 ? '' : 'es'}`}
            </p>
            <RowList label="Search results" className="search-results__list">
                {hits.map((hit) => (
                    <Row
                        key={hit.id}
                        className={cn('search-result', hit.id === activeMessageId && 'ledger-row--current')}
                        title={
                            <Link
                                to={`/messages/${hit.conversation_id}?q=${encodeURIComponent(query)}&m=${hit.id}`}
                                className="search-result__link"
                            >
                                {labels.get(hit.conversation_id) ?? 'Conversation'}
                            </Link>
                        }
                        meta={<Highlighted text={snippet(hit.body, query)} query={query} />}
                        figure={
                            <span className="search-results__when">
                                {new Date(hit.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                            </span>
                        }
                    />
                ))}
            </RowList>
        </div>
    );
}
