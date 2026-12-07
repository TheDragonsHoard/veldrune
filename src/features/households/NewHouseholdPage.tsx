import { useNavigate } from 'react-router-dom';
import { Page } from '../../components/ui';
import { CreateHouseholdForm } from './CreateHouseholdForm';
import { rememberHousehold } from './lastHousehold';

export function NewHouseholdPage() {
    const navigate = useNavigate();

    function handleCreated(id: string) {
        rememberHousehold(id);
        navigate(`/h/${id}`, { replace: true });
    }

    return (
        <Page
            eyebrow="New household"
            title="Start another household"
            purpose="Keep a separate calendar and lists for a different home or group."
            frame="read"
        >
            <CreateHouseholdForm onCreated={handleCreated} />
        </Page>
    );
}
