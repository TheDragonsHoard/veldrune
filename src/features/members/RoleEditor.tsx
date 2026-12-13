import { useState, type FormEvent } from 'react';
import { Alert, Button, Caps, FormField, Input, Stack } from '../../components/ui';
import { cn } from '../../lib/cn';
import { getErrorMessage } from '../../lib/auth';
import { createRole, updateRole, type Role } from './roleApi';
import {
    PERMISSION_HINTS,
    PERMISSION_KEYS,
    PERMISSION_LABELS,
    type PermissionKey,
} from './permissions';

interface RoleEditorProps {
    householdId: string;
    role: Role | null;
    myPermissions: PermissionKey[];
    onSaved: (message: string) => Promise<void>;
    onCancel: () => void;
}

export function RoleEditor({
                               householdId,
                               role,
                               myPermissions,
                               onSaved,
                               onCancel,
                           }: RoleEditorProps) {
    const [name, setName] = useState(role?.name ?? '');
    const [selected, setSelected] = useState<PermissionKey[]>(role?.permissions ?? []);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function toggle(key: PermissionKey, checked: boolean) {
        setSelected((prev) =>
            checked ? [...new Set([...prev, key])] : prev.filter((k) => k !== key),
        );
    }

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) {
            setError('Give the role a name.');
            return;
        }

        setBusy(true);
        setError(null);
        try {
            if (role) {
                await updateRole(role.id, trimmed, selected);
                await onSaved(`Updated the ${trimmed} role.`);
            } else {
                await createRole(householdId, trimmed, selected);
                await onSaved(`Created the ${trimmed} role.`);
            }
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <form className="role-editor" onSubmit={handleSubmit}>
            <Stack gap="md">
                <Caps className="eyebrow">{role ? 'Edit role' : 'New role'}</Caps>

                {error && <Alert tone="error">{error}</Alert>}

                <FormField label="Role name" htmlFor="roleName">
                    <Input
                        id="roleName"
                        maxLength={40}
                        required
                        placeholder="Chore captain"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />
                </FormField>

                <fieldset className="role-editor__perms">
                    <legend className="field__label">Permissions</legend>
                    {PERMISSION_KEYS.map((key) => {
                        const canGrant = myPermissions.includes(key);
                        return (
                            <label
                                key={key}
                                className={cn('share-option role-editor__option', !canGrant && 'share-option--disabled')}
                            >
                                <input
                                    type="checkbox"
                                    checked={selected.includes(key)}
                                    disabled={!canGrant}
                                    onChange={(e) => toggle(key, e.target.checked)}
                                />
                                <span className="role-editor__option-text">
                  <span>{PERMISSION_LABELS[key]}</span>
                  <span className="muted role-editor__hint">{PERMISSION_HINTS[key]}</span>
                </span>
                            </label>
                        );
                    })}
                    <p className="field__hint">You can only grant permissions you hold yourself.</p>
                </fieldset>

                <div className="row">
                    <Button type="submit" loading={busy}>
                        {role ? 'Save role' : 'Create role'}
                    </Button>
                    <Button variant="ghost" onClick={onCancel}>
                        Cancel
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
