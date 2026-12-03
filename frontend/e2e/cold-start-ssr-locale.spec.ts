import { expect, test } from '@playwright/test'

import { spawn, type ChildProcess } from 'node:child_process'

import { once } from 'node:events'

import { localPort } from '../scripts/test-support.mjs'

// Regression test for the cold-start concurrent SSR locale bug: a fresh
// production server must render each of the first concurrent /login requests
// in its own Accept-Language locale, not leak one locale across all of them.
//
// The test spawns its own server.mjs on a dedicated free port so the process
// is guaranteed cold (the shared Playwright webServer has already served the
// health-check URL and may be warm). Raw fetch is used to inspect the SSR'd
// HTML before any client-side rendering.

async function waitForHealth(server: ChildProcess, base: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let lastErr: unknown = null
  while (Date.now() < deadline) {
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error('Cold SSR process exited before it was ready')
    }
    try {
      const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(1_000) })
      if (res.ok) return
      lastErr = new Error(`health returned ${res.status}`)
    } catch (err) {
      lastErr = err
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`server did not become healthy: ${String(lastErr)}`)
}

async function stopServer(server: ChildProcess): Promise<void> {
  if (server.exitCode !== null || server.signalCode !== null) return
  const exited = once(server, 'exit')
  server.kill('SIGTERM')
  const timer = setTimeout(() => server.kill('SIGKILL'), 2_000)
  try { await exited } finally { clearTimeout(timer) }
}

test('cold-start: concurrent /login requests each render in their own locale', async () => {
  const port = await localPort()
  const baseUrl = new URL(process.env.BETTER_AUTH_URL || 'http://127.0.0.1')
  baseUrl.port = String(port)
  const base = baseUrl.origin

  const server = spawn('node', ['server.mjs'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      BETTER_AUTH_URL: base,
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  })

  try {
    await waitForHealth(server, base)

    // 12 concurrent requests, alternating it-IT and en-US, sent before any
    // other /login request has warmed the server.
    const locales = Array.from({ length: 12 }, (_, i) =>
      i % 2 === 0 ? 'it-IT,it;q=0.9' : 'en-US,en;q=0.9',
    )

    const htmlBodies = await Promise.all(
      locales.map((acceptLanguage) =>
        fetch(`${base}/login`, {
          headers: { 'Accept-Language': acceptLanguage },
        }).then(async (res) => {
          expect(res.status).toBe(200)
          return res.text()
        }),
      ),
    )

    for (let i = 0; i < htmlBodies.length; i++) {
      const html = htmlBodies[i]
      if (locales[i].startsWith('it')) {
        expect(
          html,
          `request #${i} (it) should contain the Italian heading`,
        ).toContain('Accedi al tuo Vault')
        expect(html).not.toContain('Sign in to your Vault')
      } else {
        expect(
          html,
          `request #${i} (en) should contain the English heading`,
        ).toContain('Sign in to your Vault')
        expect(html).not.toContain('Accedi al tuo Vault')
      }
    }
  } finally {
    await stopServer(server)
  }
})
