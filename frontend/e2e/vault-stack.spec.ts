import { createHmac, randomUUID } from 'node:crypto'
import { expect, test } from './browser-fixture'

test('local sessions persist their own credentials through the vault proxy', async ({ page, browser }) => {
  const title = 'Synthetic browser fixture credential'
  const password = 'synthetic-stack-password-only'
  const credentialPassword = 'synthetic-vault-item-only'
  // Public RFC 6238 SHA-1 fixture, as supplied by an external issuer.
  const fixtureSeed = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  const enrollment = `otpauth://totp/Fixture:owner?secret=${fixtureSeed}&issuer=Fixture&algorithm=SHA1`
  const suffix = randomUUID()
  const ownerEmail = `owner-${suffix}@fixture.example.test`

  await page.goto('/vault')
  await expect(page).toHaveURL(/\/login$/)
  const unauthenticated = await page.request.get('/api/v1/vaults')
  expect(unauthenticated.status()).toBe(401)
  expect(unauthenticated.headers()['cache-control']).toBe('no-store')

  await page.getByRole('tab', { name: 'Register', exact: true }).click()
  await page.getByLabel('Full name', { exact: true }).fill('Fixture Owner')
  await page.getByLabel('Email', { exact: true }).fill(ownerEmail)
  await page.getByLabel('Password (min. 8 characters)', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page).toHaveURL(/\/vault$/)

  // Real Better Auth session cookie, frontend HTTP proxy and Rust/PostgreSQL vault.
  const vaults = await page.request.get('/api/v1/vaults')
  expect(vaults.ok()).toBe(true)
  const personal = (await vaults.json()).find((vault: { is_personal: boolean }) => vault.is_personal)
  expect(personal?.id).toBeTruthy()

  const created = await page.request.post('/api/v1/credentials', {
    data: {
      vault_id: personal.id,
      title,
      category: 'login',
      username: 'synthetic-owner',
      password: credentialPassword,
      fields: { totp: enrollment },
    },
  })
  expect(created.status()).toBe(201)
  expect(created.headers()['cache-control']).toBe('no-store')
  const { id } = await created.json()
  expect(id).toBeTruthy()
  const origin = new URL(page.url()).origin
  const signedOut = await page.request.post('/api/auth/sign-out', { headers: { Origin: origin } })
  expect(signedOut.ok()).toBe(true)
  await page.goto('/vault')
  await expect(page).toHaveURL(/\/login$/)
  await page.getByLabel('Email', { exact: true }).fill(ownerEmail)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/vault$/)
  const otpPath = `/api/v1/credentials/${id}/otp`
  const otp = await page.request.get(otpPath)
  expect(otp.status()).toBe(200)
  expect(otp.headers()['cache-control']).toBe('no-store')
  const otpBody = await otp.text()
  expect(otpBody.includes(fixtureSeed)).toBe(false)
  const { code, algorithm, digits, period, expires_at } = JSON.parse(otpBody)
  expect({ algorithm, digits, period }).toEqual({ algorithm: 'SHA1', digits: 6, period: 30 })

  const counter = Buffer.alloc(8)
  const step = Date.parse(expires_at) / 30_000 - 1
  expect(Math.abs(step - Math.floor(Date.now() / 30_000))).toBeLessThanOrEqual(1)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', '12345678901234567890').update(counter).digest()
  const truncated = digest.readUInt32BE(digest[digest.length - 1] & 0x0f) & 0x7fff_ffff
  expect(code).toBe(String(truncated % 1_000_000).padStart(6, '0'))

  await page.clock.setFixedTime(new Date(59_000))
  await page.getByText(title, { exact: true }).click()
  await expect(page.getByTestId('otp-live-code')).toHaveText('287 082')

  const cleanContext = await browser.newContext({ baseURL: origin })
  try {
    const reader = await cleanContext.request.post('/api/auth/sign-up/email', {
      headers: { Origin: origin },
      data: { name: 'Fixture Reader', email: `reader-${suffix}@fixture.example.test`, password },
    })
    expect(reader.ok()).toBe(true)
    const readerVaults = await cleanContext.request.get('/api/v1/vaults')
    expect(readerVaults.ok()).toBe(true)
    expect((await readerVaults.json()).map((vault: { id: string }) => vault.id)).not.toContain(personal.id)
    const denied = await cleanContext.request.get(`/api/v1/credentials/${id}`)
    expect(denied.status()).toBe(404)
    expect(denied.headers()['cache-control']).toBe('no-store')
    expect(await denied.text()).not.toContain(credentialPassword)
    const deniedOtp = await cleanContext.request.get(otpPath)
    expect(deniedOtp.status()).toBe(404)
    expect((await deniedOtp.text()).includes(fixtureSeed)).toBe(false)
  } finally {
    await cleanContext.close()
  }
})
