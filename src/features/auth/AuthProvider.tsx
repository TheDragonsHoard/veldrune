import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { forgetCache, restoreCache, startSavingCache } from '../../lib/offlineCache';
import { queryClient } from '../../lib/queryClient';
import { forgetQueuedTicks } from '../shopping/offlineShopping';
import { supabase } from '../../lib/supabase';
import { AuthContext, type AuthState } from './authContext';

export function AuthProvider({ children }: { children: ReactNode }) {
    const [session, setSession] = useState<Session | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        supabase.auth.getSession().then(async ({ data }) => {
            // The data saved on this phone for this person, so pages show at once, even offline
            if (data.session) await restoreCache(data.session.user.id);
            setSession(data.session);
            setLoading(false);
        });

        // Fires on sign-in, sign-out, token refresh, and OAuth returns
        let currentUserId: string | null | undefined;
        const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
            // A different person (or nobody) must never see the previous person's cached data
            const nextUserId = nextSession?.user.id ?? null;
            if (currentUserId !== undefined && nextUserId !== currentUserId) {
                queryClient.clear();
                // Including the copies kept on the phone for offline use
                void forgetCache();
                forgetQueuedTicks();
            }
            currentUserId = nextUserId;
            setSession(nextSession);
        });

        return () => listener.subscription.unsubscribe();
    }, []);

    // Keep the phone's copy up to date while someone is signed in
    const userId = session?.user.id;
    useEffect(() => (userId ? startSavingCache(userId) : undefined), [userId]);

    const value = useMemo<AuthState>(
        () => ({ session, user: session?.user ?? null, loading }),
        [session, loading],
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
