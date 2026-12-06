import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Stack } from '../../components/ui';
import { cn } from '../../lib/cn';
import { revealRow } from '../../lib/listReveal';
import type { GardenSettings } from './gardenApi';
import { dateRange, localToday } from './gardenText';
import { CROPS, cropTasks, type Crop, type GardenTask, type TaskKind } from './guide';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Three series: transplanting, sowing and planting perennials are all "in the ground". Harvest seasons aren't charted. */
type Series = 'indoor' | 'outside' | 'fall';
const SERIES_OF: Record<TaskKind, Series | null> = { indoor: 'indoor', transplant: 'outside', sow: 'outside', plant: 'outside', fall: 'fall', pick: null };
const SERIES_LABEL: Record<Series, string> = { indoor: 'Start indoors', outside: 'Plant or sow outside', fall: 'Plant for fall' };

function dayOfYear(iso: string, year: number): number {
    const [y, m, d] = iso.split('-').map(Number);
    return (Date.UTC(y, m - 1, d) - Date.UTC(year, 0, 1)) / 86_400_000;
}

interface PlantingCalendarProps {
    householdId: string;
    settings: GardenSettings | null;
    crops: string[];
}

/**
 * The year at a glance: each crop's windows as bars across the months. Colour
 * follows the job (chart tokens, checked with the dataviz validator: start
 * indoors --chart-2, outside --chart-1, fall --chart-3). Fall bars are also
 * striped, there are gaps between bars, every bar is labelled for screen
 * readers, and Show as table gives the same in words.
 */
export function PlantingCalendar({ householdId, settings, crops }: PlantingCalendarProps) {
    const [showAll, setShowAll] = useState(crops.length === 0);
    const [asTable, setAsTable] = useState(false);
    const today = localToday();
    const year = Number(today.slice(0, 4));
    const yearDays = dayOfYear(`${year + 1}-01-01`, year);

    const frost = settings?.last_frost && settings.first_frost ? { lastSpring: settings.last_frost, firstFall: settings.first_frost } : null;
    const list: Crop[] = useMemo(() => {
        const ours = CROPS.filter((c) => crops.includes(c.key));
        return showAll || ours.length === 0 ? [...ours, ...CROPS.filter((c) => !crops.includes(c.key))] : ours;
    }, [crops, showAll]);

    if (!frost) {
        return (
            <Card>
                <p className="muted">{settings ? "Frost is rare here, so there's no frost-timed calendar." : 'Set the garden location to see your planting calendar.'}</p>
            </Card>
        );
    }

    const rows = list.map((crop) => ({ crop, tasks: cropTasks(crop, frost, year).filter((t) => SERIES_OF[t.kind] !== null) }));
    const todayPct = (dayOfYear(today, year) / yearDays) * 100;

    return (
        <Card elevated>
            <Stack gap="md">
                <div className="garden-card-head">
                    <h3>Planting calendar, {year}</h3>
                    <div className="row">
                        {crops.length > 0 && (
                            <Button size="sm" variant="ghost" aria-pressed={showAll} onClick={() => setShowAll((s) => !s)}>
                                {showAll ? 'Just our crops' : 'All crops'}
                            </Button>
                        )}
                        <Button size="sm" variant="ghost" aria-pressed={asTable} onClick={() => setAsTable((t) => !t)}>
                            {asTable ? 'Show as chart' : 'Show as table'}
                        </Button>
                    </div>
                </div>

                <ul className="list-reset garden-legend" aria-label="Key">
                    {(['indoor', 'outside', 'fall'] as Series[]).map((s) => (
                        <li key={s}>
                            <span className={cn('garden-swatch', `garden-bar--${s}`)} aria-hidden="true" />
                            {SERIES_LABEL[s]}
                        </li>
                    ))}
                </ul>

                {asTable ? (
                    <div className="garden-table">
                        <table>
                            <thead>
                                <tr>
                                    <th scope="col">Crop</th>
                                    <th scope="col">{SERIES_LABEL.indoor}</th>
                                    <th scope="col">{SERIES_LABEL.outside}</th>
                                    <th scope="col">{SERIES_LABEL.fall}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map(({ crop, tasks }) => (
                                    <tr key={crop.key}>
                                        <th scope="row">{crop.name}</th>
                                        {(['indoor', 'outside', 'fall'] as Series[]).map((s) => (
                                            <td key={s}>
                                                {tasks
                                                    .filter((t) => SERIES_OF[t.kind] === s)
                                                    .map((t) => dateRange(t.from, t.to))
                                                    .join('; ') || '—'}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="garden-chart" role="group" aria-label={`Planting windows for ${year}`}>
                        <div className="garden-chart__row garden-chart__row--months" aria-hidden="true">
                            <span className="garden-chart__name" />
                            <div className="garden-chart__track">
                                {MONTHS.map((m) => (
                                    <span key={m} className="garden-chart__month">
                                        {m}
                                    </span>
                                ))}
                            </div>
                        </div>
                        {rows.map(({ crop, tasks }) => (
                            <div key={crop.key} ref={revealRow} className="garden-chart__row">
                                <Link to={`/h/${householdId}/garden/${crop.key}`} className="garden-chart__name link">
                                    {crop.name}
                                </Link>
                                <div className="garden-chart__track">
                                    <span className="garden-chart__today" style={{ left: `${todayPct}%` }} aria-hidden="true" />
                                    {tasks.map((t) => (
                                        <Bar key={`${t.kind}-${t.from}`} task={t} year={year} yearDays={yearDays} />
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </Stack>
        </Card>
    );
}

function Bar({ task, year, yearDays }: { task: GardenTask; year: number; yearDays: number }) {
    const start = Math.max(0, dayOfYear(task.from, year));
    const end = Math.min(yearDays, dayOfYear(task.to, year) + 1);
    if (end <= 0 || start >= yearDays) return null;
    const series = SERIES_OF[task.kind];
    if (!series) return null;
    const label = `${task.cropName}: ${SERIES_LABEL[series].toLowerCase()}, ${dateRange(task.from, task.to)}`;
    return (
        <span
            className={cn('garden-bar', `garden-bar--${series}`)}
            style={{ left: `${(start / yearDays) * 100}%`, width: `${((end - start) / yearDays) * 100}%` }}
            role="img"
            aria-label={label}
            title={label}
            tabIndex={0}
        />
    );
}
