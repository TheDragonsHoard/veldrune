import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Tapping a phone notification while Veldrune is already open: the service
 * worker asks the open app to go to that page, without reloading it.
 */
export function useOpenPageFromNotifications() {
    const navigate = useNavigate();
    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        const handle = (event: MessageEvent) => {
            const path = (event.data as { type?: string; path?: unknown } | null)?.path;
            if (event.data?.type === 'open-page' && typeof path === 'string' && path.startsWith('/') && !path.startsWith('//')) {
                navigate(path);
            }
        };
        navigator.serviceWorker.addEventListener('message', handle);
        return () => navigator.serviceWorker.removeEventListener('message', handle);
    }, [navigate]);
}
