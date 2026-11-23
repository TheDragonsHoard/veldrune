import { supabase } from '../../lib/supabase';

export type InviteRole = 'adult' | 'teen' | 'child' | 'guest';

export const ROLE_LABELS: Record<InviteRole, string> = {
    adult: 'Adult',
    teen: 'Teen',
    child: 'Child',
    guest: 'Guest',
};

export interface ActiveInvite {
    id: string;
    role: InviteRole;
    expires_at: string;
    token: string;
}

export interface InvitePreview {
    household_id: string | null;
    household_name: string | null;
    invite_role: InviteRole | null;
    status: 'valid' | 'already_member' | 'used' | 'revoked' | 'expired' | 'invalid';
}

/** The full link an invitee opens. */
export function inviteUrl(token: string): string {
    return `${window.location.origin}/join/${token}`;
}

export async function isActiveAdmin(householdId: string): Promise<boolean> {
    const { data, error } = await supabase.rpc('is_active_admin', { hid: householdId });
    if (error) throw error;
    return Boolean(data);
}

/** Unused, unrevoked, unexpired invites for a household. Admins only. */
export async function listActiveInvites(householdId: string): Promise<ActiveInvite[]> {
    const { data, error } = await supabase
        .from('household_invites')
        .select('id, role, expires_at, token')
        .eq('household_id', householdId)
        .is('used_at', null)
        .is('revoked_at', null)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as ActiveInvite[];
}

export async function createInvite(
    householdId: string,
    role: InviteRole,
): Promise<{ token: string; expiresAt: string }> {
    const { data, error } = await supabase.rpc('create_invite', {
        hid: householdId,
        invite_role: role,
    });
    if (error) throw error;
    const row = (data as { invite_token: string; invite_expires_at: string }[])[0];
    return { token: row.invite_token, expiresAt: row.invite_expires_at };
}

export async function revokeInvite(inviteId: string): Promise<void> {
    const { error } = await supabase.rpc('revoke_invite', { invite_id: inviteId });
    if (error) throw error;
}

export async function previewInvite(token: string): Promise<InvitePreview> {
    const { data, error } = await supabase.rpc('preview_invite', { invite_token: token });
    if (error) throw error;
    const row = (data as InvitePreview[])[0];
    return row ?? { household_id: null, household_name: null, invite_role: null, status: 'invalid' };
}

/** Joins the household and returns its id. */
export async function acceptInvite(token: string): Promise<string> {
    const { data, error } = await supabase.rpc('accept_invite', { invite_token: token });
    if (error) throw error;
    return data as string;
}
