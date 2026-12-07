import type { ReactNode } from 'react';
import { Page } from '../../components/ui';

interface AuthCardProps {
    title: string;
    subtitle?: string;
    children: ReactNode;
}

/**
 * The signed-out pages (Dec 6, 2026): the same page frame as the rest of the
 * ledger, at the narrow auth measure, so signing in reads like the first page
 * of the book rather than a floating box.
 */
export function AuthCard({ title, subtitle, children }: AuthCardProps) {
    return (
        <div className="auth-page">
            <Page title={title} purpose={subtitle}>
                {children}
            </Page>
        </div>
    );
}
