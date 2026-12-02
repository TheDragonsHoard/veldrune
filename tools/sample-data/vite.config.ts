/*
  DEVELOPMENT ONLY. Serves the real app with src/lib/supabase.ts swapped for
  supabaseStandIn.ts, so every page runs on sample data with no sign-in.

  npm run dev:sample      open http://localhost:5199 and click around
  npm run check:pages     starts this server itself and checks every page
*/
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import appConfig, { ocrFiles } from '../../vite.config.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '../..');
const standIn = path.resolve(here, 'supabaseStandIn.ts');

export const SAMPLE_PORT = Number(process.env.SAMPLE_PORT ?? 5199);

/** Points every import of src/lib/supabase.ts at the stand-in. */
function sampleDataPlugin(): Plugin {
    return {
        name: 'veldrune-sample-data',
        enforce: 'pre',
        async resolveId(source, importer, options) {
            // Matches '../../lib/supabase' and lib/auth.ts's './supabase'
            if (!importer || !/(^|\/)supabase$/.test(source)) return null;
            const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
            if (resolved && resolved.id.replace(/\\/g, '/').endsWith('/src/lib/supabase.ts')) return standIn;
            return null;
        },
    };
}

export default defineConfig({
    root: projectRoot,
    // Kept apart from the normal dev server's cache, so both can run at once
    cacheDir: path.resolve(projectRoot, 'node_modules/.vite-sample'),
    plugins: [sampleDataPlugin(), react(), ocrFiles()],
    server: { port: SAMPLE_PORT, strictPort: true },
    // check:pages --build: the same file splitting as the real build, served on the same port
    build: appConfig.build,
    preview: { port: SAMPLE_PORT, strictPort: true },
});
