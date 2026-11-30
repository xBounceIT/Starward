import { test as base } from '@playwright/test'

export { expect } from '@playwright/test'

export const test = base.extend<{ blockExternalResources: void }>({
  blockExternalResources: [async ({ context, baseURL }, use) => {
    const origin = new URL(baseURL ?? '').origin
    // Visual assets such as hosted fonts are not part of the app contract.
    await context.route((url) => url.origin !== origin, (route) => route.abort())
    await use()
  }, { auto: true }],
})
