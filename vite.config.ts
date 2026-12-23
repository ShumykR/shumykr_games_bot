import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // Other checkouts live under .worktrees; their tests are not ours.
  test: { exclude: [...configDefaults.exclude, '**/node_modules/**', '**/.worktrees/**'] },
})
