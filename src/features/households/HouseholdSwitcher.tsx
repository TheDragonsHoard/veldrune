import { Link, useMatch, useNavigate } from 'react-router-dom';
import { rememberHousehold } from './lastHousehold';
import { useHouseholds } from './useHouseholds';

export function HouseholdSwitcher() {
    const match = useMatch('/h/:householdId');
    const currentId = match?.params.householdId ?? '';
    const navigate = useNavigate();
    const { households, loading } = useHouseholds();

    if (loading || households.length === 0) return null;

    function handleChange(id: string) {
        rememberHousehold(id);
        navigate(`/h/${id}`);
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
            <Link to="/new-household" className="link household-switcher__new">
                + New
            </Link>
        </div>
    );
}
