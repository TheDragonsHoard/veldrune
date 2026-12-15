import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Wordmark } from '../../components/brand';
import { Caps } from '../../components/ui';
import { cn } from '../../lib/cn';
import { m } from 'motion/react';
import { pageVariants } from '../../lib/motion';

/*
  The admin dashboard's frame (admin_dashboard_phase9, Dec 7, 2026). It replaces
  the household chrome rather than sitting inside it: these pages are about the
  service, not about one household, and a household switcher there would suggest
  it changes what you see.
*/

const SECTIONS = [
    { to: '/admin', label: 'Overview', end: true },
    { to: '/admin/usage', label: 'Usage' },
    { to: '/admin/users', label: 'Users' },
    { to: '/admin/households', label: 'Households' },
    { to: '/admin/issues', label: 'Issues' },
    { to: '/admin/errors', label: 'Errors' },
    { to: '/admin/integrations', label: 'Integrations' },
    { to: '/admin/prices', label: 'Prices' },
    { to: '/admin/sources', label: 'Sources' },
    { to: '/admin/audit', label: 'Audit log' },
];

export function AdminShell() {
    const { pathname } = useLocation();

    return (
        <div className="admin-shell">
            <a className="skip-link" href="#main">
                Skip to content
            </a>
            <header className="admin-header">
                <Wordmark className="admin-header__brand" />
                <Caps as="span" className="admin-header__kind">Platform admin</Caps>
                <Link to="/app" className="link admin-header__back">
                    Back to Veldrune
                </Link>
            </header>

            <nav className="admin-nav" aria-label="Admin sections">
                {SECTIONS.map((section) => (
                    <NavLink
                        key={section.to}
                        to={section.to}
                        end={section.end}
                        className={({ isActive }) => cn('admin-nav__link', isActive && 'admin-nav__link--active')}
                    >
                        {section.label}
                    </NavLink>
                ))}
            </nav>

            <main id="main" tabIndex={-1} className="container">
                <m.div key={pathname} variants={pageVariants} initial="initial" animate="animate" exit="exit">
                    <Outlet />
                </m.div>
            </main>
        </div>
    );
}
