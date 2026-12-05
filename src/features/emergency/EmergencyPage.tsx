import { PrintIcon } from '../../components/icons';
import { Alert, Button, Spinner, Stack } from '../../components/ui';
import { HouseholdShell } from '../households/HouseholdShell';
import { EmergencyCardDialog } from './EmergencyCardForm';
import { EmergencyCardView } from './EmergencyCardView';
import { useEmergencyCards } from './emergencyApi';

export function EmergencyPage() {
    return <HouseholdShell>{(household) => <EmergencyView householdId={household.id} />}</HouseholdShell>;
}

/**
 * Emergency info (emergency_cards_phase56): each person's card, with what to
 * tell someone helping and who to call. Print the cards for the fridge or a
 * wallet; the printed copy is black on white whatever the theme.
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
        <Stack gap="lg">
            <header className="page-heading">
                <p className="eyebrow">Household</p>
                <h2>Emergency info</h2>
                <p className="muted emergency-intro">
                    What a babysitter, a neighbour or a paramedic would need to know. Allergies always show; each person chooses whether the
                    rest of their card, their medicines and their conditions do. Nothing here leaves Veldrune.
                </p>
            </header>

            {people.length === 0 ? (
                <p className="muted">No one is in this household yet.</p>
            ) : (
                <>
                    <div className="row emergency-page__actions">
                        <Button variant="secondary" onClick={() => window.print()}>
                            <PrintIcon />
                            Print the cards
                        </Button>
                    </div>
                    <div className="emergency-list">
                        {people.map((person) => (
                            <EmergencyCardView
                                key={person.person_id}
                                person={person}
                                actions={person.can_edit ? <EmergencyCardDialog person={person} /> : undefined}
                            />
                        ))}
                    </div>
                </>
            )}
        </Stack>
    );
}
