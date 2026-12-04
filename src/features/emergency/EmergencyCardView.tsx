import type { ReactNode } from 'react';
import { PhoneIcon } from '../../components/icons';
import { ALLERGY_OPTIONS, CONDITION_OPTIONS, DIET_OPTIONS } from '../health/rules';
import type { EmergencyPerson } from './emergencyApi';
import { ageText, cardIsBlank, dateText, telHref, type CardPerson } from './emergencyMath';

const labelOf = (options: readonly { key: string; label: string }[], key: string) => options.find((o) => o.key === key)?.label ?? key;

function Row({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="emergency-card__row">
            <dt>{label}</dt>
            <dd>{children}</dd>
        </div>
    );
}

function People({ people, kind }: { people: CardPerson[]; kind: string }) {
    return (
        <ul className="list-reset emergency-card__people">
            {people.map((p, i) => (
                <li key={`${p.name}-${i}`}>
                    <span>
                        <strong>{p.name}</strong>
                        {p.relation && <span className="muted"> · {p.relation}</span>}
                    </span>
                    {p.phone && (
                        <a className="emergency-card__call" href={telHref(p.phone)} aria-label={`Call ${p.name}, ${kind}, ${p.phone}`}>
                            <PhoneIcon />
                            {p.phone}
                        </a>
                    )}
                </li>
            ))}
        </ul>
    );
}

/**
 * One person's card as a reader sees it: who they are, allergies first
 * (always shown), then whatever the person allowed, then who to call.
 * A card that isn't shared still shows the allergies the household knows.
 */
export function EmergencyCardView({ person, actions }: { person: EmergencyPerson; actions?: ReactNode }) {
    const card = person.visible ? person.card : null;
    const age = card?.date_of_birth ? ageText(card.date_of_birth, new Date()) : null;
    const allergies = person.allergies.map((a) => labelOf(ALLERGY_OPTIONS, a));
    const conditions = [...person.conditions.map((c) => labelOf(CONDITION_OPTIONS, c)), ...person.custom_conditions];
    const diets = person.diets.map((d) => labelOf(DIET_OPTIONS, d));
    const headingId = `emergency-${person.person_id}`;

    return (
        <article className="emergency-card" aria-labelledby={headingId}>
            <header className="emergency-card__head">
                <div>
                    <h2 id={headingId} className="emergency-card__name">
                        {person.display_name}
                        {card?.pronouns && <span className="emergency-card__pronouns"> ({card.pronouns})</span>}
                    </h2>
                    {card?.date_of_birth && (
                        <p className="muted emergency-card__born">
                            Born {dateText(card.date_of_birth)}
                            {age ? ` · ${age}` : ''}
                        </p>
                    )}
                </div>
                <div className="emergency-card__badges">
                    {card?.blood_type && <span className="emergency-badge">Blood type {card.blood_type}</span>}
                    {card?.organ_donor === true && <span className="emergency-badge">Organ donor</span>}
                    {actions}
                </div>
            </header>

            <div className={allergies.length ? 'emergency-card__allergies' : 'emergency-card__allergies emergency-card__allergies--none'}>
                <strong>Allergies:</strong> {allergies.length ? allergies.join(', ') : 'None recorded'}
            </div>

            {!person.visible && !person.can_edit && (
                <p className="muted">No emergency card is shared with you. The allergies above come from Diet and health.</p>
            )}
            {person.can_edit && cardIsBlank(card) && <p className="muted">Not filled in yet.</p>}

            <dl className="emergency-card__list">
                {conditions.length > 0 && <Row label="Health conditions">{conditions.join(', ')}</Row>}
                {person.medicines && (
                    <Row label="Medicines">
                        {person.medicines.length ? (
                            <ul className="list-reset emergency-card__meds">
                                {person.medicines.map((m) => (
                                    <li key={m.name}>
                                        <strong>{m.name}</strong>
                                        {m.dose && ` · ${m.dose}`}
                                        {m.as_needed && ' · as needed'}
                                        {m.instructions && <span className="muted"> · {m.instructions}</span>}
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            'None recorded'
                        )}
                    </Row>
                )}
                {card?.medical_notes && <Row label="Medical notes">{card.medical_notes}</Row>}
                {card?.language && <Row label="Language">{card.language}</Row>}
                {card?.communication && <Row label="Communication and support">{card.communication}</Row>}
                {diets.length > 0 && <Row label="Diet">{diets.join(', ')}</Row>}
                {person.avoid.length > 0 && <Row label="Also avoids">{person.avoid.join(', ')}</Row>}
                {card?.wishes && <Row label="Wishes and documents">{card.wishes}</Row>}
                {card && card.contacts.length > 0 && (
                    <Row label="Emergency contacts">
                        <People people={card.contacts} kind="emergency contact" />
                    </Row>
                )}
                {card && card.doctors.length > 0 && (
                    <Row label="Doctors">
                        <People people={card.doctors} kind="doctor" />
                    </Row>
                )}
                {card?.hospital && <Row label="Preferred hospital">{card.hospital}</Row>}
                {card?.pharmacy && <Row label="Pharmacy">{card.pharmacy}</Row>}
                {(card?.insurance_provider || card?.insurance_member_id || card?.insurance_group) && (
                    <Row label="Insurance">
                        {[card.insurance_provider, card.insurance_member_id && `Member ID ${card.insurance_member_id}`, card.insurance_group && `Group ${card.insurance_group}`]
                            .filter(Boolean)
                            .join(' · ')}
                    </Row>
                )}
            </dl>
            {card?.updated_at && (
                <p className="muted emergency-card__updated">
                    Updated {new Date(card.updated_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                </p>
            )}
        </article>
    );
}
