import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        // Pages are already split (App.tsx loads them on demand). These groups keep the
        // big libraries in their own files, which change rarely, so browsers can keep
        // them cached across deploys instead of downloading them with every update.
        // motion has no group: its animation features load later (lib/motionFeatures.ts),
        // and a group would pull them into the first download.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/, priority: 40 },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/, priority: 30 },
            { name: 'ui-kit', test: /node_modules[\\/](@radix-ui|@floating-ui|lucide-react|@tanstack)[\\/]/, priority: 20 },
          ],
        },
      },
    },
  },
})
