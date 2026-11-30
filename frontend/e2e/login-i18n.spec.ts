import { expect, test } from './browser-fixture'

const languages = [
  { locale: 'it-IT', lang: 'it', title: 'Accedi al tuo Vault', register: 'Registrati', fullName: 'Nome completo', login: 'Accedi' },
  { locale: 'en-US', lang: 'en', title: 'Sign in to your Vault', register: 'Register', fullName: 'Full name', login: 'Sign in' },
]

for (const language of languages) {
  test.describe(language.locale, () => {
    test.use({ locale: language.locale })
    test('renders and hydrates both authentication forms in the same locale', async ({ page }) => {
      const hydrationErrors: string[] = []
      const capture = (message: string) => {
        if (/hydrat|react error #418|#418/i.test(message)) hydrationErrors.push(message)
      }
      page.on('console', (message) => { if (message.type() === 'error') capture(message.text()) })
      page.on('pageerror', (error) => capture(error.message))

      await page.goto('/login', { waitUntil: 'domcontentloaded' })
      await expect(page).toHaveTitle('Vesta — Password Manager')
      await expect(page.getByText('Vesta', { exact: true })).toBeVisible()
      await expect(page.getByRole('heading', { level: 1, name: language.title })).toBeVisible()
      const loadedFonts = await page.evaluate(async () => {
        await document.fonts.ready
        return [...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family)
      })
      expect(loadedFonts).toEqual(expect.arrayContaining(['Source Serif 4', 'Source Sans 3']))
      await expect(page.locator('html')).toHaveAttribute('lang', language.lang)

      // Visible tab/form state proves the SSR page is interactive after hydration.
      await page.getByRole('tab', { name: language.register, exact: true }).click()
      await expect(page.getByLabel(language.fullName, { exact: true })).toBeVisible()
      await page.getByRole('tab', { name: language.login, exact: true }).click()
      await expect(page.getByRole('button', { name: language.login, exact: true })).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('lang', language.lang)
      expect(hydrationErrors).toEqual([])
    })
  })
}
