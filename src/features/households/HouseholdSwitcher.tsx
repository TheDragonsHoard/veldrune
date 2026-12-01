import { Link, useMatch, useNavigate } from 'react-router-dom';
import { rememberHousehold } from './lastHousehold';
import { useHouseholds } from './useHouseholds';

interface HouseholdSwitcherProps {
    /** Called after switching, so a surrounding menu can close. */
    onNavigate?: () => void;
}

export function HouseholdSwitcher({ onNavigate }: HouseholdSwitcherProps) {
    // Matches every page inside a household, not just its overview
    const match = useMatch('/h/:householdId/*');
    const currentId = match?.params.householdId ?? '';
    const navigate = useNavigate();
    const { households, loading } = useHouseholds();

    if (loading || households.length === 0) return null;

    function handleChange(id: string) {
        rememberHousehold(id);
        navigate(`/h/${id}`);
        onNavigate?.();
    }

    return (
        <div className="household-switcher">
            {households.length > 1 && (
                <select
                    aria-label="Switch household"
                    className="input household-switcher__select"
                    value={currentId}
                    onChange={(e) => handleChange(e.target.value)}
                >
                    {!currentId && (
                        <option value="" disabled>
                            Choose a household
                        </option>
                    )}
                    {households.map((h) => (
                        <option key={h.id} value={h.id}>
                            {h.name}
                        </option>
                    ))}
                </select>
            )}
            <Link to="/new-household" className="link household-switcher__new" aria-label="Create a new household">
                + New
            </Link>
        </div>
    );
}
