import { navigateTab } from './navigation'
import { expect, test } from './test'
import sharp from 'sharp'
import { seed } from './fixtures'

for (const colorScheme of ['light', 'dark'] as const) {
    test(`glass chrome transmits its backdrop in ${colorScheme} appearance`, async ({ page }) => {
        await page.emulateMedia({ colorScheme })
        await page.setViewportSize({ width: 390, height: 844 })
        await seed(page)
        // A controlled underlay tests rendered transmission, not just a CSS declaration.
        // It is independent of operator data and removed before capturing the real UI.
        await page.evaluate(() => {
            const probe = document.createElement('div')
            probe.id = 'glass-probe'
            Object.assign(probe.style, {
                position: 'fixed',
                inset: '0',
                zIndex: '1',
                pointerEvents: 'none',
            })
            document.body.append(probe)
        })
        const nav = page.locator('.tab-bar')
        const sample = async (color: string) => {
            await page.locator('#glass-probe').evaluate((element, color) => {
                element.style.background = color
            }, color)
            const { data, info } = await sharp(await nav.screenshot({ scale: 'css' }))
                .removeAlpha()
                .raw()
                .toBuffer({ resolveWithObject: true })
            const offset = (12 * info.width + Math.floor(info.width / 2)) * info.channels
            return [...data.subarray(offset, offset + 3)]
        }
        const red = await sample('rgb(230, 40, 40)')
        const blue = await sample('rgb(40, 40, 230)')
        expect(red[0] - blue[0]).toBeGreaterThan(40)
        expect(blue[2] - red[2]).toBeGreaterThan(40)
        await page.locator('#glass-probe').evaluate((element) => element.remove())
        for (const tab of ['Saved', 'Nearby', 'Routes', 'Settings']) {
            await navigateTab(page, tab)
            expect(
                await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
            ).toBe(true)
        }
        await page.emulateMedia({ contrast: 'more' })
        await expect(nav.locator(':scope > .lg-nav > .lg-track__glass')).toHaveCSS(
            'backdrop-filter',
            'none',
        )
    })
}
