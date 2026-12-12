import { navigateTab } from './navigation'
import { test, expect } from './test'
import AxeBuilder from '@axe-core/playwright'
import { timetableFixture, variantRoute, variantStops } from '../src/services/variants/fixtures'
import captured from '../src/services/variants/fixtures/720.json' with { type: 'json' }
import type { Page } from '@playwright/test'

async function prepare(
    page: Page,
    anchor = false,
    patterns: 'multiple' | 'none' | 'single' | 'duplicate' | 'repeated' | 'circular' = 'multiple',
) {
    const catalog = timetableFixture()
    const route = structuredClone(variantRoute)
    if (patterns === 'repeated') {
        route.stops.splice(3, 0, { id: 'CTB:000002', seq: 4 })
        route.stops.forEach((visit, index) => {
            visit.seq = index + 1
        })
        catalog.stops['2'].name = { en: 'SHARED STOP', tc: '共用車站' }
    }
    if (patterns === 'none') catalog.variants = []
    if (patterns === 'single') catalog.variants = catalog.variants.slice(0, 1)
    if (patterns === 'duplicate')
        catalog.variants = [catalog.variants[0], { ...catalog.variants[0], id: 'TD:9999:1' }]
    await page.clock.install({ time: new Date('2026-10-20T07:55:00+08:00') })
    await page.context().route('https://portal.csdi.gov.hk/**', (req) => req.abort())
    await page.context().route('**/eta/**', (req) =>
        req.fulfill({
            json: {
                data: [
                    {
                        co: 'CTB',
                        route: '720',
                        dir: 'O',
                        stop: req.request().url().split('/').at(-2),
                        seq: 2,
                        eta: '2026-10-20T08:00:00+08:00',
                        dest_en: 'Wing Wo Street',
                    },
                    ...(patterns === 'repeated'
                        ? [
                              {
                                  dir: 'O',
                                  seq: 4,
                                  eta: '2026-10-20T07:58:00+08:00',
                                  dest_en: 'Central',
                              },
                              {
                                  dir: 'O',
                                  seq: 4,
                                  eta: '2026-10-20T08:00:00+08:00',
                                  dest_en: 'Wing Wo Street',
                              },
                              { dir: 'O', seq: 3, eta: '2026-10-20T07:57:00+08:00' },
                          ]
                        : []),
                    { co: 'CTB', route: '720', dir: 'I', seq: 2, eta: '2026-10-20T07:56:00+08:00' },
                ],
            },
        }),
    )
    await page.addInitScript(
        ({ route, routes, stops, catalog, anchor }) => {
            const stop = stops[route.stops.find((visit) => visit.seq === 4)!.id]
            localStorage.setItem(
                'bus-coming-user-v1',
                JSON.stringify({
                    version: 1,
                    language: 'en',
                    theme: 'purple',
                    bookmarks: anchor
                        ? [
                              {
                                  id: 'old-bookmark',
                                  routeId: route.id,
                                  stopId: stop.id,
                                  seq: 4,
                                  group: 'Work',
                                  route,
                                  stop,
                              },
                          ]
                        : [],
                }),
            )
            const request = indexedDB.open('bus-coming-v1', 2)
            request.onupgradeneeded = () => {
                request.result.createObjectStore('snapshots', { keyPath: 'provider' })
                request.result.createObjectStore('responses')
                request.result.createObjectStore('generations')
                request.result.createObjectStore('routeCatalogs', { keyPath: 'provider' })
                request.result.createObjectStore('routeDetails', { keyPath: 'id' })
            }
            request.onsuccess = () => {
                const tx = request.result.transaction(['snapshots', 'responses'], 'readwrite')
                for (const provider of ['KMB', 'CTB', 'NLB'])
                    tx.objectStore('snapshots').put({
                        provider,
                        updatedAt: Date.now(),
                        routes: provider === 'CTB' ? routes : [],
                        stops: provider === 'CTB' ? stops : {},
                        stopRoutes: {},
                    })
                // Preserve refreshed cache on reload; startup must be able to restore it.
                const existing = tx.objectStore('responses').get('td-citybus-variants-v1')
                existing.onsuccess = () => {
                    if (!existing.result)
                        tx.objectStore('responses').put(
                            {
                                at: Date.now(),
                                generation: 1,
                                data: { ...catalog, updatedAt: Date.now() },
                            },
                            'td-citybus-variants-v1',
                        )
                }
                tx.oncomplete = () => request.result.close()
            }
        },
        patterns === 'circular'
            ? {
                  route: anchor
                      ? captured.operator.routes.find((r) => r.bound === 'I')!
                      : captured.operator.routes[0],
                  routes: captured.operator.routes,
                  stops: captured.operator.stops as typeof variantStops,
                  catalog: captured.catalog,
                  anchor,
              }
            : { route, routes: [route], stops: variantStops, catalog, anchor },
    )
    await page.goto('/')
}

async function open720(page: Page) {
    await navigateTab(page, 'Routes')
    await page.getByRole('textbox', { name: 'Route number' }).fill('720')
    await page.locator('.route-row').click()
}

test('glass variant menu fits narrow screens and returns focus on Escape', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await prepare(page)
    await open720(page)
    const picker = page.getByRole('button', { name: 'Route variant', exact: true })
    await picker.click()
    const menu = page.getByRole('menu')
    await expect(menu.getByRole('menuitemradio').first()).toBeFocused()
    await expect
        .poll(() =>
            menu.evaluate((element) => {
                const bounds = element.getBoundingClientRect()
                return (
                    bounds.left >= 0 &&
                    bounds.right <= innerWidth &&
                    element.scrollWidth <= element.clientWidth
                )
            }),
        )
        .toBe(true)
    await page.keyboard.press('End')
    await expect(menu.getByRole('menuitemradio').last()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(picker).toBeFocused()
})

test('selects morning/normal itineraries, preserves manual choice, and retains operator ETA identities', async ({
    page,
}) => {
    await prepare(page)
    await open720(page)
    const picker = page.getByRole('button', { name: 'Route variant', exact: true })
    await expect(page.locator('.variant-name')).toHaveText('Morning · Wing Wo Street')
    await expect(page.locator('.route-heading h1')).toHaveText('To Wing Wo Street')
    await expect(page.locator('.stop-main')).toHaveCount(4)
    expect(
        (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze())
            .violations,
    ).toEqual([])
    await expect(page.locator('.stop-main').filter({ hasText: 'Normal stop' })).toHaveCount(0)
    await page.locator('.stop-main').filter({ hasText: 'Shared stop' }).click()
    await expect(page.locator('.arrival-time')).toHaveCount(1)
    await expect(page.locator('.arrival-clock')).toHaveText('08:00')
    await page.getByRole('button', { name: 'Save stop', exact: true }).click()
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    const saved = await page.evaluate(
        () => JSON.parse(localStorage.getItem('bus-coming-user-v1')!).bookmarks[0],
    )
    expect(saved.routeId).toBe('CTB:720:O:1')
    expect(saved.stopId).toBe('CTB:000002')
    expect(saved.seq).toBe(2)
    expect(saved.route.stops).toHaveLength(6)
    await picker.click()
    await expect(page.getByRole('menuitemradio', { name: /Automatic/ })).toBeChecked()
    await page.getByRole('menuitemradio', { name: /Morning/ }).click()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await page.clock.fastForward(2 * 60 * 60 * 1000)
    await expect(page.locator('.variant-name')).toHaveText('Morning · Wing Wo Street')
    await picker.click()
    await expect(page.getByRole('menuitemradio', { name: /Morning/ })).toBeChecked()
    await page.getByRole('menuitemradio', { name: /Automatic/ }).click()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.locator('.variant-name')).toHaveText('Normal · Macao Ferry')
    await expect(page.locator('.stop-main').filter({ hasText: 'Normal stop' })).toHaveCount(1)
    await picker.click()
    await expect(page.getByRole('menuitemradio', { name: /Automatic/ })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitemradio', { name: 'Operator stop list' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(picker).toBeFocused()
    await expect(page.locator('.stop-main')).toHaveCount(6)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({
        path: `artifacts/variants-${test.info().project.name}.png`,
        fullPage: true,
    })
})

test('a saved stop restricts the automatic choice to variants serving it and restores the timetable offline', async ({
    page,
    context,
}) => {
    await prepare(page, true)
    await page.locator('.bookmark-route').click()
    await expect(page.locator('.variant-name')).toHaveText('Normal · Macao Ferry')
    await expect(page.locator('.stop-row.expanded')).toContainText('Normal stop')
    await context.setOffline(true)
    // Reload a cached timetable through the existing origin; the dev shell itself
    // is tested offline separately against the production service worker.
    await context.setOffline(false)
    await page.reload()
    await page.locator('.bookmark-route').click()
    await context.setOffline(true)
    await expect(page.locator('.variant-name')).toHaveText('Normal · Macao Ferry')
    await expect(page.getByRole('button', { name: 'Route variant', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: 'Route variant', exact: true }).click()
    await page.getByRole('menuitemradio', { name: /Morning/ }).click()
    await expect(page.locator('.stop-main').filter({ hasText: 'Morning stop' })).toHaveCount(1)
    await expect(page.locator('.stop-main').filter({ hasText: 'Normal stop' })).toHaveCount(0)
    expect(
        await page.evaluate(
            () => JSON.parse(localStorage.getItem('bus-coming-user-v1')!).bookmarks[0].id,
        ),
    ).toBe('old-bookmark')
})

test('automatic selection advances with the clock and exposes Traditional Chinese controls', async ({
    page,
}) => {
    await prepare(page)
    await open720(page)
    await expect(page.locator('.variant-name')).toHaveText('Morning · Wing Wo Street')
    await page.clock.fastForward(70 * 60 * 1000)
    await expect(page.locator('.variant-name')).toHaveText('Normal · Macao Ferry')
    await navigateTab(page, 'Settings')
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('tc')
    await page.getByRole('tab', { name: '路線', exact: true }).click()
    await page.getByRole('textbox').fill('720')
    await page.locator('.route-row').click()
    await expect(page.getByRole('button', { name: '路線班次', exact: true })).toBeVisible()
    await expect(page.locator('.variant-name')).toHaveText('正常 · 港澳碼頭')
    await expect(page.locator('.variant-picker')).toContainText('香港時間')
    await expect(page.locator('.variant-picker')).not.toContainText('按起點的預定開出時間')
})

for (const patterns of ['none', 'single', 'duplicate'] as const) {
    test(`preserves the previous route UI for ${patterns} timetable alternatives`, async ({
        page,
    }) => {
        await prepare(page, false, patterns)
        await open720(page)
        await expect(page.locator('.route-heading h1')).toHaveText('To Central')
        await expect(page.locator('.stop-main')).toHaveCount(6)
        await expect(page.locator('.variant-picker')).toHaveCount(0)
        await expect(page.locator('.variant-name')).toHaveCount(0)
        await expect(
            page.getByText('Loading route variants. The operator stop list remains available.', {
                exact: true,
            }),
        ).toHaveCount(0)
        await page.getByRole('button', { name: 'Language', exact: true }).click()
        await expect(page.locator('.route-heading h1')).toHaveText('往 中環')
        await expect(page.getByRole('button', { name: '路線班次', exact: true })).toHaveCount(0)
        await expect(page.locator('.stop-main')).toHaveCount(6)
    })
}

test('shows one ordinary stop with chronological arrivals across Citybus sequences', async ({
    page,
}) => {
    await prepare(page, false, 'repeated')
    await open720(page)
    await page.locator('.stop-main').filter({ hasText: 'Shared stop' }).click()
    await expect(page.locator('.arrival-panel')).toHaveCount(1)
    await expect(page.locator('.stop-expanded')).not.toContainText(/Citybus stop sequence|城巴站序/)
    await expect(page.locator('.arrival-clock')).toHaveText(['07:58', '08:00'])
    await page.getByRole('button', { name: 'Save stop', exact: true }).click()
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await navigateTab(page, 'Saved')
    await expect(page.locator('.arrival-clock')).toHaveText(['07:58', '08:00'])
})

test('reopens an existing bookmark for the alternate Citybus sequence', async ({ page }) => {
    await prepare(page, true, 'repeated')
    await expect(page.locator('.arrival-clock')).toHaveText(['07:58', '08:00'])
    await page.locator('.bookmark-route').click()
    await expect(page.locator('.variant-name')).toHaveText('Morning · Wing Wo Street')
    await expect(page.locator('.arrival-clock')).toHaveText(['07:58', '08:00'])
    await expect(page.getByRole('button', { name: 'Stop saved', exact: true })).toHaveCount(1)
})

test('cached circular 720 uses Citybus Wing Wo Street and handles an empty ETA response', async ({
    page,
}) => {
    await prepare(page, false, 'circular')
    await page.route('**/eta/CTB/001185/720', (req) => req.fulfill({ json: { data: [] } }))
    await navigateTab(page, 'Routes')
    await page.getByRole('textbox', { name: 'Route number' }).fill('720')
    await page.locator('.route-row').first().click()
    const row = page.locator('.stop-row').nth(12)
    await expect(row).toContainText('Wing Wo Street, Connaught Road Central')
    await expect(row.locator('.stop-fare')).toHaveText('$8.7')
    const request = page.waitForRequest('**/eta/CTB/001185/720')
    await row.locator('.stop-main').click()
    await request
    await expect(row).toContainText('No arrival estimate')
    await expect(row.getByRole('button', { name: 'Save stop' })).toBeVisible()
})

test('saved 720 shows the Douglas Street boarding fare before opening route details', async ({
    page,
}) => {
    await prepare(page, true, 'circular')
    await expect(page.locator('.bookmark-route')).toContainText('Douglas Street')
    await expect(page.locator('.bookmark-route small')).toContainText('$8.7')
})
