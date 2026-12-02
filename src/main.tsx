import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { LazyMotion, MotionConfig } from 'motion/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import App from './App';
import { ConfirmProvider } from './components/ui';
import { AuthProvider } from './features/auth';
import './styles/index.css';

const loadMotionFeatures = () => import('./lib/motionFeatures').then((module) => module.default);

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <MotionConfig reducedMotion="user">
            {/* Animation features load after the first page (lib/motionFeatures.ts). strict makes any
                full motion.* component an error, since it would bring the whole library back. */}
            <LazyMotion features={loadMotionFeatures} strict>
                <QueryClientProvider client={queryClient}>
                    <BrowserRouter>
                        <AuthProvider>
                            <ConfirmProvider>
                                <App />
                            </ConfirmProvider>
                        </AuthProvider>
                    </BrowserRouter>
                </QueryClientProvider>
            </LazyMotion>
        </MotionConfig>
    </StrictMode>,
);
