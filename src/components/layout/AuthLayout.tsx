import { Wordmark } from '../brand';
import { AnimatedOutlet } from '../motion';

export function AuthLayout() {
    return (
        <div className="auth-shell">
            <header className="auth-header">
                <Wordmark to="/" />
            </header>
            <main className="auth-main">
                <AnimatedOutlet className="auth-page" />
            </main>
        </div>
    );
}
