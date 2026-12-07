import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeftIcon } from '../../components/icons';
import { Alert, Button, Page, Row, RowList, Spinner, Tabs } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { useHouseholds } from '../households/useHouseholds';
import { listHouseholdMembers } from '../members/memberApi';
import { ConnectionsPanel } from './ConnectionsPanel';
import { MessageSearchBox, MessageSearchResults } from './MessageSearch';
import { NewConversationForm } from './NewConversationForm';
import {
    fetchConnections,
    loadInbox,
    subscribeToAllMessages,
    type Candidate,
    type ConnectionRow,
    type InboxItem,
} from './messagesApi';
import { ThreadView } from './ThreadView';

const NO_INBOX: InboxItem[] = [];
const NO_CONNECTIONS: ConnectionRow[] = [];
const NO_CANDIDATES: Candidate[] = [];

export function MessagesPage() {
    const { conversationId } = useParams<{ conversationId?: string }>();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const { households, loading: householdsLoading } = useHouseholds();

    const [composing, setComposing] = useState(false);

    // The section lives in the address (?tab=connections), so refreshing keeps it
    const tab = params.get('tab') === 'connections' ? 'connections' : 'messages';
    // Search (?q=) replaces the inbox with results; ?m= is the message a result opened
    const query = params.get('q') ?? '';
    const focusMessageId = params.get('m');

    // Waits for households, since inbox labels and the people you can message depend on them
    const loadPage = useCallback(async () => {
        if (householdsLoading) return null;

        const householdNames = new Map(households.map((h) => [h.id, h.name]));
        const [inbox, connections, myPersonId, memberLists] = await Promise.all([
            loadInbox(householdNames),
            fetchConnections(),
            fetchMyPersonId(),
            Promise.all(households.map((h) => listHouseholdMembers(h.id))),
        ]);

        // Everyone you can start a conversation with: accepted connections and household members
        const people = new Map<string, Candidate>();
        for (const c of connections) {
            if (c.status === 'accepted') {
                people.set(c.person_id, { person_id: c.person_id, display_name: c.display_name });
            }
        }
        for (const list of memberLists) {
            for (const m of list) {
                people.set(m.person_id, { person_id: m.person_id, display_name: m.display_name });
            }
        }
        people.delete(myPersonId);
        const candidates = [...people.values()].sort((a, b) => a.display_name.localeCompare(b.display_name));

        return { inbox, connections, myPersonId, candidates };
    }, [households, householdsLoading]);

    const { data, error, refresh } = useAsyncData(
        ['messages-page', householdsLoading, households.map((h) => `${h.id}:${h.name}`).join('|')],
        loadPage,
    );
    const inbox = data?.inbox ?? NO_INBOX;
    const connections = data?.connections ?? NO_CONNECTIONS;
    const candidates = data?.candidates ?? NO_CANDIDATES;
    const myPersonId = data?.myPersonId ?? null;

    // Keep previews and unread counts current as messages arrive in any conversation
    useEffect(() => {
        if (householdsLoading) return;
        return subscribeToAllMessages(() => void refresh());
    }, [refresh, householdsLoading]);

    if (!data && !error) {
        return (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }

    const active = inbox.find((item) => item.id === conversationId);
    const incomingCount = connections.filter((c) => c.status === 'pending' && c.incoming).length;

    return (
        <Page
            eyebrow="Connect"
            title="Messages"
            purpose="Conversations with your household, and with the people you've connected to."
            frame="wide"
        >
            <Tabs
                label="Message sections"
                items={[
                    { key: 'messages', label: 'Conversations' },
                    {
                        key: 'connections',
                        label: incomingCount > 0 ? `Connections (${incomingCount})` : 'Connections',
                    },
                ]}
                value={tab}
                onChange={(key) => setParams(key === 'connections' ? { tab: key } : {}, { replace: true })}
                actions={
                    tab === 'messages' && (
                        <Button variant="secondary" size="sm" onClick={() => setComposing((open) => !open)}>
                            {composing ? 'Close' : 'New conversation'}
                        </Button>
                    )
                }
            >
                {error && <Alert tone="error">{error}</Alert>}

                {tab === 'connections' ? (
                    <ConnectionsPanel connections={connections} onChanged={refresh} />
                ) : composing ? (
                    <NewConversationForm
                        households={households}
                        candidates={candidates}
                        onCancel={() => setComposing(false)}
                        onCreated={async (id) => {
                            setComposing(false);
                            await refresh();
                            navigate(`/messages/${id}`);
                        }}
                    />
                ) : (
                    // On phones only one pane shows: the list, or the open conversation
                    <div className={cn('messages-layout', conversationId && 'messages-layout--thread-open')}>
                        <aside className="inbox" aria-label="Conversations">
                            <MessageSearchBox />
                            {query ? (
                                <MessageSearchResults query={query} inbox={inbox} activeMessageId={focusMessageId} />
                            ) : inbox.length === 0 ? (
                                <p className="empty-line">
                                    No conversations yet. Start one, or connect with someone first.
                                </p>
                            ) : (
                                <RowList label="Conversations" className="inbox-list">
                                    {inbox.map((item) => {
                                        // The open conversation is being read, so it never shows a count
                                        const unread = item.id === conversationId ? 0 : item.unread;

                                        return (
                                            <Row
                                                key={item.id}
                                                className={cn(
                                                    'inbox-row',
                                                    unread > 0 && 'inbox-row--unread',
                                                    item.id === conversationId && 'ledger-row--current',
                                                )}
                                                title={
                                                    <Link
                                                        to={`/messages/${item.id}`}
                                                        className="inbox-row__link"
                                                        aria-label={unread > 0 ? `${item.label} ${unread} unread` : undefined}
                                                    >
                                                        {item.label}
                                                    </Link>
                                                }
                                                meta={item.lastBody ?? 'No messages yet'}
                                                figure={
                                                    unread > 0 ? (
                                                        <span className="unread-badge" aria-hidden="true">
                                                            {unread > 99 ? '99+' : unread}
                                                        </span>
                                                    ) : undefined
                                                }
                                            />
                                        );
                                    })}
                                </RowList>
                            )}
                        </aside>

                        <section className="thread-pane">
                            {conversationId && (
                                <Link
                                    to={query ? `/messages?q=${encodeURIComponent(query)}` : '/messages'}
                                    className="link messages-back"
                                >
                                    <ChevronLeftIcon />
                                    {query ? 'Search results' : 'All conversations'}
                                </Link>
                            )}
                            {!conversationId ? (
                                <p className="empty-line">Pick a conversation to read it.</p>
                            ) : !active || myPersonId === null ? (
                                <Alert tone="error">That conversation isn't available to you.</Alert>
                            ) : (
                                <ThreadView
                                    key={conversationId}
                                    conversationId={conversationId}
                                    label={active.label}
                                    myPersonId={myPersonId}
                                    onActivity={refresh}
                                    focusMessageId={focusMessageId}
                                />
                            )}
                        </section>
                    </div>
                )}
            </Tabs>
        </Page>
    );
}
