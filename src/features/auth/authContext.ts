import { createContext } from 'react';
import type { Session, User } from '@supabase/supabase-js';

export interface AuthState {
    session: Session | null;
    user: User | null;
    loading: boolean;
    /**
     * Reads the signed-in person from the server again: the confirm screen uses
     * it once the link in the email has been opened in another tab, and the
     * auth state listener never fires for that.
     */
    refreshUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | undefined>(undefined);
