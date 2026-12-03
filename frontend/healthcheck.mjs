import { readFileSync } from 'node:fs'
import { get } from 'node:https'
import { isIP } from 'node:net'
import { checkServerIdentity } from 'node:tls'

const port = process.env.PORT || '3000'

if (process.env.VESTA_TLS_CERT_FILE === undefined && process.env.VESTA_TLS_KEY_FILE === undefined) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(4000),
    })
    process.exitCode = response.ok ? 0 : 1
    await response.body?.cancel()
  } catch {
    process.exitCode = 1
  }
} else {
  const origin = new URL(process.env.BETTER_AUTH_URL)
  const hostname = origin.hostname.replace(/^\[|\]$/g, '')
  const caFile = process.env.VESTA_TLS_HEALTH_CA_FILE

  get({
    hostname: '127.0.0.1',
    port,
    path: '/api/health',
    agent: false,
    headers: { host: origin.host },
    servername: isIP(hostname) ? '' : hostname,
    checkServerIdentity: (_, certificate) => checkServerIdentity(hostname, certificate),
    rejectUnauthorized: true,
    ca: caFile ? readFileSync(caFile) : undefined,
    signal: AbortSignal.timeout(4000),
  }, (response) => {
    process.exitCode = response.statusCode === 200 ? 0 : 1
    response.on('error', () => { process.exitCode = 1 })
    response.resume()
  }).on('error', () => { process.exitCode = 1 })
}
