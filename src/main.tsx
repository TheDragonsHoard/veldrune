import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { LazyMotion, MotionConfig } from 'motion/react';
import { duration, easeOut } from './lib/motion';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import App from './App';
import { ConfirmProvider } from './components/ui';
import { AuthProvider } from './features/auth';
import { ErrorBoundary } from './components/layout/ErrorBoundary';
import { startErrorReporting } from './lib/errorReport';
import { applySavedTheme } from './lib/theme';
import { ThemeProvider } from './lib/ThemeProvider';
import './styles/index.css';

// The saved theme before the first paint (not after it), so colours never flash
applySavedTheme();

// Veldrune's own error log (lib/errorReport.ts); production only
startErrorReporting();

const loadMotionFeatures = () => import('./lib/motionFeatures').then((module) => module.default);

// Lets the app open with no signal (public/sw.js). Production only, so development
// always shows the latest code.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    // Files loaded before the worker was running aren't saved by it, so tell it which
    // ones they were: once it's ready, and again after the other pages have downloaded.
    const sendLoadedFiles = (worker: ServiceWorker | null) => {
        // The worker only keeps this site's own files; it ignores the rest
        const urls = performance.getEntriesByType('resource').map((entry) => entry.name);
        worker?.postMessage({ type: 'save-files', urls });
    };
    window.addEventListener('load', () => {
        navigator.serviceWorker
            .register('/sw.js')
            .then(() => navigator.serviceWorker.ready)
            .then((registration) => {
                sendLoadedFiles(registration.active);
                setTimeout(() => sendLoadedFiles(registration.active), 10_000);
            })
            .catch(() => undefined);
    });
}

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <MotionConfig
            reducedMotion="user"
            transition={{ duration: duration.base, ease: easeOut }}
        >
            {/* Animation features load after the first page (lib/motionFeatures.ts). strict makes any
                full motion.* component an error, since it would bring the whole library back. */}
            <LazyMotion features={loadMotionFeatures} strict>
                <QueryClientProvider client={queryClient}>
                    <BrowserRouter>
                        <ThemeProvider>
                            <AuthProvider>
                                <ConfirmProvider>
                                    <ErrorBoundary>
                                        <App />
                                    </ErrorBoundary>
                                </ConfirmProvider>
                            </AuthProvider>
                        </ThemeProvider>
                    </BrowserRouter>
                </QueryClientProvider>
            </LazyMotion>
        </MotionConfig>
    </StrictMode>,
);
