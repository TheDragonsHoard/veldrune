/* Line icons for the header, drawn to match RefreshIcon: 24px grid, 2px stroke, currentColor. */

function Svg({ children }: { children: React.ReactNode }) {
    return (
        <svg
            viewBox="0 0 24 24"
            width="1em"
            height="1em"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {children}
        </svg>
    );
}

export function MenuIcon() {
    return (
        <Svg>
            <line x1="4" y1="7" x2="20" y2="7" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="17" x2="20" y2="17" />
        </Svg>
    );
}

export function CloseIcon() {
    return (
        <Svg>
            <line x1="6" y1="6" x2="18" y2="18" />
            <line x1="18" y1="6" x2="6" y2="18" />
        </Svg>
    );
}

export function MessageIcon() {
    return (
        <Svg>
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
        </Svg>
    );
}

export function BellIcon() {
    return (
        <Svg>
            <path d="M18 9a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
            <path d="M10.3 21a2 2 0 0 0 3.4 0" />
        </Svg>
    );
}
