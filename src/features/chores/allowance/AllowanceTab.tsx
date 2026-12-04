import { useState } from 'react';
import { Alert, Button, Card, Spinner, Stack } from '../../../components/ui';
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
 * Chores > Allowance (allowance_phase49): balances, the rewards list and requests,
 * recent activity, and for the Host the settings, chore values, bonuses and payouts.
 */
export function AllowanceTab({ householdId, settings, isHost, myPersonId }: AllowanceTabProps) {
    const data = useAllowance(householdId);
    const on = settings.money_on || settings.rewards_on;
    const money = settings.money_on;
    const names = new Map(data.balances.map((b) => [b.person_id, b.display_name]));
    const nameOf = (id: string | null) => (id && names.get(id)) || 'someone';

    if (data.loading) return <Spinner />;

    return (
        <Stack gap="lg">
            {data.error && <Alert tone="error">{data.error}</Alert>}
            {!on && (
                <Card>
                    <p className="muted allowance-off">
                        The allowance is off. {isHost ? 'Turn it on below: chores earn points, shown as money or spent on rewards you set.' : 'The Host can turn it on.'}
                    </p>
                </Card>
            )}

            {on && (
                <section aria-labelledby="balances-title" className="allowance-section">
                    <h2 id="balances-title" className="allowance-heading">
                        {money ? 'Allowance' : 'Points'}
                    </h2>
                    <div className="allowance-balances">
                        {data.balances.map((b) => (
                            <Card key={b.person_id} className="allowance-balance">
                                <span className="allowance-balance__name">{b.display_name}</span>
                                <span className="allowance-balance__amount">{formatPoints(b.balance, money)}</span>
                                <span className="allowance-balance__note">
                                    {formatChange(b.earned_this_week, money)} this week
                                    {b.pending > 0 && ` · ${formatPoints(b.pending, money)} waiting on a reward`}
                                </span>
                            </Card>
                        ))}
                    </div>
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
                <section aria-labelledby="requests-title" className="allowance-section">
                    <h2 id="requests-title" className="allowance-heading">
                        Reward requests
                    </h2>
                    <ul className="allowance-list">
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
                    </ul>
                </section>
            )}

            {on && (
                <section aria-labelledby="activity-title" className="allowance-section">
                    <h2 id="activity-title" className="allowance-heading">
                        Recent activity
                    </h2>
                    {data.ledger.length === 0 ? (
                        <p className="muted">Nothing yet. Chores with a value earn when they're ticked off.</p>
                    ) : (
                        <ul className="allowance-list">
                            {data.ledger.map((entry) => (
                                <li key={entry.id} className="allowance-row">
                                    <span className="allowance-row__main">
                                        <strong>{entry.note || KIND_LABEL[entry.kind]}</strong>
                                        <span className="allowance-row__meta">
                                            {KIND_LABEL[entry.kind]} · {nameOf(entry.person_id)} ·{' '}
                                            {new Date(entry.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                        </span>
                                    </span>
                                    <span className={entry.amount > 0 ? 'allowance-row__amount allowance-row__amount--up' : 'allowance-row__amount'}>
                                        {formatChange(entry.amount, money)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            )}

            {isHost && <HostAllowance householdId={householdId} settings={settings} balances={data.balances} rewards={data.rewards} />}
        </Stack>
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
        <section aria-labelledby="rewards-title" className="allowance-section">
            <div className="allowance-section__head">
                <h2 id="rewards-title" className="allowance-heading">
                    Rewards
                </h2>
                {balances.length > 1 && (
                    <label className="allowance-for">
                        For{' '}
                        <select className="input" value={forPerson} onChange={(e) => setForPerson(e.target.value)}>
                            {balances.map((b) => (
                                <option key={b.person_id} value={b.person_id}>
                                    {b.display_name}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            {rewards.length === 0 ? (
                <p className="muted">No rewards yet. The Host adds them below.</p>
            ) : (
                <ul className="allowance-rewards">
                    {rewards.map((reward) => (
                        <li key={reward.id}>
                            <Card className="allowance-reward">
                                <strong>{reward.title}</strong>
                                {reward.description && <span className="muted">{reward.description}</span>}
                                <span className="allowance-reward__cost">{formatPoints(reward.cost, money)}</span>
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    loading={busy === reward.id}
                                    disabled={!forPerson || left < reward.cost}
                                    onClick={() => void ask(reward)}
                                >
                                    {left < reward.cost ? `${formatPoints(reward.cost - left, money)} to go` : 'Ask for it'}
                                </Button>
                            </Card>
                        </li>
                    ))}
                </ul>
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

    return (
        <li className="allowance-row">
            <span className="allowance-row__main">
                <strong>{title}</strong>
                <span className="allowance-row__meta">
                    {who} · {cost} · {status === 'requested' ? 'Waiting' : status === 'approved' ? 'Approved' : 'Declined'}
                </span>
                {error && <span className="field__error">{error}</span>}
            </span>
            {status === 'requested' && (
                <span className="allowance-row__actions">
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
                </span>
            )}
        </li>
    );
}
