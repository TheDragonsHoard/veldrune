import { useState } from 'react';
import { Alert, Button, Caps, Row, RowList, useConfirm } from '../../components/ui';
import { KIND_LABELS, TIME_LABELS, WEEKDAY_SHORT, deleteRoutine, type Routine } from './petsApi';
import { usePetAction } from './usePetAction';
import type { PetsData } from './usePets';
import { RoutineForm } from './RoutineForm';

interface RoutinesManagerProps {
    householdId: string;
    data: PetsData;
}

function scheduleText(r: Routine): string {
    const when =
        r.frequency === 'daily'
            ? 'Every day'
            : (r.weekdays ?? []).map((d) => WEEKDAY_SHORT[d]).join(', ');
    return `${TIME_LABELS[r.time_of_day]} · ${when}${r.active ? '' : ' · Off'}`;
}

/** Each pet's care schedule, with New task and Edit in place. Pets are on their own tab. */
export function RoutinesManager({ householdId, data }: RoutinesManagerProps) {
    const confirm = useConfirm();
    const [editingRoutine, setEditingRoutine] = useState<Routine | 'new' | null>(null);
    const { busy, notice, setNotice, run } = usePetAction(data.refresh);

    async function removeRoutine(routine: Routine) {
        if (!await confirm(`Delete "${routine.title}"? Past entries stay in the history.`)) return;
        void run(`del-${routine.id}`, () => deleteRoutine(routine.id), `${routine.title} deleted.`);
    }

    return (
        /* A section of the Pets page, which already carries the h1 */
        <section className="section" aria-labelledby="routines-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="routines-title">
                        Routines
                    </h2>
                    <p className="muted">
                        Each task appears on the Today board on the days it's due. For medication, Veldrune
                        records what was given and when. It doesn't calculate doses, so follow the label or
                        your vet.
                    </p>
                </div>
                {editingRoutine ? undefined : (
                    <Button
                        variant="secondary"
                        size="sm"
                        disabled={data.pets.length === 0}
                        onClick={() => setEditingRoutine('new')}
                    >
                        New task
                    </Button>
                )}
            </div>
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            {data.pets.length === 0 && (
                <p className="muted">Add a pet on the Pets tab first, then its tasks here.</p>
            )}

            {editingRoutine && (
                <RoutineForm
                    householdId={householdId}
                    pets={data.pets}
                    pantry={data.pantry}
                    initial={editingRoutine === 'new' ? null : editingRoutine}
                    onSaved={async (message) => {
                        setEditingRoutine(null);
                        setNotice({ tone: 'success', text: message });
                        await data.refresh();
                    }}
                    onCancel={() => setEditingRoutine(null)}
                />
            )}

            {data.pets.map((pet) => {
                const items = data.routines.filter((r) => r.pet_id === pet.id);

                return (
                    <section key={pet.id} className="section">
                        <header className="section-head section-head--sub">
                            <h2 className="section-head__title">{pet.name}</h2>
                            <span className="section-head__figure">
                                {items.length === 1 ? '1 task' : `${items.length} tasks`}
                            </span>
                        </header>
                        {items.length === 0 ? (
                            <p className="muted">No tasks yet.</p>
                        ) : (
                            <RowList label={`${pet.name}'s tasks`}>
                                {items.map((routine) => (
                                    <Row
                                        key={routine.id}
                                        done={!routine.active}
                                        title={
                                            <>
                                                {routine.title}
                                                <Caps as="span" className="pill pill--kind">
                                                    {KIND_LABELS[routine.kind]}
                                                </Caps>
                                            </>
                                        }
                                        meta={scheduleText(routine)}
                                        actions={
                                            <>
                                                <Button variant="ghost" size="sm" onClick={() => setEditingRoutine(routine)}>
                                                    Edit
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    loading={busy === `del-${routine.id}`}
                                                    onClick={() => removeRoutine(routine)}
                                                >
                                                    Delete
                                                </Button>
                                            </>
                                        }
                                    />
                                ))}
                            </RowList>
                        )}
                    </section>
                );
            })}
        </section>
    );
}
