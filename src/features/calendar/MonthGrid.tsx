import { AnimatePresence, m } from 'motion/react';
import { ChevronLeftIcon, ChevronRightIcon } from '../../components/icons';
import { Button } from '../../components/ui';
import { cn } from '../../lib/cn';
import { easeOut } from '../../lib/motion';
import type { ForecastDay } from '../weather/weatherMath';
import { WeatherIcon } from '../weather/WeatherIcon';
import type { CalendarEvent } from './calendarApi';
import {
    addMonths,
    formatMonthLabel,
    getMonthCells,
} from './calendarUtils';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface MonthGridProps {
    month: Date;
    selectedKey: string;
    todayKey: string;
    eventsByDay: Map<string, CalendarEvent[]>;
    /** Days with meals planned (meals_phase36.sql), shown with their own dot. */
    mealDays?: Set<string>;
    /** The forecast by day, shown on the days it covers. */
    weatherByDay?: Map<string, ForecastDay>;
    onMonthChange: (month: Date) => void;
    onSelect: (date: Date) => void;
    onToday: () => void;
}

export function MonthGrid({
                              month,
                              selectedKey,
                              todayKey,
                              eventsByDay,
                              mealDays,
                              weatherByDay,
                              onMonthChange,
                              onSelect,
                              onToday,
                          }: MonthGridProps) {
    const cells = getMonthCells(month);
    const monthId = `${month.getFullYear()}-${month.getMonth()}`;

    return (
        <div className="calendar">
            <div className="calendar__header">
                <h3 className="calendar__title" aria-live="polite">
                    {formatMonthLabel(month)}
                </h3>
                <div className="calendar__nav">
                    <Button variant="ghost" size="sm" onClick={onToday}>
                        Today
                    </Button>
                    <Button
                        variant="secondary"
                        size="sm"
                        aria-label="Previous month"
                        onClick={() => onMonthChange(addMonths(month, -1))}
                    >
                        <ChevronLeftIcon />
                    </Button>
                    <Button
                        variant="secondary"
                        size="sm"
                        aria-label="Next month"
                        onClick={() => onMonthChange(addMonths(month, 1))}
                    >
                        <ChevronRightIcon />
                    </Button>
                </div>
            </div>

            <div className="calendar__weekdays" aria-hidden="true">
                {WEEKDAYS.map((day) => (
                    <span key={day}>{day}</span>
                ))}
            </div>

            <AnimatePresence mode="wait" initial={false}>
                <m.div
                    key={monthId}
                    className="calendar__grid"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: easeOut }}
                >
                    {cells.map((cell) => {
                        const count = eventsByDay.get(cell.key)?.length ?? 0;
                        const dateLabel = cell.date.toLocaleDateString(undefined, {
                            weekday: 'long',
                            month: 'long',
                            day: 'numeric',
                        });
                        const hasMeals = mealDays?.has(cell.key) ?? false;
                        const weather = cell.inMonth ? weatherByDay?.get(cell.key) : undefined;
                        const countText =
                            (count === 0 ? '' : `, ${count} event${count === 1 ? '' : 's'}`) +
                            (hasMeals ? ', meals planned' : '') +
                            (weather
                                ? `, high ${weather.high ?? weather.low}°${weather.day?.shortForecast ? `, ${weather.day.shortForecast}` : ''}`
                                : '');

                        return (
                            <button
                                key={cell.key}
                                type="button"
                                className={cn(
                                    'calendar__day',
                                    !cell.inMonth && 'calendar__day--outside',
                                    cell.key === todayKey && 'calendar__day--today',
                                    cell.key === selectedKey && 'calendar__day--selected',
                                )}
                                aria-pressed={cell.key === selectedKey}
                                onClick={() => onSelect(cell.date)}
                            >
                                <span className="calendar__num">{cell.date.getDate()}</span>
                                {weather && (
                                    <span className="calendar__weather" aria-hidden="true">
                                        {/* The date's label already speaks the high and words */}
                                        <WeatherIcon period={weather.day ?? weather.night} />
                                        {weather.high !== null
                                            ? `${weather.high}°`
                                            : weather.low !== null
                                              ? `${weather.low}°`
                                              : ''}
                                    </span>
                                )}
                                <span className="sr-only">{dateLabel}{countText}</span>
                                <span className="calendar__dots" aria-hidden="true">
                  {Array.from({ length: Math.min(count, 3) }).map((_, i) => (
                      <span key={i} className="calendar__dot" />
                  ))}
                  {hasMeals && <span className="calendar__dot calendar__dot--meal" />}
                </span>
                            </button>
                        );
                    })}
                </m.div>
            </AnimatePresence>
        </div>
    );
}
