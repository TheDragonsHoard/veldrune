import { useEffect, useRef, type ReactNode } from 'react';
import { NavLink, useLocation, useParams } from 'react-router-dom';
import { Alert, Spinner, Stack } from '../../components/ui';
import { cn } from '../../lib/cn';
import type { Household } from './householdApi';
import { rememberHousehold } from './lastHousehold';
import { useHouseholds } from './useHouseholds';

interface HouseholdShellProps {
    children: (household: Household) => ReactNode;
}

export function HouseholdShell({ children }: HouseholdShellProps) {
    const { householdId = '' } = useParams<{ householdId: string }>();
    const { households, loading, error } = useHouseholds();

    useEffect(() => {
        if (householdId) rememberHousehold(householdId);
    }, [householdId]);

    // On phones the section links are one swipeable row; keep the current one in view
    const navRef = useRef<HTMLElement>(null);
    const { pathname } = useLocation();
    useEffect(() => {
        const active = navRef.current?.querySelector<HTMLElement>('.household-nav__link--active');
        active?.scrollIntoView({ block: 'nearest', inline: 'center' });
    }, [pathname, loading]);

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

    const links = [
        { to: `/h/${householdId}`, label: 'Overview', end: true },
        { to: `/h/${householdId}/calendar`, label: 'Calendar', end: false },
        { to: `/h/${householdId}/shopping`, label: 'Shopping', end: false },
        { to: `/h/${householdId}/lists`, label: 'Lists', end: false },
        { to: `/h/${householdId}/kitchen`, label: 'Kitchen', end: false },
        { to: `/h/${householdId}/meals`, label: 'Meals', end: false },
        { to: `/h/${householdId}/pantry`, label: 'Pantry', end: false },
        { to: `/h/${householdId}/chores`, label: 'Chores', end: false },
        { to: `/h/${householdId}/pets`, label: 'Pets', end: false },
        { to: `/h/${householdId}/meds`, label: 'Meds', end: false },
        { to: `/h/${householdId}/garden`, label: 'Garden', end: false },
        { to: `/h/${householdId}/plants`, label: 'Houseplants', end: false },
        { to: `/h/${householdId}/budget`, label: 'Budget', end: false },
        { to: `/h/${householdId}/trends`, label: 'Trends', end: false },
        { to: `/h/${householdId}/emergency`, label: 'Emergency', end: false },
        { to: `/h/${householdId}/manage`, label: 'Manage', end: false },
    ];

    return (
        <Stack gap="xl">
            <header className="page-heading">
                <p className="eyebrow">Household</p>
                <h1>{household.name}</h1>
            </header>

            <nav ref={navRef} className="household-nav" aria-label="Household sections">
                {links.map((link) => (
                    <NavLink
                        key={link.to}
                        to={link.to}
                        end={link.end}
                        className={({ isActive }) =>
                            cn('household-nav__link', isActive && 'household-nav__link--active')
                        }
                    >
                        {link.label}
                    </NavLink>
                ))}
            </nav>

            {children(household)}
        </Stack>
    );
}
