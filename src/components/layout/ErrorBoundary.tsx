import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '../../lib/errorReport';
import { Button, Card } from '../ui';

interface Props {
    children: ReactNode;
}

interface State {
    error: Error | null;
}

/** A page file from an older deploy that no longer exists: reloading picks up the new one. */
function isStaleDeploy(error: Error): boolean {
    return /dynamically imported module|Importing a module script failed|error loading dynamically imported|ChunkLoadError/i.test(
        error.message,
    );
}

/**
 * Catches a crash anywhere below it, reports it to Veldrune's error log and shows a
 * way back instead of a blank page.
 */
export class ErrorBoundary extends Component<Props, State> {
    state: State = { error: null };

    static getDerivedStateFromError(error: Error): State {
        return { error };
    }

    componentDidCatch(error: Error, info: ErrorInfo) {
        if (!isStaleDeploy(error)) reportError('render', error, info.componentStack ?? undefined);
    }

    render() {
        const { error } = this.state;
        if (!error) return this.props.children;
        const stale = isStaleDeploy(error);
        return (
            <main className="crash-screen">
                <Card elevated className="crash-screen__card">
                    <h1 className="crash-screen__title">{stale ? 'Veldrune was updated' : 'Something went wrong'}</h1>
                    <p className="crash-screen__text">
                        {stale
                            ? 'Reload to get the latest version.'
                            : // Not "it has been reported": a development build or the 11th error in a visit sends nothing
                              'This page ran into a problem. Reloading usually fixes it. If it keeps happening, tell us what you were doing.'}
                    </p>
                    <div className="crash-screen__actions">
                        <Button onClick={() => window.location.reload()}>Reload</Button>
                        {!stale && (
                            <Button variant="secondary" onClick={() => window.location.assign('/app')}>
                                Go to the start
                            </Button>
                        )}
                        {/* A full page load: the router may be what crashed */}
                        {!stale && (
                            <Button variant="ghost" onClick={() => window.location.assign('/account/reports')}>
                                Report a problem
                            </Button>
                        )}
                    </div>
                </Card>
            </main>
        );
    }
}
