import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'
import { serviceWorker, woff2Only } from './scripts/vite-plugins.ts'

export default defineConfig({
  plugins: [react(), woff2Only(), serviceWorker()],
  // The maps are the bulk of the script and change rarely: their own file, loaded together with the app.
  build: { rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'maps', test: /src[\\/]maps[\\/].*\.json$/ }] } } } },
  // In development the API is `wrangler dev`, run separately (npm run dev:server).
  server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
  // Other checkouts live under .worktrees; their tests are not ours.
  test: { exclude: [...configDefaults.exclude, '**/node_modules/**', '**/.worktrees/**'] },
})
