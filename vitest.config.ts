import { defineConfig } from 'vitest/config';

// npm test runs every src/**/*.test.ts once; npm run test:watch reruns on save.
export default defineConfig({
    test: {
        include: ['src/**/*.test.ts'],
        environment: 'node',
        // Dates group by the viewer's local day and month, so tests run in the
        // household's time zone, the same on every computer
        env: { TZ: 'America/Chicago' },
    },
});
