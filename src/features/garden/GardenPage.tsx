import { useSearchParams } from 'react-router-dom';
import { Alert, Card, Spinner, Stack, Tabs, type TabItem } from '../../components/ui';
import { HouseholdShell } from '../households/HouseholdShell';
import { useAccess } from '../members';
import { useGarden } from './gardenApi';
import { monthDay } from './gardenText';
import { GardenTracker } from './GardenTracker';
import { HouseplantsTab } from './houseplants/HouseplantsTab';
import { LocationDialog } from './LocationDialog';
import { MonthView } from './MonthView';
import { LibraryView } from './LibraryView';
import { PlantingCalendar } from './PlantingCalendar';

type Tab = 'month' | 'calendar' | 'garden' | 'plants' | 'library';

const GARDEN_TABS: TabItem<Tab>[] = [
    { key: 'month', label: 'This month' },
    { key: 'calendar', label: 'Planting calendar' },
    { key: 'garden', label: 'Our garden' },
    { key: 'plants', label: 'Houseplants' },
    { key: 'library', label: 'Library' },
];

export function GardenPage() {
    return <HouseholdShell>{(household) => <GardenBoard householdId={household.id} />}</HouseholdShell>;
}

/**
 * The Garden tab (owner, Dec 3, 2026): a farmer's almanac for where the
 * household lives. This month's jobs for the crops it grows, a planting
 * calendar, beds and plantings, frost warnings, the moon and daylight, and
 * (Dec 4, 2026) the household's houseplants and the plant library.
 * The tab lives in ?tab= and the month in ?month=, so refresh keeps both.
 */
function GardenBoard({ householdId }: { householdId: string }) {
    const { data, loading, error } = useGarden(householdId);
    const access = useAccess(householdId);
    const isHost = access.can('manage_household');
    const [params, setParams] = useSearchParams();
    const tab: Tab = GARDEN_TABS.find((t) => t.key === params.get('tab'))?.key ?? 'month';

    if (loading) {
        return (
            <div className="center">
                <Spinner />
            </div>
        );
    }
    if (error || !data) return <Alert tone="error">{error ?? "The garden couldn't be loaded."}</Alert>;

    const settings = data.settings;

    return (
        <Stack gap="lg">
            <Card elevated>
                <Stack gap="sm">
                    <header className="page-heading">
                        <p className="eyebrow">The almanac</p>
                        <h2>Garden</h2>
                    </header>
                    {settings ? (
                        <div className="garden-place">
                            <p className="garden-place__text">
                                <strong>Zone {settings.zone ?? '?'}</strong> · ZIP {settings.zip}
                                {settings.last_frost && settings.first_frost ? (
                                    <>
                                        {' '}
                                        · Last spring frost about <strong>{monthDay(settings.last_frost)}</strong>, first fall frost about{' '}
                                        <strong>{monthDay(settings.first_frost)}</strong>
                                        {settings.frost_estimated ? ' (estimated from your zone)' : ''}
                                    </>
                                ) : (
                                    ' · Frost is rare here'
                                )}
                            </p>
                            {isHost && <LocationDialog householdId={householdId} settings={settings} />}
                        </div>
                    ) : isHost ? (
                        <div className="garden-place">
                            <p className="garden-place__text">
                                Tell Veldrune where the garden is, and it will work out your growing zone, frost dates and what to plant when.
                            </p>
                            <LocationDialog householdId={householdId} settings={null} />
                        </div>
                    ) : (
                        <Alert tone="info">The Host hasn't set where the garden is yet. Once they do, this tab fills in for your area.</Alert>
                    )}
                </Stack>
            </Card>

            <Tabs
                label="Garden sections"
                items={GARDEN_TABS}
                value={tab}
                onChange={(key) => {
                    const next = new URLSearchParams(params);
                    next.delete('group');
                    next.delete('room');
                    next.delete('gone');
                    if (key === 'month') next.delete('tab');
                    else next.set('tab', key);
                    setParams(next, { replace: true });
                }}
            >
                {tab === 'plants' ? (
                    <HouseplantsTab householdId={householdId} />
                ) : tab === 'library' ? (
                    <LibraryView householdId={householdId} ours={data.crops} />
                ) : tab === 'calendar' ? (
                    <PlantingCalendar householdId={householdId} settings={settings} crops={data.crops} />
                ) : tab === 'garden' ? (
                    <GardenTracker householdId={householdId} data={data} />
                ) : (
                    <MonthView householdId={householdId} data={data} />
                )}
            </Tabs>
        </Stack>
    );
}
