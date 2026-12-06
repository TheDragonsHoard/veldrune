import { defineConfig } from 'vitest/config';

// npm test runs every src/**/*.test.ts and *.test.tsx once, plus the Edge Functions' shared rules
// (supabase/functions/_shared, which keep Deno-only code out of tested files);
// npm run test:watch reruns on save.
export default defineConfig({
    test: {
        include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'supabase/functions/_shared/**/*.test.ts'],
        environment: 'node',
        // Dates group by the viewer's local day and month, so tests run in the
        // household's time zone, the same on every computer
        env: { TZ: 'America/Chicago' },
    },
    // Read .env files from a folder that has none, so tests see no Supabase settings,
    // exactly like GitHub Actions (Dec 3, 2026: a test passed here only because of
    // .env.local and failed there). A test that pulls in lib/supabase.ts fails on this
    // PC too. Keep tested rules in files with no database import (money.ts, medMath.ts,
    // wikidataRead.ts).
    envDir: 'tools/no-env',
});
