import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { DoneIcon, TodoIcon } from '../../components/icons';
import { Alert, Button, Caps, Row, RowList } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { jsonObject } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import { useAccess } from '../members';

interface Progress {
    dismissed: boolean;
    people: boolean;
    diets: boolean;
    store: boolean;
    garden: boolean;
    calendar: boolean;
    push: boolean;
}

type Step = {
    key: Exclude<keyof Progress, 'dismissed'>;
    title: string;
    how: string;
    /** What to have ready when you open it, in one line. */
    needs: string;
    to?: string;
};

function steps(householdId: string): Step[] {
    const base = `/h/${householdId}`;
    return [
        {
            key: 'people',
            title: 'Invite your household',
            how: 'Add people on Manage, with or without a login.',
            needs: 'Their email address and the role each one should have. Someone without an email can be added as a person you manage.',
            to: `${base}/manage`,
        },
        // The ZIP comes before the stores and the calendar: weather, frost dates,
        // store distances and the Today card all read it, so the steps after it work
        {
            key: 'garden',
            title: 'Where we live',
            how: 'Set your ZIP and how far you will travel on Manage, under Household location. The weather, frost dates and store distances use it.',
            needs: 'Your ZIP code, and how far you will drive to shop (1 to 100 miles; 25 is a fair start).',
            to: `${base}/manage`,
        },
        {
            key: 'diets',
            title: 'Add diets and allergies',
            how: 'On Manage, under Diet and health, so recipes are flagged for everyone.',
            needs: 'Each person\u2019s diets, allergies and anything a doctor has told them to avoid. Conditions stay private unless the person shares them.',
            to: `${base}/manage`,
        },
        {
            key: 'store',
            title: 'Pick your stores',
            how: 'Find the shops near you on Shopping, under Our stores.',
            needs: 'Nothing but the ZIP from the step above. Follow the shops you use, and choose the branch you shop at most.',
            to: `${base}/shopping?tab=stores`,
        },
        {
            key: 'calendar',
            title: 'Connect Google Calendar',
            how: 'Use Connect Google on the Calendar tab.',
            needs: 'The Google account whose calendar the household will share. Everything on it becomes visible to everyone here.',
        },
        {
            key: 'push',
            title: 'Turn on phone notifications',
            how: 'Open the bell at the top and choose Turn on.',
            needs: 'This phone. On an iPhone, add Veldrune to the Home Screen first; iOS only allows notifications there.',
        },
    ];
}

/**
 * First-run setup (setup_phase47): a checklist on the overview for people with
 * Household settings, until every step is done or they choose Hide.
 */
export function SetupGuide({ householdId }: { householdId: string }) {
    const { can, loading: accessLoading } = useAccess(householdId);
    const allowed = !accessLoading && can('manage_household');

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('setup_progress', { hid: householdId });
        if (error) throw error;
        const row = jsonObject(data);
        return {
            dismissed: row.dismissed === true,
            people: row.people === true,
            diets: row.diets === true,
            store: row.store === true,
            garden: row.garden === true,
            calendar: row.calendar === true,
            push: row.push === true,
        };
    }, [householdId]);
    const { data, refresh } = useAsyncData(['setup', householdId], load, undefined, {
        enabled: allowed,
        // Steps change rarely; a minute keeps moving between tabs from asking again each time
        staleTime: 60_000,
    });

    const [hiding, setHiding] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // One step opens at a time, so opening another puts the first away
    const [openKey, setOpenKey] = useState<string | null>(null);

    if (!allowed || !data || data.dismissed) return null;
    const list = steps(householdId);
    const done = list.filter((step) => data[step.key]).length;
    if (done === list.length) return null;
    // One step is the next one, so a household that has done none of this has a
    // place to start rather than six equal lines (Dec 12, 2026)
    const nextKey = list.find((step) => !data[step.key])?.key;

    async function hide() {
        setHiding(true);
        setError(null);
        const { error: hideError } = await supabase.rpc('dismiss_setup', { hid: householdId });
        if (hideError) {
            setError(getErrorMessage(hideError));
            setHiding(false);
            return;
        }
        refresh();
    }

    return (
        <section className="setup-guide" aria-labelledby="setup-guide-title">
            <div className="setup-guide__head">
                <div>
                    <h2 id="setup-guide-title">Get your household set up</h2>
                    <p className="muted">
                        {done} of {list.length} done. Each step is optional.
                    </p>
                </div>
                <Button variant="ghost" size="sm" loading={hiding} onClick={hide}>
                    Hide
                </Button>
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            <RowList label="Setup steps">
                {list.map((step) => {
                    const isDone = data[step.key];
                    const isNext = !isDone && step.key === nextKey;
                    const state = <span className="sr-only">{isDone ? ' (done)' : ' (to do)'}</span>;
                    return (
                        <Row
                            key={step.key}
                            done={isDone}
                            leading={
                                <span className={isDone ? 'setup-step__mark setup-step__mark--done' : 'setup-step__mark'}>
                                    {isDone ? <DoneIcon /> : <TodoIcon />}
                                </span>
                            }
                            title={
                                <>
                                    {/* Outside the link, so it is a label beside it and
                                        not part of the step's name when read aloud */}
                                    {isNext && (
                                        <Caps as="span" className="setup-step__next">
                                            Start here
                                        </Caps>
                                    )}
                                    {step.to && !isDone ? <Link className="link" to={step.to}>{step.title}</Link> : step.title}
                                    {state}
                                </>
                            }
                            meta={
                                !isDone ? (
                                    <>
                                        {step.how}
                                        {openKey === step.key && (
                                            <span className="setup-step__needs" id={`setup-needs-${step.key}`}>
                                                <strong>What it asks for: </strong>
                                                {step.needs}
                                            </span>
                                        )}
                                    </>
                                ) : undefined
                            }
                            actions={
                                !isDone ? (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        aria-expanded={openKey === step.key}
                                        aria-controls={`setup-needs-${step.key}`}
                                        onClick={() => setOpenKey(openKey === step.key ? null : step.key)}
                                    >
                                        {openKey === step.key ? 'Close' : 'What it needs'}
                                    </Button>
                                ) : undefined
                            }
                        />
                    );
                })}
            </RowList>
        </section>
    );
}
