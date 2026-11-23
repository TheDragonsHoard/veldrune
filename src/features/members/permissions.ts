export const PERMISSION_KEYS = [
    'manage_household',
    'manage_members',
    'manage_roles',
    'manage_calendar',
    'manage_content',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
    manage_household: 'Household settings',
    manage_members: 'Members',
    manage_roles: 'Roles',
    manage_calendar: 'Calendar',
    manage_content: "Everyone's items",
};

export const PERMISSION_HINTS: Record<PermissionKey, string> = {
    manage_household: 'Rename the household and see private events in it.',
    manage_members: 'Invite people by email and change member roles.',
    manage_roles: 'Create and edit custom roles for this household.',
    manage_calendar: 'Connect or disconnect Google Calendar and share events.',
    manage_content: "Edit or delete events, lists, and chores made by others.",
};

export function summarizePermissions(keys: PermissionKey[]): string {
    if (keys.length === 0) return 'No extra permissions';
    return keys.map((key) => PERMISSION_LABELS[key]).join(', ');
}
