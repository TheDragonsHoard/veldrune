import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '../../components/icons';
import { Alert, Button, Card, FormField, Input, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { PHOTO_ACCEPT, checkPhoto } from '../kitchen/recipePhotosApi';
import { useAccess } from '../members';
import { usePlantPeople, type Houseplant, type PlantPhoto } from './houseplantApi';
import { plantName } from './houseplantMath';
import { addPlantPhoto, deletePlantPhoto, setPlantCover, updatePlantPhoto } from './plantPhotosApi';

function localDay(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function longDate(day: string): string {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** A photo file's own date (when the camera wrote it, for most phones), as a day; today if it's in the future. */
function fileDay(file: File): string {
    const today = localDay();
    if (!file.lastModified) return today;
    const d = new Date(file.lastModified);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return day > today ? today : day;
}

/**
 * The plant page's Photos: the household's own pictures of this plant, newest
 * first, as a dated record of how it grows. Any member adds them; whoever added
 * one, or a manager, changes or deletes it; anyone can make one the cover.
 */
export function PlantPhotos({
    householdId,
    plant,
    photos,
    links,
}: {
    householdId: string;
    plant: Houseplant;
    photos: PlantPhoto[];
    links: Map<string, string>;
}) {
    const confirm = useConfirm();
    const { can } = useAccess(householdId);
    const canManage = can('manage_content');
    const { data: me } = useAsyncData(['me', 'person-id'], fetchMyPersonId, undefined, { staleTime: Infinity });
    const people = usePlantPeople(householdId);
    const names = useMemo(() => new Map(people.map((p) => [p.person_id, p.display_name])), [people]);
    const name = plantName(plant);

    const fileInput = useRef<HTMLInputElement>(null);
    const [picked, setPicked] = useState<File | null>(null);
    const [pickedUrl, setPickedUrl] = useState<string | null>(null);
    const [takenOn, setTakenOn] = useState(localDay());
    const [caption, setCaption] = useState('');
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const [viewingId, setViewingId] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);
    const [editDay, setEditDay] = useState('');
    const [editCaption, setEditCaption] = useState('');
    const [viewError, setViewError] = useState<string | null>(null);
    // The thumbnail that opened the viewer, so focus goes back to it on close
    const openedFrom = useRef<HTMLElement | null>(null);

    const index = photos.findIndex((p) => p.id === viewingId);
    const viewing = index >= 0 ? photos[index] : null;

    useEffect(() => {
        return () => {
            if (pickedUrl) URL.revokeObjectURL(pickedUrl);
        };
    }, [pickedUrl]);

    function pick(e: ChangeEvent<HTMLInputElement>) {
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
        setTakenOn(fileDay(file));
    }

    function cancelPick() {
        setPicked(null);
        setPickedUrl(null);
        setCaption('');
    }

    async function upload(e: FormEvent) {
        e.preventDefault();
        if (!picked) return;
        if (!takenOn || takenOn > localDay()) {
            setError('Choose the day the photo was taken, today or earlier.');
            return;
        }
        setBusy('upload');
        setError(null);
        try {
            const id = await addPlantPhoto(householdId, plant.id, picked, takenOn, caption);
            // A plant's first photo of its own becomes its cover
            if (!plant.cover_photo_id && photos.length === 0) await setPlantCover(householdId, plant.id, id);
            cancelPick();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    function open(photo: PlantPhoto, from: HTMLElement) {
        openedFrom.current = from;
        setViewingId(photo.id);
        setEditing(false);
        setViewError(null);
    }

    function move(by: number) {
        const next = photos[index + by];
        if (!next) return;
        setViewingId(next.id);
        setEditing(false);
        setViewError(null);
    }

    async function run(key: string, action: () => Promise<void>) {
        setBusy(key);
        setViewError(null);
        try {
            await action();
        } catch (err) {
            setViewError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    function startEdit(photo: PlantPhoto) {
        setEditDay(photo.taken_on);
        setEditCaption(photo.caption ?? '');
        setEditing(true);
        setViewError(null);
    }

    async function saveEdit(e: FormEvent) {
        e.preventDefault();
        if (!viewing) return;
        if (!editDay || editDay > localDay()) {
            setViewError('Choose the day the photo was taken, today or earlier.');
            return;
        }
        await run('edit', async () => {
            await updatePlantPhoto(householdId, viewing.id, editDay, editCaption);
            setEditing(false);
        });
    }

    async function remove(photo: PlantPhoto) {
        if (!(await confirm('Delete this photo?'))) return;
        await run('delete', async () => {
            await deletePlantPhoto(householdId, photo);
            setViewingId(null);
        });
    }

    const viewingUrl = viewing ? links.get(viewing.storage_path) : null;
    const mayChange = (photo: PlantPhoto) => canManage || (me != null && photo.created_by === me);
    const whoAdded = (photo: PlantPhoto) => (photo.created_by ? (names.get(photo.created_by) ?? 'Former member') : 'Former member');

    return (
        <Card elevated>
            <section className="made-it plant-photos" aria-labelledby="plantPhotosTitle">
                <header className="made-it__head">
                    <div>
                        <h3 id="plantPhotosTitle">Photos</h3>
                        <p className="muted">New leaves, blooms, a repotting: a dated record of how {name} is growing.</p>
                    </div>
                    {!picked && (
                        <Button size="sm" variant="secondary" onClick={() => fileInput.current?.click()}>
                            Add a photo
                        </Button>
                    )}
                    <input ref={fileInput} type="file" accept={PHOTO_ACCEPT} hidden onChange={pick} />
                </header>

                {error && <Alert tone="error">{error}</Alert>}

                {picked && pickedUrl && (
                    <form className="made-it__upload" onSubmit={upload}>
                        <img src={pickedUrl} alt="Your photo, ready to add" className="made-it__preview" />
                        <div className="made-it__upload-fields">
                            <FormField label="Taken on" htmlFor="plantPhotoDay">
                                <Input id="plantPhotoDay" type="date" max={localDay()} value={takenOn} onChange={(e) => setTakenOn(e.target.value)} required />
                            </FormField>
                            <FormField label="Caption (optional)" htmlFor="plantPhotoCaption">
                                <Input
                                    id="plantPhotoCaption"
                                    maxLength={300}
                                    placeholder="First flower spike, after repotting…"
                                    value={caption}
                                    onChange={(e) => setCaption(e.target.value)}
                                />
                            </FormField>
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
                    !picked && <p className="muted made-it__empty">No photos yet. Add one now and then to watch it grow.</p>
                ) : (
                    <ul className="list-reset made-it__grid">
                        {photos.map((photo) => {
                            const url = links.get(photo.storage_path);
                            return (
                                <li key={photo.id} className="made-it__item">
                                    <button
                                        type="button"
                                        className="made-it__thumb"
                                        aria-label={`${photo.id === plant.cover_photo_id ? 'Cover: ' : ''}View the photo from ${longDate(photo.taken_on)}${photo.caption ? `: ${photo.caption}` : ''}`}
                                        onClick={(e) => open(photo, e.currentTarget)}
                                    >
                                        {url ? <img src={url} alt="" loading="lazy" /> : <span className="muted">Loading…</span>}
                                        {photo.id === plant.cover_photo_id && <span className="plate__seal">Cover</span>}
                                    </button>
                                    <span className="made-it__byline">{longDate(photo.taken_on)}</span>
                                    {photo.caption && <span className="made-it__caption">{photo.caption}</span>}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>

            {/* Radix Dialog: focus stays inside, Escape or a tap outside closes, and focus returns to the photo */}
            <Dialog.Root open={viewing !== null} onOpenChange={(isOpen) => !isOpen && setViewingId(null)}>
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
                            onKeyDown={(e) => {
                                if (editing) return;
                                if (e.key === 'ArrowLeft') move(1);
                                if (e.key === 'ArrowRight') move(-1);
                            }}
                        >
                            <Dialog.Title className="sr-only">{`${name}, ${longDate(viewing.taken_on)}`}</Dialog.Title>
                            {viewingUrl && <img src={viewingUrl} alt={viewing.caption ?? `${name} on ${longDate(viewing.taken_on)}`} />}

                            {editing ? (
                                <form className="plant-photo-edit" onSubmit={saveEdit}>
                                    <FormField label="Taken on" htmlFor="plantPhotoEditDay">
                                        <Input id="plantPhotoEditDay" type="date" max={localDay()} value={editDay} onChange={(e) => setEditDay(e.target.value)} required />
                                    </FormField>
                                    <FormField label="Caption" htmlFor="plantPhotoEditCaption">
                                        <Input id="plantPhotoEditCaption" maxLength={300} value={editCaption} onChange={(e) => setEditCaption(e.target.value)} />
                                    </FormField>
                                    <div className="row">
                                        <Button type="submit" size="sm" loading={busy === 'edit'}>
                                            Save
                                        </Button>
                                        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={busy === 'edit'}>
                                            Cancel
                                        </Button>
                                    </div>
                                </form>
                            ) : (
                                <div className="lightbox__caption">
                                    <span>
                                        <strong>{longDate(viewing.taken_on)}</strong> · added by {whoAdded(viewing)}
                                        {viewing.caption && <> · {viewing.caption}</>}
                                    </span>
                                    <span className="lightbox__actions">
                                        {viewing.id === plant.cover_photo_id ? (
                                            <Button size="sm" variant="ghost" loading={busy === 'cover'} onClick={() => void run('cover', () => setPlantCover(householdId, plant.id, null))}>
                                                {plant.photo_url ? 'Use the library photo' : 'Stop using as cover'}
                                            </Button>
                                        ) : (
                                            <Button size="sm" variant="secondary" loading={busy === 'cover'} onClick={() => void run('cover', () => setPlantCover(householdId, plant.id, viewing.id))}>
                                                Make it the cover
                                            </Button>
                                        )}
                                        {mayChange(viewing) && (
                                            <>
                                                <Button size="sm" variant="ghost" onClick={() => startEdit(viewing)}>
                                                    Edit
                                                </Button>
                                                <Button size="sm" variant="ghost" loading={busy === 'delete'} onClick={() => void remove(viewing)}>
                                                    Delete
                                                </Button>
                                            </>
                                        )}
                                        <Dialog.Close className="btn btn--ghost btn--sm">Close</Dialog.Close>
                                    </span>
                                </div>
                            )}

                            {photos.length > 1 && !editing && (
                                <div className="plant-photo-nav">
                                    <Button size="sm" variant="ghost" disabled={index >= photos.length - 1} onClick={() => move(1)}>
                                        <ChevronLeftIcon /> Earlier
                                    </Button>
                                    <span className="muted">
                                        {photos.length - index} of {photos.length}
                                    </span>
                                    <Button size="sm" variant="ghost" disabled={index <= 0} onClick={() => move(-1)}>
                                        Later <ChevronRightIcon />
                                    </Button>
                                </div>
                            )}
                            {viewError && <Alert tone="error">{viewError}</Alert>}
                        </Dialog.Content>
                    )}
                </Dialog.Portal>
            </Dialog.Root>
        </Card>
    );
}
