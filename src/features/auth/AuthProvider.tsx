import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { forgetCache, restoreCache, startSavingCache } from '../../lib/offlineCache';
import { queryClient } from '../../lib/queryClient';
import { forgetQueuedTicks } from '../shopping/offlineShopping';
import { fetchSignedInUser } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { AuthContext, type AuthState } from './authContext';

export function AuthProvider({ children }: { children: ReactNode }) {
    const [session, setSession] = useState<Session | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;
        const finish = (next: Session | null) => {
            if (cancelled) return;
            setSession(next);
            setLoading(false);
        };

        void supabase.auth
            .getSession()
            .then(async ({ data }) => {
                // The data saved on this phone for this person, so pages show at once, even offline
                if (data.session) {
                    try {
                        await restoreCache(data.session.user.id);
                    } catch {
                        // A failed offline restore must not leave the sign-in screen spinning
                    }
                }
                finish(data.session);
            })
            .catch(() => finish(null));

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

        return () => {
            cancelled = true;
            listener.subscription.unsubscribe();
        };
    }, []);

    // The account as the server has it now, for the confirm screen: confirming an
    // email in another tab leaves this session's copy of the person out of date
    const refreshUser = useCallback(async () => {
        const user = await fetchSignedInUser();
        if (!user) return;
        setSession((current) => (current ? { ...current, user } : current));
    }, []);

    // Keep the phone's copy up to date while someone is signed in
    const userId = session?.user.id;
    useEffect(() => (userId ? startSavingCache(userId) : undefined), [userId]);

    // "Last active" for the platform dashboard: their own row, at most once a day,
    // and a failed call changes nothing anyone can see.
    useEffect(() => {
        if (!userId) return;
        void supabase.rpc('touch_last_active').then(
            () => undefined,
            () => undefined,
        );
    }, [userId]);

    const value = useMemo<AuthState>(
        () => ({ session, user: session?.user ?? null, loading, refreshUser }),
        [session, loading, refreshUser],
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
