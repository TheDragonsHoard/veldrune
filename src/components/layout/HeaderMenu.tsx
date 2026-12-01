import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { HouseholdSwitcher } from '../../features/households';
import { CloseIcon, MenuIcon } from '../icons';
import { Button } from '../ui';

interface HeaderMenuProps {
    email: string | undefined;
    signingOut: boolean;
    onSignOut: () => void;
}

/**
 * The phone header's menu: the household switcher, your email, and Sign out, which
 * don't fit across a phone screen. Hidden on wider screens, where they sit in the header.
 */
export function HeaderMenu({ email, signingOut, onSignOut }: HeaderMenuProps) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    // Close when tapping anywhere else, or on Escape
    useEffect(() => {
        if (!open) return;
        function onPointer(event: PointerEvent) {
            if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
        }
        function onKey(event: KeyboardEvent) {
            if (event.key === 'Escape') setOpen(false);
        }
        document.addEventListener('pointerdown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    // Following a link inside the menu closes it
    function closeOnLink(event: MouseEvent<HTMLDivElement>) {
        if ((event.target as HTMLElement).closest('a')) setOpen(false);
    }

    return (
        <div className="header-menu" ref={ref}>
            <button
                type="button"
                className="header-menu__button"
                aria-label={open ? 'Close menu' : 'Menu'}
                aria-expanded={open}
                aria-controls="header-menu-panel"
                onClick={() => setOpen((v) => !v)}
            >
                {open ? <CloseIcon /> : <MenuIcon />}
            </button>

            {open && (
                <div id="header-menu-panel" className="header-menu__panel" onClick={closeOnLink}>
                    <p className="header-menu__label">Household</p>
                    <HouseholdSwitcher onNavigate={() => setOpen(false)} />
                    {email && <p className="header-menu__email muted">Signed in as {email}</p>}
                    <Button variant="secondary" size="sm" loading={signingOut} onClick={onSignOut}>
                        Sign out
                    </Button>
                </div>
            )}
        </div>
    );
}
