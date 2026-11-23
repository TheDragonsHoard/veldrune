import type { ReactNode } from 'react';
import { Card, Stack } from '../../components/ui';

interface AuthCardProps {
    title: string;
    subtitle?: string;
    children: ReactNode;
}

export function AuthCard({ title, subtitle, children }: AuthCardProps) {
    return (
        <Card elevated>
            <Stack gap="lg">
                <header className="page-heading center">
                    <h1>{title}</h1>
                    {subtitle && <p className="muted">{subtitle}</p>}
                </header>
                {children}
            </Stack>
        </Card>
    );
}
