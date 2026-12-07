import * as Popover from '@radix-ui/react-popover';
import { useEffect, useState, type ReactNode } from 'react';
import { matchPath, NavLink, useLocation, useParams } from 'react-router-dom';
import { Alert, Spinner } from '../../components/ui';
import { cn } from '../../lib/cn';
import type { Household } from './householdApi';
import { rememberHousehold } from './lastHousehold';
import { useHouseholds } from './useHouseholds';

interface HouseholdShellProps {
    children: (household: Household) => ReactNode;
}

interface Section {
    /** Appended to /h/:id; the overview is the household itself. */
    to: string;
    label: string;
    /** Matches only the exact page, so the overview doesn't light up everywhere. */
    end?: boolean;
    /** One of the four the phone's bottom bar keeps; the rest live under More. */
    primary?: boolean;
}

/**
 * The household's sections, in the order they appear in the bar. Order matters:
 * the phone's bar shows the primary four, and More lists every one of them.
 */
const SECTIONS: Section[] = [
    { to: '', label: 'Overview', end: true, primary: true },
    { to: '/calendar', label: 'Calendar', primary: true },
    { to: '/shopping', label: 'Shopping', primary: true },
    { to: '/kitchen', label: 'Kitchen', primary: true },
    { to: '/chores', label: 'Chores' },
    { to: '/pets', label: 'Pets' },
    { to: '/health', label: 'Health' },
    { to: '/garden', label: 'Garden' },
    { to: '/plants', label: 'Houseplants' },
    { to: '/budget', label: 'Budget' },
    { to: '/manage', label: 'Manage' },
];

/**
 * The household's frame (Dec 6, 2026): the sections, and the household's name as
 * chrome rather than the page's title. Each page now supplies its own h1, so the
 * page's heading is the page, and the household is the body you're reading in.
 *
 * On phones the section bar is the bottom tab bar, where a thumb reaches it: the
 * four sections people open all day, then More for the rest. The name moves to a
 * slim line under the header, because the switcher is inside the menu there.
 */
export function HouseholdShell({ children }: HouseholdShellProps) {
    const { householdId = '' } = useParams<{ householdId: string }>();
    const { households, loading, error } = useHouseholds();
    const { pathname } = useLocation();

    useEffect(() => {
        if (householdId) rememberHousehold(householdId);
    }, [householdId]);

    if (loading) {
        return (
            <div className="full-page-center">
                <Spinner size="lg" />
            </div>
        );
    }

    if (error) {
        return <Alert tone="error">{error}</Alert>;
    }

    const household = households.find((h) => h.id === householdId);

    if (!household) {
        return (
            <Alert tone="error">
                This household couldn't be found, or you don't have access to it.
            </Alert>
        );
    }

    function sectionHref(section: Section): string {
        return `/h/${householdId}${section.to}`;
    }

    return (
        <div className="household-shell">
            {/* Phones only: the household's name, since the switcher lives in the menu there */}
            <p className="household-context">
                <span className="household-context__label">Household</span>
                <span className="household-context__name">{household.name}</span>
            </p>

            <nav className="household-nav" aria-label="Household sections">
                {SECTIONS.map((section) => (
                    <NavLink
                        key={section.to || 'overview'}
                        to={sectionHref(section)}
                        end={section.end}
                        className={({ isActive }) =>
                            cn(
                                'household-nav__link',
                                section.primary && 'household-nav__link--primary',
                                isActive && 'household-nav__link--active'
                            )
                        }
                    >
                        {section.label}
                    </NavLink>
                ))}

                <MoreSections householdId={householdId} current={pathname} />
            </nav>

            {children(household)}
        </div>
    );
}

/**
 * The phone bar's fifth slot: every section in one panel, since eleven tabs
 * cannot share a phone's width. Radix handles focus, Escape and tapping outside.
 */
/** Whether the current page is this section, so More stays lit when it holds it. */
function isCurrent(pathname: string, href: string, end?: boolean): boolean {
    return Boolean(matchPath({ path: href, end: Boolean(end) }, pathname));
}

function MoreSections({ householdId, current }: { householdId: string; current: string }) {
    const [open, setOpen] = useState(false);
    // More is lit while the page you're on is one of the sections it holds
    const holdsCurrent = SECTIONS.some(
        (section) => !section.primary && isCurrent(current, `/h/${householdId}${section.to}`, section.end)
    );

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger
                className={cn(
                    'household-nav__link',
                    'household-nav__more',
                    holdsCurrent && 'household-nav__link--active'
                )}
            >
                More
            </Popover.Trigger>

            <Popover.Portal>
                <Popover.Content
                    className="household-more popover"
                    aria-label="All sections"
                    side="top"
                    align="end"
                    sideOffset={8}
                    collisionPadding={12}
                >
                    <p className="household-more__label">All sections</p>
                    <div className="household-more__links">
                        {SECTIONS.map((section) => (
                            <NavLink
                                key={section.to || 'overview'}
                                to={`/h/${householdId}${section.to}`}
                                end={section.end}
                                onClick={() => setOpen(false)}
                                className={({ isActive }) =>
                                    cn('household-more__link', isActive && 'household-more__link--active')
                                }
                            >
                                {section.label}
                            </NavLink>
                        ))}
                    </div>
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    );
}
