import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // In development the API is `wrangler dev`, run separately (npm run dev:server).
  server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
  // Other checkouts live under .worktrees; their tests are not ours.
  test: { exclude: [...configDefaults.exclude, '**/node_modules/**', '**/.worktrees/**'] },
})
