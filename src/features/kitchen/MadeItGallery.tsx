import * as Dialog from '@radix-ui/react-dialog';
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Alert, Button, Input, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import {
    PHOTO_ACCEPT,
    addMadePhoto,
    checkPhoto,
    deleteMadePhoto,
    fetchMadePhotos,
    fetchPhotoLinks,
    setCoverFromPhoto,
    subscribeToMadePhotos,
    type MadePhoto,
} from './recipePhotosApi';

interface MadeItGalleryProps {
    householdId: string;
    recipeId: string;
    recipeTitle: string;
    coverPath: string | null;
    names: Map<string, string>;
    myPersonId: string | null;
    /** Can edit the recipe, so can make a household photo its cover. */
    canEditRecipe: boolean;
    /** Everyone's items: can remove anyone's photo. */
    canModerate: boolean;
    /** Called after the cover changes, so the page reloads the recipe. */
    onCoverChanged: () => Promise<void>;
}

function formatDay(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function MadeItGallery({
    householdId,
    recipeId,
    recipeTitle,
    coverPath,
    names,
    myPersonId,
    canEditRecipe,
    canModerate,
    onCoverChanged,
}: MadeItGalleryProps) {
    const confirm = useConfirm();
    const load = useCallback(async () => {
        const photos = await fetchMadePhotos(recipeId);
        const links = await fetchPhotoLinks(photos.map((p) => p.storage_path));
        return { photos, links };
    }, [recipeId]);
    const { data, error: loadError, refresh } = useAsyncData(['made-photos', recipeId], load);
    const photos = data?.photos ?? [];

    // New photos from anyone in the household appear without a refresh
    useEffect(() => subscribeToMadePhotos(recipeId, () => void refresh()), [recipeId, refresh]);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const [picked, setPicked] = useState<File | null>(null);
    const [pickedUrl, setPickedUrl] = useState<string | null>(null);
    const [caption, setCaption] = useState('');
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [viewing, setViewing] = useState<MadePhoto | null>(null);
    // The thumbnail that opened the viewer, so focus goes back to it on close
    const openedFrom = useRef<HTMLElement | null>(null);

    useEffect(() => {
        return () => {
            if (pickedUrl) URL.revokeObjectURL(pickedUrl);
        };
    }, [pickedUrl]);


    function handlePick(e: ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const problem = checkPhoto(file);
        if (problem) {
            setError(problem);
            return;
        }
        setError(null);
        setPicked(file);
        setPickedUrl(URL.createObjectURL(file));
    }

    function cancelPick() {
        setPicked(null);
        setPickedUrl(null);
        setCaption('');
    }

    async function upload(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!picked) return;
        setBusy('upload');
        setError(null);
        try {
            await addMadePhoto(householdId, recipeId, picked, caption);
            cancelPick();
            await refresh();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    async function remove(photo: MadePhoto) {
        if (!await confirm('Remove this photo?')) return;
        setBusy(photo.id);
        setError(null);
        try {
            await deleteMadePhoto(photo.id);
            setViewing(null);
            await refresh();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    async function makeCover(photo: MadePhoto) {
        setBusy(`cover-${photo.id}`);
        setError(null);
        try {
            await setCoverFromPhoto(recipeId, photo.storage_path);
            setViewing(null);
            await onCoverChanged();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    const viewingUrl = viewing ? data?.links.get(viewing.storage_path) : null;

    return (
        <section className="made-it" aria-label={`Photos of ${recipeTitle} from the household`}>
            <header className="made-it__head">
                <div>
                    <h3 className="section-title">From our kitchen</h3>
                    <p className="muted">Made it? Add a photo of how yours turned out.</p>
                </div>
                {!picked && (
                    <Button size="sm" variant="secondary" onClick={() => fileInputRef.current?.click()}>
                        Add your photo
                    </Button>
                )}
                <input ref={fileInputRef} type="file" accept={PHOTO_ACCEPT} hidden onChange={handlePick} />
            </header>

            {(loadError || error) && <Alert tone="error">{error ?? loadError}</Alert>}

            {picked && pickedUrl && (
                <form className="made-it__upload" onSubmit={upload}>
                    <img src={pickedUrl} alt="Your photo, ready to add" className="made-it__preview" />
                    <div className="made-it__upload-fields">
                        <label className="sr-only" htmlFor={`madeCaption-${recipeId}`}>
                            Caption
                        </label>
                        <Input
                            id={`madeCaption-${recipeId}`}
                            maxLength={200}
                            placeholder="Optional caption, like 'Doubled the garlic'"
                            value={caption}
                            onChange={(e) => setCaption(e.target.value)}
                        />
                        <div className="row">
                            <Button type="submit" size="sm" loading={busy === 'upload'}>
                                Add photo
                            </Button>
                            <Button type="button" size="sm" variant="ghost" onClick={cancelPick} disabled={busy === 'upload'}>
                                Cancel
                            </Button>
                        </div>
                    </div>
                </form>
            )}

            {photos.length === 0 ? (
                !picked && <p className="muted made-it__empty">No photos yet. Be the first to share how yours came out.</p>
            ) : (
                <ul className="list-reset made-it__grid">
                    {photos.map((photo) => {
                        const url = data?.links.get(photo.storage_path);
                        const who = names.get(photo.person_id) ?? 'Someone';
                        return (
                            <li key={photo.id} className="made-it__item">
                                <button
                                    type="button"
                                    className="made-it__thumb"
                                    aria-label={`View ${who}'s photo${photo.caption ? `: ${photo.caption}` : ''}`}
                                    onClick={(e) => {
                                        openedFrom.current = e.currentTarget;
                                        setViewing(photo);
                                    }}
                                >
                                    {url ? <img src={url} alt="" loading="lazy" /> : <span className="muted">Loading…</span>}
                                    {photo.storage_path === coverPath && <span className="plate__seal">Cover</span>}
                                </button>
                                <span className="made-it__byline">
                                    {who} · {formatDay(photo.created_at)}
                                </span>
                                {photo.caption && <span className="made-it__caption">{photo.caption}</span>}
                            </li>
                        );
                    })}
                </ul>
            )}

            {/* Radix Dialog: focus stays inside, Escape or a tap outside closes, and focus returns to the photo */}
            <Dialog.Root open={viewing !== null} onOpenChange={(open) => !open && setViewing(null)}>
                <Dialog.Portal>
                    <Dialog.Overlay className="lightbox" />
                    {viewing && (
                        <Dialog.Content
                            className="lightbox__figure"
                            aria-describedby={undefined}
                            onCloseAutoFocus={(event) => {
                                event.preventDefault();
                                if (openedFrom.current?.isConnected) openedFrom.current.focus();
                            }}
                        >
                            <Dialog.Title className="sr-only">
                                {`${names.get(viewing.person_id) ?? 'Someone'}'s photo of ${recipeTitle}`}
                            </Dialog.Title>
                            {viewingUrl && <img src={viewingUrl} alt={viewing.caption ?? `${recipeTitle}, as made by the household`} />}
                            <div className="lightbox__caption">
                                <span>
                                    <strong>{names.get(viewing.person_id) ?? 'Someone'}</strong> · {formatDay(viewing.created_at)}
                                    {viewing.caption && <> · {viewing.caption}</>}
                                </span>
                                <span className="lightbox__actions">
                                    {canEditRecipe && viewing.storage_path !== coverPath && (
                                        <Button size="sm" variant="secondary" loading={busy === `cover-${viewing.id}`} onClick={() => void makeCover(viewing)}>
                                            Use as cover
                                        </Button>
                                    )}
                                    {(viewing.person_id === myPersonId || canModerate) && (
                                        <Button size="sm" variant="ghost" loading={busy === viewing.id} onClick={() => void remove(viewing)}>
                                            Remove
                                        </Button>
                                    )}
                                    <Dialog.Close className="btn btn--ghost btn--sm">Close</Dialog.Close>
                                </span>
                            </div>
                        </Dialog.Content>
                    )}
                </Dialog.Portal>
            </Dialog.Root>
        </section>
    );
}
