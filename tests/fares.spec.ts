import { createHash } from 'node:crypto'
import { test, expect } from './test'
import { openStop, route, seed, stop } from './fixtures'
import { navigateTab } from './navigation'

for (const width of [360, 430]) {
    test(`boarding fares and same-stop comparisons at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 852 })
        const prices =
            '2026-12-11\n20261225\nKMB:1A:O:1\tABC,ABC,ABC\t1:8,2:5\nKMB:2:O:1\tABC,ABC,ABC\t1:6\nKMB:10:O:1\tABC,ABC,ABC\t1:4'
        await page.route('**/snapshot.tsv*', (r) =>
            r.fulfill({
                contentType: 'application/javascript',
                body: 'export default ' + JSON.stringify(prices),
            }),
        )
        await seed(
            page,
            2,
            { route: { ...route, stops: [1, 2, 3].map((seq) => ({ id: stop.id, seq })) }, stop },
            ['1A', '2', '10', '11'],
        )
        await navigateTab(page, 'Routes')
        await page.getByRole('button', { name: '1', exact: true }).click()
        await page.getByRole('button', { name: 'A', exact: true }).click()
        await page.locator('.route-row').click()
        await expect(page.locator('.fare-summary')).toHaveText('Fare $5.0 – $8.0')
        await expect(page.locator('.fare-divider')).toContainText('$8.0 → $5.0')
        await expect(page.locator('.stop-fare')).toHaveText(['$8.0', '$5.0'])
        await page.locator('.stop-main').first().click()
        await expect(page.locator('.stop-expanded').getByText(/Fare \$/)).toHaveCount(0)
        await page.getByRole('button', { name: 'Other routes at this stop' }).click()
        const table = page.locator('.other-routes')
        const fare = table.getByRole('button', { name: 'Fare', exact: true })
        expect(await table.evaluate((el) => el.getBoundingClientRect().right <= innerWidth)).toBe(
            true,
        )
        await fare.click()
        await expect(table.locator('.route-badge')).toHaveText(['10', '2', '11'])
        await expect(table.locator('.comparison-fare')).toHaveText([
            '$4.0Cheapest',
            '$6.0+$2.0',
            '—',
        ])
        await fare.click()
        await expect(table.locator('.route-badge')).toHaveText(['2', '10', '11'])
        await table.locator('tbody button').first().click()
        await expect(page.locator('.fare-summary')).toHaveText('Fare $6.0 (flat)')
        await expect(page.locator('.stop-fare')).toHaveCount(0)
        await expect(page.locator('.stop-main').first()).toHaveAttribute('aria-expanded', 'true')
        await page.getByRole('button', { name: 'Save stop', exact: true }).click()
        await page.getByRole('button', { name: 'Done', exact: true }).click()
        await navigateTab(page, 'Saved')
        await expect(page.locator('.bookmark-route small')).toContainText('· $6.0')
        await page.locator('.bookmark-label button').click()
        await page.getByLabel('Show fare', { exact: true }).uncheck()
        await page.getByRole('button', { name: 'Done', exact: true }).click()
        await page.reload()
        await expect(page.locator('.bookmark-route small')).toHaveText('To Star Ferry')
        await navigateTab(page, 'Settings')
        await page.getByLabel('Show fares').uncheck()
        await navigateTab(page, 'Saved')
        await page.locator('.bookmark-route').click()
        await expect(page.locator('.fare-summary')).toHaveCount(0)
    })
}

test('an unavailable fare snapshot leaves the ETA and original comparison columns usable', async ({
    page,
}) => {
    await page.route('**/snapshot.tsv*', (r) => r.abort())
    await seed(page)
    await openStop(page)
    await expect(page.locator('.arrival-time')).toHaveCount(1)
    await expect(page.locator('.fare-summary')).toHaveCount(0)
    await page.getByRole('button', { name: 'Other routes at this stop' }).click()
    await expect(page.locator('.other-routes th[scope=col]')).toHaveCount(3)
    await expect(page.locator('.other-routes tbody tr')).toHaveCount(1)
})

test('refreshes published fares and preserves the verified edition across corruption and offline reload', async ({
    page,
    context,
}) => {
    const raw =
        '2026-12-12\n20270101\nKMB:1A:O:1\tABC,ABC\t1:9.5\nCTB:2:O:1\t01,02\t1:5\nNLB:1\t1,2\t1:5\t1:7\nTD:2\t1,2\t1:5'
    let corrupt = false
    let requests = 0
    await context.route('**/catalog/citybus/fares/**', async (req) => {
        const body = JSON.stringify({
            raw: corrupt ? raw.replace('9.5', '9.6') : raw,
            effectiveFrom: 1,
        })
        const sha256 = createHash('sha256').update(body).digest('hex')
        if (req.request().url().endsWith('manifest.json')) {
            requests++
            await req.fulfill({
                json: {
                    schemaVersion: 1,
                    updatedAt: Date.now(),
                    file: 'snapshot-' + sha256 + '.json',
                    sha256,
                    bytes: Buffer.byteLength(body),
                },
            })
        } else await req.fulfill({ body: corrupt ? body.replace('9.6', '9.9') : body })
    })
    await context.route('https://data.etabus.gov.hk/**', (req) => req.abort())
    await context.route('https://rt.data.gov.hk/**', (req) => req.abort())
    await seed(page, 2, {
        route: { ...route, stops: [1, 2].map((seq) => ({ id: stop.id, seq })) },
        stop,
    })
    await navigateTab(page, 'Settings')
    await expect(page.getByText(/Fare data as of 2026-12-12/)).toBeVisible()
    corrupt = true
    await page.getByRole('button', { name: 'Refresh route data' }).click()
    await expect(page.getByText(/Could not refresh fares/)).toBeVisible()
    expect(requests).toBe(2)
    await page.reload()
    await navigateTab(page, 'Routes')
    await page.getByRole('button', { name: '1', exact: true }).click()
    await page.getByRole('button', { name: 'A', exact: true }).click()
    await page.locator('.route-row').click()
    await expect(page.locator('.fare-summary')).toHaveText('Fare $9.5 (flat)')
    expect(requests).toBe(2)
})
