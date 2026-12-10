import { Alert, Button, Spinner } from '../../components/ui';
import { PrintIcon } from '../../components/icons';
import { EmergencyCardDialog } from './EmergencyCardForm';
import { EmergencyCardView } from './EmergencyCardView';
import { useEmergencyCards } from './emergencyApi';

/** Emergency cards, as the Health tab's Emergency section. */
export function EmergencyPanel({ householdId }: { householdId: string }) {
    return <EmergencyView householdId={householdId} />;
}

/**
 * Emergency info (emergency_cards_phase56): each person's card, with what to
 * tell someone helping and who to call. Print the cards for the fridge or a
 * wallet; the printed copy is black on white whatever the theme.
 *
 * The cards stay bordered plates (Dec 6, 2026, The Estate Ledger): a card is a
 * thing meant to be cut out or stuck to a fridge, so a frame is the point, while
 * everything around them is ruled like the rest of the app.
 */
function EmergencyView({ householdId }: { householdId: string }) {
    const { data, loading, error } = useEmergencyCards(householdId);

    if (loading) {
        return (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }

    if (error) return <Alert tone="error">{error}</Alert>;

    const people = data ?? [];

    return (
        // The Health page carries the h1 and its tabs; this is the Emergency tab's
        // section, as Meds and the journal are (Dec 9, 2026)
        <section className="section emergency-panel" aria-labelledby="emergency-title">
            <div className="section-head emergency-panel__head">
                <div>
                    <h2 className="section-head__title" id="emergency-title">
                        Emergency info
                    </h2>
                    <p className="muted">
                        What a babysitter, a neighbour or a paramedic would need to know. Allergies always show; each person
                        chooses whether the rest of their card, their medicines and their conditions do. Nothing here leaves
                        Veldrune.
                    </p>
                </div>
                {people.length > 0 && (
                    <Button variant="secondary" onClick={() => window.print()}>
                        <PrintIcon />
                        Print the cards
                    </Button>
                )}
            </div>
            {people.length === 0 ? (
                <p className="empty-line">No one is in this household yet.</p>
            ) : (
                <div className="emergency-list">
                    {people.map((person) => (
                        <EmergencyCardView
                            key={person.person_id}
                            person={person}
                            actions={person.can_edit ? <EmergencyCardDialog person={person} /> : undefined}
                        />
                    ))}
                </div>
            )}
        </section>
    );
}
