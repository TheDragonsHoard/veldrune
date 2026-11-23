import { supabase } from '../../lib/supabase';
import type { PermissionKey } from './permissions';

export interface Role {
    id: string;
    name: string;
    permissions: PermissionKey[];
    is_system: boolean;
    system_key: 'host' | 'manager' | 'member' | null;
}

/** Built-in roles first, then custom roles by name. */
export async function fetchRoles(householdId: string): Promise<Role[]> {
    const { data, error } = await supabase
        .from('household_roles')
        .select('id, name, permissions, is_system, system_key')
        .eq('household_id', householdId)
        .order('is_system', { ascending: false })
        .order('name');
    if (error) throw error;
    return (data ?? []) as Role[];
}

export async function createRole(
    householdId: string,
    name: string,
    permissions: PermissionKey[],
): Promise<void> {
    const { error } = await supabase.rpc('create_role', {
        hid: householdId,
        role_name: name,
        perms: permissions,
    });
    if (error) throw error;
}

export async function updateRole(
    roleId: string,
    name: string,
    permissions: PermissionKey[],
): Promise<void> {
    const { error } = await supabase.rpc('update_role', {
        role_id_input: roleId,
        role_name: name,
        perms: permissions,
    });
    if (error) throw error;
}

export async function deleteRole(roleId: string): Promise<void> {
    const { error } = await supabase.rpc('delete_role', { role_id_input: roleId });
    if (error) throw error;
}
