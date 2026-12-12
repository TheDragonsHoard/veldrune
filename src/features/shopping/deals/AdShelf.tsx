import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Button, DialogCloseButton, Row, RowList } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { revealRow } from '../../../lib/listReveal';
import { formatCents } from '../../../lib/money';

/** One price a Quick look shows, ready to add to the list. */
export interface AdQuickItem {
    id: string;
    name: string;
    brand: string | null;
    priceCents: number;
    regularCents: number | null;
    imageUrl: string | null;
}

/** One ad on the shelf: Kroger's own week, or a store's flyer. */
export interface AdCardData {
    storeId: string;
    name: string;
    /** The flyer's dates, or when Kroger's ad was fetched. */
    dates: string | null;
    count: number;
    /** The flyer's own thumbnail. */
    thumbnail: string | null;
    /** Product cutouts, for an ad with no thumbnail of its own. */
    cuts: string[];
    /** The first few prices a Quick look lists. */
    quick: AdQuickItem[];
}

interface AdShelfProps {
    ads: AdCardData[];
    /** The ad open below the shelf (?place=), if any. */
    openStoreId: string | null;
    onOpen: (storeId: string) => void;
    onClose: () => void;
    onQuickAdd: (storeId: string, item: AdQuickItem) => Promise<void>;
    /** Whether a search is on, so the note can say the counts are narrowed. */
    searching: boolean;
}

/**
 * This week's ads as cards (Dec 8, 2026): one per store with sales here, each
 * with its flyer's thumbnail (or a few of its product photos), the week it
 * covers and how many prices it holds. Quick look reads a few of them without
 * leaving the shelf; Open the ad lists the whole thing below.
 */
export function AdShelf({ ads, openStoreId, onOpen, onClose, onQuickAdd, searching }: AdShelfProps) {
    const [quickId, setQuickId] = useState<string | null>(null);
    const quick = ads.find((ad) => ad.storeId === quickId) ?? null;

    return (
        <section className="section" aria-labelledby="ad-shelf">
            <div className="section-head">
                <h2 className="section-head__title" id="ad-shelf">
                    This week's ads
                </h2>
                <span className="section-head__figure">
                    {ads.length} {ads.length === 1 ? 'ad' : 'ads'}
                </span>
            </div>
            <p className="section__note">
                One card for each ad{searching ? ', counted after your search' : ''}. Quick look reads a few prices;
                open one to see everything in it.
            </p>
            {ads.length === 0 ? (
                <p className="empty-line">
                    {searching ? 'Nothing on sale matches that search.' : 'No ads came back for your stores yet.'}
                </p>
            ) : (
                <ul className="ad-shelf">
                    {ads.map((ad) => {
                        const open = openStoreId === ad.storeId;
                        return (
                            <li key={ad.storeId} className="ad-shelf__item">
                                <article ref={revealRow} className={open ? 'ad-card ad-card--open' : 'ad-card'}>
                                    <div className="ad-card__art">
                                        {ad.thumbnail ? (
                                            <img
                                                className="ad-card__thumb"
                                                src={ad.thumbnail}
                                                alt=""
                                                loading="lazy"
                                                referrerPolicy="no-referrer"
                                            />
                                        ) : ad.cuts.length > 0 ? (
                                            <div className="ad-card__cuts">
                                                {ad.cuts.map((src) => (
                                                    <img
                                                        key={src}
                                                        src={src}
                                                        alt=""
                                                        loading="lazy"
                                                        referrerPolicy="no-referrer"
                                                    />
                                                ))}
                                            </div>
                                        ) : (
                                            <span className="ad-card__blank" aria-hidden="true" />
                                        )}
                                    </div>
                                    <h3 className="ad-card__title">{ad.name}</h3>
                                    <p className="ad-card__meta">
                                        {[ad.dates, `${ad.count} on sale`].filter(Boolean).join(' · ')}
                                    </p>
                                    {ad.quick.length > 0 && (
                                        <ul className="ad-card__prices" aria-label={`A few prices at ${ad.name}`}>
                                            {ad.quick.slice(0, 3).map((item) => (
                                                <li key={item.id}>
                                                    <span className="ad-card__price-name">{item.name}</span>
                                                    <span className="ad-card__price">
                                                        {formatCents(item.priceCents)}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                    <div className="ad-card__actions">
                                        <Button
                                            size="sm"
                                            variant="secondary"
                                            disabled={ad.quick.length === 0}
                                            onClick={() => setQuickId(ad.storeId)}
                                        >
                                            Quick look
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant={open ? 'primary' : 'ghost'}
                                            aria-pressed={open}
                                            onClick={() => (open ? onClose() : onOpen(ad.storeId))}
                                        >
                                            {open ? 'Close the ad' : 'Open the ad'}
                                        </Button>
                                    </div>
                                </article>
                            </li>
                        );
                    })}
                </ul>
            )}

            {quick && (
                <QuickLook
                    ad={quick}
                    onAdd={(item) => onQuickAdd(quick.storeId, item)}
                    onOpen={() => {
                        setQuickId(null);
                        onOpen(quick.storeId);
                    }}
                    onClose={() => setQuickId(null)}
                />
            )}
        </section>
    );
}

interface QuickLookProps {
    ad: AdCardData;
    onAdd: (item: AdQuickItem) => Promise<void>;
    onOpen: () => void;
    onClose: () => void;
}

/**
 * A few prices from one ad, without leaving the shelf. The full ad is one
 * button away, and anything on the way to it can go straight on the list.
 */
function QuickLook({ ad, onAdd, onOpen, onClose }: QuickLookProps) {
    const [added, setAdded] = useState<string[]>([]);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function add(item: AdQuickItem) {
        setBusy(item.id);
        setError(null);
        try {
            await onAdd(item);
            setAdded((prev) => [...prev, item.id]);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    return (
        <Dialog.Root
            open
            onOpenChange={(next) => {
                if (!next) onClose();
            }}
        >
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Quick look: {ad.name}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        {[ad.dates, `${ad.count} on sale`].filter(Boolean).join(' · ')}. A few of them here; the full ad
                        has the rest.
                    </Dialog.Description>
                    {error && <p className="field__error">{error}</p>}
                    <RowList label={`A few prices from the ${ad.name} ad`}>
                        {ad.quick.map((item) => (
                            <Row
                                key={item.id}
                                leading={
                                    item.imageUrl ? (
                                        <img
                                            className="ad-thumb"
                                            src={item.imageUrl}
                                            alt=""
                                            loading="lazy"
                                            referrerPolicy="no-referrer"
                                        />
                                    ) : undefined
                                }
                                title={item.name}
                                meta={
                                    [item.brand, item.regularCents ? `was ${formatCents(item.regularCents)}` : null]
                                        .filter(Boolean)
                                        .join(' · ') || undefined
                                }
                                figure={formatCents(item.priceCents)}
                                actions={
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        loading={busy === item.id}
                                        disabled={added.includes(item.id)}
                                        onClick={() => void add(item)}
                                    >
                                        {added.includes(item.id) ? 'On the list' : 'Add to list'}
                                    </Button>
                                }
                            />
                        ))}
                    </RowList>
                    <div className="dialog__actions">
                        <Dialog.Close asChild>
                            <Button variant="secondary">Close</Button>
                        </Dialog.Close>
                        <Button onClick={onOpen}>Open the full ad</Button>
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
