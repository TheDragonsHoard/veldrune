import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn';

/**
 * Change this one path to swap the header mark. A square crop of just the
 * dragon (e.g. '/veldrune-mark.png') will look sharper than the full logo.
 */
const MARK_SRC = '/veldrune-logo.png';

interface WordmarkProps {
    to?: string;
    className?: string;
}

export function Wordmark({ to = '/app', className }: WordmarkProps) {
    return (
        <Link to={to} className={cn('brand', className)} aria-label="Veldrune home">
            <img className="brand__mark" src={MARK_SRC} alt="" aria-hidden="true" />
            <span className="brand__wordmark">Veldrune</span>
        </Link>
    );
}
