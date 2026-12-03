import { navigateTab } from './navigation'
import { expect, test } from './test'
import sharp from 'sharp'
import type { Page } from '@playwright/test'
import { route, seed, simulatePhoneInsets, stop } from './fixtures'

async function belowBar(page: Page) {
    const bounds = (await page.locator('.tab-bar').boundingBox())!
    const y = Math.ceil(bounds.y + bounds.height)
    const { width, height } = page.viewportSize()!
    expect(height - y).toBe(44)
    return sharp(await page.screenshot({ scale: 'css' }))
        .extract({ left: 0, top: y, width, height: height - y })
        .raw()
        .toBuffer()
}

for (const colorScheme of ['light', 'dark'] as const) {
    test(`glass chrome transmits its backdrop in ${colorScheme} appearance`, async ({ page }) => {
        await page.emulateMedia({ colorScheme })
        await page.setViewportSize({ width: 390, height: 844 })
        await simulatePhoneInsets(page)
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
            return { glass: [...data.subarray(offset, offset + 3)], below: await belowBar(page) }
        }
        const red = await sample('rgb(230, 40, 40)')
        const blue = await sample('rgb(40, 40, 230)')
        expect(red.glass[0] - blue.glass[0]).toBeGreaterThan(40)
        expect(blue.glass[2] - red.glass[2]).toBeGreaterThan(40)
        // The glass transmits the underlay, but the full strip below it must hide it.
        expect(red.below.equals(blue.below)).toBe(true)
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

test('Saved keeps the bottom strip clear while scrolling through bookmarked routes', async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const numbers = ['1A', '2', '8', '12', '23', '41']
    await simulatePhoneInsets(page)
    await seed(page, 2, { route, stop }, numbers)
    const bar = page.locator('.tab-bar')
    const toast = page.locator('.toast')
    for (const number of numbers) {
        await navigateTab(page, 'Routes')
        await page
            .locator('.route-row')
            .filter({ has: page.getByText(number, { exact: true }) })
            .click()
        await page.locator('.stop-main').click()
        await page.getByRole('button', { name: 'Save stop', exact: true }).click()
        await page.getByRole('button', { name: 'Done', exact: true }).click()
        await navigateTab(page, 'Saved')
        if (number === numbers[0]) {
            await expect(toast).toBeVisible()
            const notice = (await toast.boundingBox())!
            expect(notice.y + notice.height).toBeLessThan((await bar.boundingBox())!.y)
        }
    }
    const cards = page.locator('.bookmark-card')
    await expect(cards).toHaveCount(numbers.length)
    // Compare resting glass after the save confirmation and tab selection animation finish.
    await expect(toast).toBeHidden({ timeout: 8000 })
    const middle = cards.nth(2).locator('.bookmark-route')
    await middle.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    const position = await page.evaluate(() => scrollY)
    expect(position).toBeGreaterThan(0)
    const midway = await belowBar(page)
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    const last = (await cards.last().boundingBox())!
    expect(last.y + last.height).toBeLessThan((await bar.boundingBox())!.y)
    expect((await belowBar(page)).equals(midway)).toBe(true)

    await page.evaluate((y) => scrollTo(0, y), position)
    await middle.click()
    await expect(page.locator('.route-heading')).toBeVisible()
    await navigateTab(page, 'Saved')
    await expect(cards).toHaveCount(numbers.length)
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(position)
})
