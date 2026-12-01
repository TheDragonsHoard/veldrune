import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';
import { AuthContext, type AuthState } from './authContext';

export function AuthProvider({ children }: { children: ReactNode }) {
    const [session, setSession] = useState<Session | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        supabase.auth.getSession().then(({ data }) => {
            setSession(data.session);
            setLoading(false);
        });

        // Fires on sign-in, sign-out, token refresh, and OAuth returns
        let currentUserId: string | null | undefined;
        const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
            // A different person (or nobody) must never see the previous person's cached data
            const nextUserId = nextSession?.user.id ?? null;
            if (currentUserId !== undefined && nextUserId !== currentUserId) queryClient.clear();
            currentUserId = nextUserId;
            setSession(nextSession);
        });

        return () => listener.subscription.unsubscribe();
    }, []);

    const value = useMemo<AuthState>(
        () => ({ session, user: session?.user ?? null, loading }),
        [session, loading],
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
