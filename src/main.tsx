import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import App from './App';
import { ConfirmProvider } from './components/ui';
import { AuthProvider } from './features/auth';
import './styles/index.css';

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <MotionConfig reducedMotion="user">
            <QueryClientProvider client={queryClient}>
                <BrowserRouter>
                    <AuthProvider>
                        <ConfirmProvider>
                            <App />
                        </ConfirmProvider>
                    </AuthProvider>
                </BrowserRouter>
            </QueryClientProvider>
        </MotionConfig>
    </StrictMode>,
);
