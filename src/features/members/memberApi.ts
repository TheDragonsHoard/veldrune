import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';
import type { PermissionKey } from './permissions';

export interface HouseholdMember {
    membership_id: string;
    person_id: string;
    display_name: string;
    role_id: string;
    role_name: string;
    is_self: boolean;
}

export interface PendingInvite {
    id: string;
    email: string;
    role_id: string;
    expires_at: string;
}

export interface MyInvitation {
    invitation_id: string;
    household_id: string;
    household_name: string;
    role_name: string;
    invited_by_name: string;
    expires_at: string;
}

/** The signed-in user's permissions in one household. */
export async function fetchMyPermissions(householdId: string): Promise<PermissionKey[]> {
    const { data, error } = await supabase.rpc('my_permissions', { hid: householdId });
    if (error) throw error;
    return (data ?? []) as PermissionKey[];
}

/**
 * The household's members. Several pages and overview tiles load this at the same
 * moment (Chores and Pets on the overview), so calls in flight together share one
 * request. Nothing is kept between loads, so a changed role or removed member always
 * shows on the next load.
 */
export function listHouseholdMembers(householdId: string): Promise<HouseholdMember[]> {
    return queryClient.fetchQuery({
        queryKey: ['members', householdId],
        queryFn: () => loadHouseholdMembers(householdId),
        staleTime: 0,
    });
}

async function loadHouseholdMembers(householdId: string): Promise<HouseholdMember[]> {
    const { data, error } = await supabase.rpc('list_household_members', { hid: householdId });
    if (error) throw error;
    return (data ?? []) as HouseholdMember[];
}

export async function inviteMember(
    householdId: string,
    email: string,
    roleId: string,
): Promise<void> {
    const { error } = await supabase.rpc('invite_member', {
        hid: householdId,
        invitee_email: email,
        role_id_input: roleId,
    });
    if (error) throw error;
}

export async function listPendingInvites(householdId: string): Promise<PendingInvite[]> {
    const { data, error } = await supabase
        .from('household_invitations')
        .select('id, email, role_id, expires_at')
        .eq('household_id', householdId)
        .eq('status', 'pending')
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as PendingInvite[];
}

export async function revokeInvitation(inviteId: string): Promise<void> {
    const { error } = await supabase.rpc('revoke_invitation', { inv_id: inviteId });
    if (error) throw error;
}

export async function setMemberRole(membershipId: string, roleId: string): Promise<void> {
    const { error } = await supabase.rpc('set_member_role', {
        membership_id_input: membershipId,
        new_role_id: roleId,
    });
    if (error) throw error;
}

/** Invitations sent to the signed-in user's verified email. */
export async function listMyInvitations(): Promise<MyInvitation[]> {
    const { data, error } = await supabase.rpc('my_pending_invitations');
    if (error) throw error;
    return (data ?? []) as MyInvitation[];
}

/** Accepting returns the household id. Declining returns null. */
export async function respondToInvitation(
    inviteId: string,
    shouldAccept: boolean,
): Promise<string | null> {
    const { data, error } = await supabase.rpc('respond_invitation', {
        inv_id: inviteId,
        should_accept: shouldAccept,
    });
    if (error) throw error;
    // Accepting adds a household; it must be in the list before the app opens it
    if (shouldAccept) await queryClient.invalidateQueries({ queryKey: ['households'] });
    return (data as string | null) ?? null;
}
