import { defineConfig } from '@playwright/test'

const frontendPort = process.env.STARWARD_E2E_FRONTEND_PORT
const backendPort = process.env.STARWARD_E2E_BACKEND_PORT
if (!frontendPort || !backendPort) {
  throw new Error('Run pnpm test:e2e or pnpm test:stack to provision the isolated test stack.')
}
const frontend = `http://127.0.0.1:${frontendPort}`
const backend = `http://127.0.0.1:${backendPort}`

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: frontend,
    locale: 'en-US',
    launchOptions: { executablePath: process.env.STARWARD_TEST_CHROMIUM },
    trace: 'off', // Passwords and credentials are deliberately never captured.
  },
  webServer: [
    {
      command: 'cargo run --locked --manifest-path ../backend/Cargo.toml',
      url: `${backend}/api/health`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: { HOST: '127.0.0.1', PORT: backendPort, CORS_ORIGIN: frontend },
    },
    {
      command: 'node server.mjs',
      url: `${frontend}/api/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: { HOST: '127.0.0.1', PORT: frontendPort },
    },
  ],
})
