import { useState } from 'react';
import { Alert, Button, Row, RowList, Select, Spinner, Stat, StatStrip } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { available, formatChange, formatPoints } from './allowanceMath';
import { decideReward, requestReward, useAllowance, type AllowanceSettings, type Balance, type Reward } from './allowanceApi';
import { HostAllowance } from './HostAllowance';

interface AllowanceTabProps {
    householdId: string;
    settings: AllowanceSettings;
    isHost: boolean;
    myPersonId: string | null;
}

const KIND_LABEL: Record<string, string> = {
    chore: 'Chore',
    bonus: 'Bonus',
    payout: 'Paid out',
    reward: 'Reward',
    adjust: 'Correction',
};

/**
 * Chores > Allowance (allowance_phase49): balances as figures, then the rewards
 * list, requests and recent activity as ruled rows. The Host's settings follow
 * (Dec 6, 2026, The Estate Ledger).
 */
export function AllowanceTab({ householdId, settings, isHost, myPersonId }: AllowanceTabProps) {
    const data = useAllowance(householdId);
    const on = settings.money_on || settings.rewards_on;
    const money = settings.money_on;
    const names = new Map(data.balances.map((b) => [b.person_id, b.display_name]));
    const nameOf = (id: string | null) => (id && names.get(id)) || 'someone';

    if (data.loading) return <Spinner />;

    return (
        /* A section of the Chores page, which already carries the h1 */
        <section className="section" aria-labelledby="allowance-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="allowance-title">
                        {money ? 'Allowance' : 'Rewards'}
                    </h2>
                    <p className="muted">
                        {money
                            ? 'Points earned for chores, shown as money, and spent on the rewards list.'
                            : 'Points earned for chores, spent on the rewards list.'}
                    </p>
                </div>
            </div>
            {data.error && <Alert tone="error">{data.error}</Alert>}
            {!on && (
                <p className="empty-line">
                    The allowance is off.{' '}
                    {isHost
                        ? 'Turn it on below: chores earn points, shown as money or spent on rewards you set.'
                        : 'The Host can turn it on.'}
                </p>
            )}

            {on && data.balances.length > 0 && (
                <section className="section" aria-labelledby="balances-title">
                    <div className="section-head">
                        <h2 className="section-head__title" id="balances-title">
                            Balances
                        </h2>
                    </div>
                    <StatStrip>
                        {data.balances.map((b) => (
                            <Stat
                                key={b.person_id}
                                label={b.display_name}
                                value={formatPoints(b.balance, money)}
                                hint={`${formatChange(b.earned_this_week, money)} this week${
                                    b.pending > 0 ? ` · ${formatPoints(b.pending, money)} waiting on a reward` : ''
                                }`}
                            />
                        ))}
                    </StatStrip>
                </section>
            )}

            {settings.rewards_on && (
                <RewardsSection
                    householdId={householdId}
                    rewards={data.rewards.filter((r) => r.active)}
                    balances={data.balances}
                    money={money}
                    myPersonId={myPersonId}
                />
            )}

            {on && data.requests.length > 0 && (
                <section className="section" aria-labelledby="requests-title">
                    <div className="section-head">
                        <h2 className="section-head__title" id="requests-title">
                            Reward requests
                        </h2>
                    </div>
                    <RowList label="Reward requests">
                        {data.requests.map((request) => (
                            <RequestRow
                                key={request.id}
                                householdId={householdId}
                                isHost={isHost}
                                mine={request.person_id === myPersonId || request.requested_by === myPersonId}
                                who={nameOf(request.person_id)}
                                title={request.reward_title}
                                cost={formatPoints(request.cost, money)}
                                status={request.status}
                                id={request.id}
                            />
                        ))}
                    </RowList>
                </section>
            )}

            {on && (
                <section className="section" aria-labelledby="activity-title">
                    <div className="section-head">
                        <h2 className="section-head__title" id="activity-title">
                            Recent activity
                        </h2>
                    </div>
                    {data.ledger.length === 0 ? (
                        <p className="empty-line">Nothing yet. Chores with a value earn when they're ticked off.</p>
                    ) : (
                        <RowList label="Recent activity">
                            {data.ledger.map((entry) => (
                                <Row
                                    key={entry.id}
                                    title={entry.note || KIND_LABEL[entry.kind]}
                                    meta={`${KIND_LABEL[entry.kind]} · ${nameOf(entry.person_id)} · ${new Date(entry.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}
                                    figure={formatChange(entry.amount, money)}
                                />
                            ))}
                        </RowList>
                    )}
                </section>
            )}

            {isHost && <HostAllowance householdId={householdId} settings={settings} balances={data.balances} rewards={data.rewards} />}
        </section>
    );
}

function RewardsSection({
    householdId,
    rewards,
    balances,
    money,
    myPersonId,
}: {
    householdId: string;
    rewards: Reward[];
    balances: Balance[];
    money: boolean;
    myPersonId: string | null;
}) {
    // Ask for yourself, or for someone you manage (whose balance you can see)
    const [forPerson, setForPerson] = useState(myPersonId ?? balances[0]?.person_id ?? '');
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const who = balances.find((b) => b.person_id === forPerson);
    const left = who ? available(who.balance, who.pending) : 0;

    async function ask(reward: Reward) {
        setBusy(reward.id);
        setError(null);
        try {
            await requestReward(householdId, reward.id, forPerson);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    return (
        <section className="section" aria-labelledby="rewards-title">
            <div className="section-head">
                <h2 className="section-head__title" id="rewards-title">
                    Rewards
                </h2>
                {balances.length > 1 && (
                    <label className="allowance-for">
                        For{' '}
                        <Select className="input--compact" value={forPerson} onChange={(e) => setForPerson(e.target.value)}>
                            {balances.map((b) => (
                                <option key={b.person_id} value={b.person_id}>
                                    {b.display_name}
                                </option>
                            ))}
                        </Select>
                    </label>
                )}
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            {rewards.length === 0 ? (
                <p className="empty-line">No rewards yet. The Host adds them below.</p>
            ) : (
                <RowList label="Rewards">
                    {rewards.map((reward) => (
                        <Row
                            key={reward.id}
                            title={reward.title}
                            meta={reward.description ?? undefined}
                            figure={formatPoints(reward.cost, money)}
                            actions={
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    loading={busy === reward.id}
                                    disabled={!forPerson || left < reward.cost}
                                    onClick={() => void ask(reward)}
                                >
                                    {left < reward.cost ? `${formatPoints(reward.cost - left, money)} to go` : 'Ask for it'}
                                </Button>
                            }
                        />
                    ))}
                </RowList>
            )}
        </section>
    );
}

function RequestRow({
    householdId,
    isHost,
    mine,
    who,
    title,
    cost,
    status,
    id,
}: {
    householdId: string;
    isHost: boolean;
    mine: boolean;
    who: string;
    title: string;
    cost: string;
    status: string;
    id: string;
}) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function decide(approve: boolean) {
        setBusy(true);
        setError(null);
        try {
            await decideReward(householdId, id, approve);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    const state = status === 'requested' ? 'Waiting' : status === 'approved' ? 'Approved' : 'Declined';

    return (
        <Row
            title={title}
            meta={
                <>
                    {who} · {cost} · {state}
                    {error && <span className="field__error"> {error}</span>}
                </>
            }
            actions={
                status === 'requested' ? (
                    <>
                        {isHost && (
                            <Button size="sm" loading={busy} onClick={() => void decide(true)}>
                                Approve
                            </Button>
                        )}
                        {(isHost || mine) && (
                            <Button variant="ghost" size="sm" disabled={busy} onClick={() => void decide(false)}>
                                {isHost ? 'Decline' : 'Withdraw'}
                            </Button>
                        )}
                    </>
                ) : undefined
            }
        />
    );
}
