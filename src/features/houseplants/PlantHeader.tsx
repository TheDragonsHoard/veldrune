import * as Dialog from '@radix-ui/react-dialog';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Card, DialogCloseButton, FormField, Input, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMonthDayYear, localDay } from '../../lib/dates';
import { botanicalName, rankLabel } from '../garden/taxonomy/plantTaxa';
import { removePlantFiles } from './plantPhotosApi';
import { deleteHouseplant, updateHouseplant, type Houseplant, type PlantPhoto } from './houseplantApi';
import { LIGHT_LABELS, type Light } from './houseplantCare';
import { plantName } from './houseplantMath';

/** The plant's photo, name, facts and actions, with the dialog that edits them. */
export function PlantHeader({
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
    const navigate = useNavigate();
    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const written = botanicalName(plant.scientific_name, plant.rank ?? '');
    // The household's own cover photo, else the library's
    const cover = photos.find((p) => p.id === plant.cover_photo_id);
    const coverUrl = cover ? links.get(cover.storage_path) : undefined;

    async function setGone(gone: boolean) {
        if (gone && !(await confirm(`Mark ${plantName(plant)} as gone? Its routines stop reminding anyone; its history is kept.`))) return;
        setBusy(true);
        setError(null);
        try {
            await updateHouseplant(householdId, plant.id, { status: gone ? 'gone' : 'growing' });
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function remove() {
        if (!(await confirm(`Delete ${plantName(plant)}? Its routines, history and photos go too.`))) return;
        setBusy(true);
        try {
            const paths = photos.map((p) => p.storage_path);
            await deleteHouseplant(householdId, plant.id);
            await removePlantFiles(paths);
            navigate(`/h/${householdId}/plants`, { replace: true });
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <Card elevated>
            <div className="plant-head">
                {cover ? (
                    <figure className="plant-head__photo">
                        {coverUrl ? <img src={coverUrl} alt="" /> : <span className="plant-head__placeholder" aria-hidden="true" />}
                        <figcaption>Our photo, {formatMonthDayYear(cover.taken_on)}</figcaption>
                    </figure>
                ) : (
                    plant.photo_url && (
                        <figure className="plant-head__photo">
                            <img src={plant.photo_url} alt="" />
                            {plant.photo_credit && <figcaption>{plant.photo_credit}</figcaption>}
                        </figure>
                    )
                )}
                <Stack gap="sm">
                    <p className="eyebrow">
                        Houseplant{plant.status === 'gone' ? ' · no longer with us' : ''}
                        {plant.rank ? ` · ${rankLabel(plant.rank)}` : ''}
                    </p>
                    <h2 className="crop-title">{plantName(plant)}</h2>
                    <p className="crop-botanical">
                        <i>{written}</i>
                        {plant.cultivar ? ` '${plant.cultivar}'` : ''}
                        {plant.authorship ? <span className="muted"> {plant.authorship}</span> : null}
                    </p>
                    {plant.common_name && plant.nickname && <p className="muted">{plant.common_name}</p>}
                    <dl className="plant-facts">
                        {plant.room && (
                            <div>
                                <dt>Room</dt>
                                <dd>{plant.room}</dd>
                            </div>
                        )}
                        {plant.light_spot && (
                            <div>
                                <dt>Light</dt>
                                <dd>{LIGHT_LABELS[plant.light_spot]}</dd>
                            </div>
                        )}
                        {plant.pot && (
                            <div>
                                <dt>Pot</dt>
                                <dd>{plant.pot}</dd>
                            </div>
                        )}
                        {plant.acquired_on && (
                            <div>
                                <dt>Since</dt>
                                <dd>{formatMonthDayYear(plant.acquired_on)}</dd>
                            </div>
                        )}
                    </dl>
                    {plant.notes && <p className="plant-notes">{plant.notes}</p>}
                    <div className="row">
                        <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                            Edit details
                        </Button>
                        <Button variant="ghost" size="sm" loading={busy} onClick={() => void setGone(plant.status !== 'gone')}>
                            {plant.status === 'gone' ? 'We have it again' : 'Mark as gone'}
                        </Button>
                        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void remove()}>
                            Delete
                        </Button>
                    </div>
                    {error && <Alert tone="error">{error}</Alert>}
                </Stack>
            </div>
            <DetailsDialog householdId={householdId} plant={plant} open={editing} onOpenChange={setEditing} />
        </Card>
    );
}

function DetailsDialog({ householdId, plant, open, onOpenChange }: { householdId: string; plant: Houseplant; open: boolean; onOpenChange: (open: boolean) => void }) {
    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Edit {plantName(plant)}</Dialog.Title>
                    <Dialog.Description className="dialog__description">Where it lives and what you call it.</Dialog.Description>
                    {open && <DetailsForm householdId={householdId} plant={plant} onDone={() => onOpenChange(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function DetailsForm({ householdId, plant, onDone }: { householdId: string; plant: Houseplant; onDone: () => void }) {
    const [nickname, setNickname] = useState(plant.nickname ?? '');
    const [cultivar, setCultivar] = useState(plant.cultivar ?? '');
    const [room, setRoom] = useState(plant.room ?? '');
    const [light, setLight] = useState<Light | ''>(plant.light_spot ?? '');
    const [pot, setPot] = useState(plant.pot ?? '');
    const [acquired, setAcquired] = useState(plant.acquired_on ?? '');
    const [notes, setNotes] = useState(plant.notes ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const blank = (s: string) => (s.trim() ? s.trim() : null);

    async function submit(e: FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await updateHouseplant(householdId, plant.id, {
                nickname: blank(nickname),
                cultivar: blank(cultivar),
                room: blank(room),
                light_spot: light || null,
                pot: blank(pot),
                acquired_on: acquired || null,
                notes: blank(notes),
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form onSubmit={(e) => void submit(e)}>
            <Stack gap="md">
                <div className="chore-form__grid">
                    <FormField label="Nickname" htmlFor="editNick" hint="Optional">
                        <Input id="editNick" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={80} />
                    </FormField>
                    <FormField label="Cultivar or trade name" htmlFor="editCultivar" hint="Optional">
                        <Input id="editCultivar" value={cultivar} onChange={(e) => setCultivar(e.target.value)} maxLength={120} />
                    </FormField>
                    <FormField label="Room" htmlFor="editRoom">
                        <Input id="editRoom" value={room} onChange={(e) => setRoom(e.target.value)} maxLength={60} />
                    </FormField>
                    <FormField label="Light where it sits" htmlFor="editLight">
                        <select id="editLight" className="input" value={light} onChange={(e) => setLight(e.target.value as Light | '')}>
                            <option value="">Not set</option>
                            {(Object.keys(LIGHT_LABELS) as Light[]).map((l) => (
                                <option key={l} value={l}>
                                    {LIGHT_LABELS[l]}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Pot" htmlFor="editPot" hint="Optional">
                        <Input id="editPot" value={pot} onChange={(e) => setPot(e.target.value)} maxLength={80} />
                    </FormField>
                    <FormField label="Since" htmlFor="editSince" hint="Optional">
                        <Input id="editSince" type="date" max={localDay()} value={acquired} onChange={(e) => setAcquired(e.target.value)} />
                    </FormField>
                </div>
                <FormField label="Notes" htmlFor="editNotes">
                    <textarea id="editNotes" className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
                </FormField>
                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        Save
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
