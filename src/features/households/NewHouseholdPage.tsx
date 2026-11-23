import { useNavigate } from 'react-router-dom';
import { Stack } from '../../components/ui';
import { CreateHouseholdForm } from './CreateHouseholdForm';
import { rememberHousehold } from './lastHousehold';

export function NewHouseholdPage() {
    const navigate = useNavigate();

    function handleCreated(id: string) {
        rememberHousehold(id);
        navigate(`/h/${id}`, { replace: true });
    }

    return (
        <Stack gap="xl">
            <header className="page-heading">
                <p className="eyebrow">New household</p>
                <h1>Start another household</h1>
                <p className="muted">Keep a separate calendar and lists for a different home or group.</p>
            </header>
            <CreateHouseholdForm onCreated={handleCreated} />
        </Stack>
    );
}
