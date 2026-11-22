import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn';

interface WordmarkProps {
    to?: string;
    className?: string;
}

export function Wordmark({ to = '/app', className }: WordmarkProps) {
    return (
        <Link to={to} className={cn('brand', className)} aria-label="Veldrune home">
            <span className="brand__star" aria-hidden="true">✦</span>
            <span className="brand__wordmark">Veldrune</span>
        </Link>
    );
}
