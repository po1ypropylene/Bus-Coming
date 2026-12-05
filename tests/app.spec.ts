import { navigateTab } from './navigation'
import { readFileSync } from 'node:fs'
import { expect, test } from './test'
import { openStop, route, seed, stop } from './fixtures'

test('custom keypad, exact arrival filtering, grouped bookmarks, persistence and Chinese', async ({
    page,
}) => {
    await seed(page)
    await openStop(page)
    await expect(page.locator('.arrival-time')).toHaveCount(1)
    await page.getByRole('button', { name: 'Save stop', exact: true }).click()
    await page.getByLabel('Group (optional)').fill('To work')
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await navigateTab(page, 'Saved')
    await expect(page.locator('.bookmark-card')).toHaveCount(1)
    await expect(page.locator('.bookmark-label')).toContainText('To work')
    await page.reload()
    await expect(page.locator('.bookmark-card')).toHaveCount(1)
    await page.getByRole('button', { name: 'Language', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant')
    await expect(page.locator('.bookmark-route')).toContainText('尖沙咀碼頭')
    await page.getByRole('button', { name: '此站其他路線' }).click()
    await page.getByRole('button', { name: '目的地', exact: true }).click()
    await expect(page.locator('.other-routes tbody tr')).toHaveCount(1)
    await page.locator('.other-routes tbody button').press('Enter')
    await expect(page.locator('.route-heading .route-badge')).toHaveText('2')
    await expect(page.locator('.stop-row.expanded .arrival-time')).toHaveCount(1)
    await page.goBack()
    await expect(page.locator('.bookmark-card .other-routes tbody button')).toBeFocused()
    await page.reload()
    await expect(page.getByRole('tab', { name: '收藏', exact: true })).toBeVisible()
    await expect(page.locator('.bookmark-card')).toHaveCount(1)
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
})
test('GPS returns ordered nearby stops and routes', async ({ page, context, browserName }) => {
    if (browserName === 'webkit') {
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'geolocation', {
                value: {
                    getCurrentPosition: (success: (position: unknown) => void) =>
                        success({
                            coords: { latitude: 22.2941, longitude: 114.168, accuracy: 12 },
                        }),
                },
            })
        })
    } else {
        await context.grantPermissions(['geolocation'])
        await context.setGeolocation({ latitude: 22.2941, longitude: 114.168 })
    }
    await seed(page)
    await navigateTab(page, 'Nearby')
    await page.getByRole('button', { name: 'Use my location', exact: true }).click()
    await expect(page.locator('.near-stop')).toHaveCount(1)
    await page.locator('.near-stop').click()
    await expect(page.locator('.near-routes .route-row')).toHaveCount(2)
    await page.locator('.near-routes .route-row').first().click()
    await expect(page.locator('.arrival-panel')).toBeVisible()
})
test('invalid backup does not overwrite bookmarks; valid backups merge', async ({ page }) => {
    await seed(page)
    await navigateTab(page, 'Settings')
    await page.locator('input[type=file]').setInputFiles({
        name: 'bad.json',
        mimeType: 'application/json',
        buffer: Buffer.from('{"version":1}'),
    })
    await expect(page.getByRole('status')).toContainText('could not be imported')
    const backup = {
        version: 1,
        language: 'en',
        bookmarks: [
            {
                id: 'KMB:1A:O:1:KMB:ABC:1',
                routeId: route.id,
                stopId: stop.id,
                seq: 1,
                group: 'Home',
                route,
                stop,
            },
        ],
    }
    await page.locator('input[type=file]').setInputFiles({
        name: 'backup.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(backup)),
    })
    await expect(page.getByRole('status')).toContainText('Backup imported')
    await navigateTab(page, 'Saved')
    await expect(page.locator('.bookmark-card')).toHaveCount(1)
})
test('offline ETA errors are explicit and saved route search remains usable', async ({
    page,
    context,
}) => {
    await seed(page)
    await page.unroute('**/eta/**')
    await page.route('**/eta/**', (req) => req.abort('internetdisconnected'))
    await openStop(page)
    await expect(page.locator('.arrival-panel')).toContainText('Could not update arrivals', {
        timeout: 15000,
    })
    await context.setOffline(true)
    await expect(page.locator('.banner')).toContainText('You’re offline')
    await navigateTab(page, 'Routes')
    await expect(page.locator('.route-row')).toHaveCount(1)
})
test('empty, keypad, settings and dark mobile layouts have no horizontal overflow', async ({
    page,
}) => {
    await seed(page)
    await expect(page.getByRole('heading', { name: 'Good journeys start here.' })).toBeVisible()
    await page.screenshot({
        path: `test-results/home-${test.info().project.name}.png`,
        fullPage: true,
    })
    for (const name of ['Routes', 'Nearby', 'Settings']) {
        await navigateTab(page, name)
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBe(true)
    }
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.screenshot({
        path: `test-results/settings-dark-${test.info().project.name}.png`,
        fullPage: true,
    })
})
test('first launch normalizes all operators and handles missing upstream stop metadata', async ({
    page,
}) => {
    await page.route('https://data.etabus.gov.hk/**', (req) => {
        const path = new URL(req.request().url()).pathname
        const data = path.endsWith('/route/')
            ? [
                  {
                      route: '1',
                      bound: 'O',
                      service_type: '1',
                      orig_en: 'Origin',
                      orig_tc: '起點',
                      dest_en: 'End',
                      dest_tc: '終點',
                  },
              ]
            : path.endsWith('/route-stop')
              ? [
                    { route: '1', bound: 'O', service_type: '1', seq: '1', stop: 'MISSING' },
                    { route: '1', bound: 'O', service_type: '1', seq: '2', stop: 'ABC' },
                ]
              : path.endsWith('/stop')
                ? [
                      {
                          stop: 'ABC',
                          name_en: 'Known stop',
                          name_tc: '已知車站',
                          lat: '22.3',
                          long: '114.2',
                      },
                  ]
                : {}
        return req.fulfill({ json: { data }, headers: { 'access-control-allow-origin': '*' } })
    })
    await page.route('https://rt.data.gov.hk/**', (req) => {
        const url = new URL(req.request().url())
        const data = url.pathname.endsWith('/route/CTB')
            ? {
                  data: [
                      {
                          route: '10',
                          orig_en: 'Origin',
                          orig_tc: '起點',
                          dest_en: 'End',
                          dest_tc: '終點',
                      },
                  ],
              }
            : url.pathname.includes('/route-stop/')
              ? { data: [{ stop: '000001', seq: 1 }] }
              : url.pathname.includes('/citybus/stop/')
                ? {
                      data: {
                          stop: '000001',
                          name_en: 'Citybus stop',
                          name_tc: '城巴車站',
                          lat: 22.3,
                          long: 114.2,
                      },
                  }
                : url.pathname.endsWith('/route.php')
                  ? {
                        routes: [
                            {
                                routeId: '1',
                                routeNo: '1X',
                                routeName_e: 'Origin > End',
                                routeName_c: '起點 > 終點',
                            },
                        ],
                    }
                  : {
                        stops: [
                            {
                                stopId: '1',
                                stopName_e: 'NLB stop',
                                stopName_c: '嶼巴車站',
                                latitude: '22.2',
                                longitude: '113.9',
                            },
                        ],
                    }
        return req.fulfill({ json: data, headers: { 'access-control-allow-origin': '*' } })
    })
    await page.goto('/')
    await navigateTab(page, 'Settings')
    await expect(page.getByText('Ready offline', { exact: true })).toHaveCount(3, {
        timeout: 15000,
    })
    await navigateTab(page, 'Routes')
    await expect(page.locator('.route-row')).toHaveCount(4)
    await page.locator('.route-row').first().click()
    await expect(page.locator('.stop-list')).toContainText('Stop details unavailable')
    await expect(page.locator('.stop-main')).toHaveCount(2)
})
test('failed forced refresh keeps old snapshots and user bookmarks intact', async ({ page }) => {
    await seed(page)
    await page.route('https://data.etabus.gov.hk/**', (req) =>
        req.fulfill({ status: 503, body: 'Unavailable' }),
    )
    await page.route('https://rt.data.gov.hk/**', (req) =>
        req.fulfill({ status: 503, body: 'Unavailable' }),
    )
    await navigateTab(page, 'Settings')
    await page.getByRole('button', { name: 'Refresh route data', exact: true }).click()
    await expect(
        page
            .locator('.provider-setting')
            .filter({ has: page.locator('.status-pill') })
            .getByText('Download interrupted. Tap refresh to resume.', { exact: true }),
    ).toHaveCount(3, { timeout: 25000 })
    await expect(page.getByText('Ready offline', { exact: true })).toHaveCount(3)
    await navigateTab(page, 'Routes')
    await expect(page.locator('.route-row')).toHaveCount(2)
})

test('Citybus is searchable and usable before its full offline download finishes', async ({
    page,
}) => {
    // The second route fails, deliberately preventing a complete Citybus snapshot.
    // Hold that failure until the early searchable state is observed, regardless of browser speed.
    let releaseDownload!: () => void
    const pendingDownload = new Promise<void>((resolve) => {
        releaseDownload = resolve
    })
    await page.route('https://data.etabus.gov.hk/**', (req) =>
        req.fulfill({ status: 503, body: 'Unavailable' }),
    )
    await page.route('https://rt.data.gov.hk/**', async (req) => {
        const url = new URL(req.request().url())
        if (url.pathname.includes('/99/')) await pendingDownload
        if (url.pathname.includes('/nlb/') || url.pathname.includes('/99/'))
            return req.fulfill({ status: 503, body: 'Unavailable' })
        const data = url.pathname.endsWith('/route/CTB')
            ? {
                  data: [
                      {
                          route: '2X',
                          orig_en: 'Central',
                          orig_tc: '中環',
                          dest_en: 'Star Ferry',
                          dest_tc: '尖沙咀碼頭',
                      },
                      {
                          route: '99',
                          orig_en: 'Other origin',
                          orig_tc: '其他起點',
                          dest_en: 'Other destination',
                          dest_tc: '其他終點',
                      },
                  ],
              }
            : url.pathname.includes('/route-stop/')
              ? { data: [{ stop: '000001', seq: 1 }] }
              : url.pathname.includes('/eta/')
                ? { data: [{ dir: 'O', seq: 1, eta: new Date(Date.now() + 300000).toISOString() }] }
                : {
                      data: {
                          stop: '000001',
                          name_en: 'Citybus stop',
                          name_tc: '城巴車站',
                          lat: 22.3,
                          long: 114.2,
                      },
                  }
        return req.fulfill({ json: data, headers: { 'access-control-allow-origin': '*' } })
    })
    await page.goto('/')
    await navigateTab(page, 'Routes')
    await page.getByRole('tab', { name: 'Citybus', exact: true }).click()
    await page.getByRole('textbox', { name: 'Route number' }).fill('2X')
    await expect(page.locator('.route-row')).toHaveCount(2)
    await expect(page.locator('.catalog-status')).toContainText('Citybus routes are searchable')
    releaseDownload()
    await page
        .getByRole('button', { name: '2X Citybus To Star Ferry From Central', exact: true })
        .click()
    await expect(page.locator('.stop-main')).toHaveCount(1)
    await page.locator('.stop-main').click()
    await expect(page.locator('.arrival-time')).toHaveCount(1)
    await page.getByRole('button', { name: 'Save stop', exact: true }).click()
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await navigateTab(page, 'Saved')
    await expect(page.locator('.bookmark-card')).toHaveCount(1)
    // A refresh/reload must keep the published index and cached selected route.
    await page.reload()
    await expect(page.locator('.bookmark-card')).toHaveCount(1)
    await navigateTab(page, 'Routes')
    await page.getByRole('tab', { name: 'Citybus', exact: true }).click()
    await page.getByRole('textbox', { name: 'Route number' }).fill('2X')
    await expect(page.locator('.route-row')).toHaveCount(2)
    await page
        .getByRole('button', { name: '2X Citybus To Star Ferry From Central', exact: true })
        .click()
    await expect(page.locator('.stop-main')).toHaveCount(1)
})

test('database upgrade preserves version-one snapshots and bookmarks', async ({ page }) => {
    await page.addInitScript(
        ({ route, stop }) => {
            localStorage.setItem(
                'bus-coming-user-v1',
                JSON.stringify({
                    version: 1,
                    language: 'en',
                    bookmarks: [
                        {
                            id: 'existing',
                            routeId: route.id,
                            stopId: stop.id,
                            seq: 1,
                            group: 'Home',
                            route,
                            stop,
                        },
                    ],
                }),
            )
        },
        { route, stop },
    )
    await seed(page, 1)
    await expect(page.locator('.bookmark-card')).toHaveCount(1)
    await navigateTab(page, 'Routes')
    await expect(page.locator('.route-row')).toHaveCount(2)
    const schema = await page.evaluate(
        () =>
            new Promise<{ version: number; stores: string[] }>((resolve, reject) => {
                const req = indexedDB.open('bus-coming-v1')
                req.onerror = () => reject(req.error)
                req.onsuccess = () => {
                    resolve({
                        version: req.result.version,
                        stores: [...req.result.objectStoreNames],
                    })
                    req.result.close()
                }
            }),
    )
    expect(schema.version).toBe(2)
    expect(schema.stores).toEqual(
        expect.arrayContaining([
            'snapshots',
            'responses',
            'generations',
            'routeCatalogs',
            'routeDetails',
        ]),
    )
})

test('automatic and manual appearance persist and survive backup import', async ({ page }) => {
    await seed(page)
    await navigateTab(page, 'Settings')
    await expect(page.getByRole('radio', { name: 'Automatic' })).toBeChecked()
    for (const scheme of ['dark', 'light'] as const) {
        await page.emulateMedia({ colorScheme: scheme })
        await expect(page.locator('html')).toHaveAttribute('data-theme', scheme)
    }
    await page.getByRole('radio', { name: 'Dark', exact: true }).check()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.reload()
    await navigateTab(page, 'Settings')
    await expect(page.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked()
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export bookmarks', exact: true }).click()
    const download = await downloadPromise
    const stream = await download.createReadStream()
    const chunks: Buffer[] = []
    for await (const chunk of stream!) chunks.push(Buffer.from(chunk))
    const backup = JSON.parse(Buffer.concat(chunks).toString())
    expect(backup.appearance).toBe('dark')
    await page.getByRole('radio', { name: 'Light', exact: true }).check()
    await page.locator('input[type=file]').setInputFiles({
        name: 'theme.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(backup)),
    })
    await expect(page.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked()
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('tc')
    await expect(page.getByRole('group', { name: '外觀' })).toBeVisible()
    await expect(page.getByRole('radio', { name: '深色', exact: true })).toBeChecked()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
        path: `test-results/theme-${test.info().project.name}.png`,
        fullPage: true,
    })
})

test('N8P inbound offset sequences display ETAs in route details and saved stops', async ({
    page,
}) => {
    const inbound = {
        ...route,
        id: 'CTB:N8P:I:1',
        provider: 'CTB',
        number: 'N8P',
        bound: 'I',
        origin: { en: 'Wan Chai (Harbour Road)', tc: '灣仔 (港灣道)' },
        destination: { en: 'Siu Sai Wan (Island Resort)', tc: '小西灣 (藍灣半島)' },
        stops: [{ id: 'CTB:002424', seq: 1 }],
    }
    const cityStop = {
        ...stop,
        id: 'CTB:002424',
        code: '002424',
        provider: 'CTB',
        name: inbound.origin,
    }
    await seed(page, 2, { route: inbound, stop: cityStop })
    await page.route('**/eta/CTB/002424/N8P', (req) =>
        req.fulfill({
            json: {
                data: [
                    {
                        co: 'CTB',
                        route: 'N8P',
                        stop: '002424',
                        dir: 'I',
                        seq: 12,
                        eta: new Date(Date.now() + 300000).toISOString(),
                        rmk_en: 'Inbound service',
                    },
                    {
                        co: 'CTB',
                        route: 'N8P',
                        stop: '002424',
                        dir: 'O',
                        seq: 1,
                        eta: new Date(Date.now() + 600000).toISOString(),
                        rmk_en: 'Wrong direction',
                    },
                ],
            },
        }),
    )
    await page.reload()
    await navigateTab(page, 'Routes')
    await page.getByRole('textbox', { name: 'Route number' }).fill('N8P')
    await page.locator('.route-row').click()
    await page.locator('.stop-main').click()
    await expect(page.locator('.arrival-time')).toHaveCount(1)
    await expect(page.locator('.arrival-panel')).toContainText('Inbound service')
    await expect(page.locator('.arrival-panel')).not.toContainText('Wrong direction')
    await page.getByRole('button', { name: 'Save stop', exact: true }).click()
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await navigateTab(page, 'Saved')
    await expect(page.locator('.arrival-time')).toHaveCount(1)
    await page.reload()
    await expect(page.locator('.arrival-time')).toHaveCount(1)
})

test('mobile route matches remain visible above the keypad while typing', async ({ page }) => {
    await seed(page)
    for (const viewport of [
        { width: 440, height: 956 },
        { width: 320, height: 568 },
    ]) {
        await page.setViewportSize(viewport)
        await navigateTab(page, 'Routes')
        await expect(page.locator('.app-header')).toBeVisible()
        await page.getByRole('button', { name: 'Clear', exact: true }).last().click()
        await page.getByRole('button', { name: '1', exact: true }).click()
        await page.getByRole('button', { name: 'A', exact: true }).click()
        await expect(page.locator('.route-row')).toHaveCount(1)
        const result = await page.locator('.route-row').boundingBox()
        const keypad = await page.locator('.keypad').boundingBox()
        expect(result!.y).toBeGreaterThan(0)
        // Fractional grid rows can round differently at the shared edge in WebKit.
        expect(result!.y + result!.height).toBeLessThanOrEqual(keypad!.y + 1)
        expect(keypad!.y + keypad!.height).toBeLessThan(viewport.height)
        expect(await page.evaluate(() => window.scrollY)).toBe(0)
        const before = await page.locator('.search-results').boundingBox()
        await page.getByRole('button', { name: 'Hide keypad', exact: true }).click()
        const after = await page.locator('.search-results').boundingBox()
        expect(after!.height).toBeGreaterThan(before!.height)
        await page.getByRole('button', { name: 'Show keypad', exact: true }).click()
    }
    await page.setViewportSize({ width: 440, height: 956 })
    await page.screenshot({ path: `test-results/route-keypad-${test.info().project.name}.png` })
    await page.locator('.route-row').click()
    await expect(page.locator('.stop-main')).toBeVisible()
    await expect(page.locator('.route-search-shell')).toHaveCount(0)
})

test('bookmarks reorder within groups, persist on reload and support keyboard and Chinese', async ({
    page,
}) => {
    await seed(page)
    await page.evaluate(
        ({ route, stop }) => {
            localStorage.setItem(
                'bus-coming-user-v1',
                JSON.stringify({
                    version: 1,
                    language: 'en',
                    theme: 'blue',
                    bookmarks: ['a', 'b', 'c'].map((id, index) => ({
                        id,
                        routeId: route.id,
                        stopId: stop.id,
                        seq: 1,
                        route,
                        stop: { ...stop, name: { en: `Saved ${id}`, tc: `收藏${id}` } },
                        group: index === 1 ? 'Home' : 'Work',
                    })),
                }),
            )
        },
        { route, stop },
    )
    await page.reload()
    await page.getByRole('button', { name: 'Work', exact: true }).click()
    await page.getByRole('button', { name: 'Reorder', exact: true }).click()
    const labels = () => page.locator('.bookmark-order-copy strong').allTextContents()
    await expect(page.locator('.bookmark-order-list li')).toHaveCount(2)
    await expect(page.getByRole('button', { name: /^Move up:.*Saved a/ })).toBeDisabled()
    await page.getByRole('button', { name: /^Move up:.*Saved c/ }).click()
    expect(await labels()).toEqual(['1A · Saved c', '1A · Saved a'])
    const readOrder = () =>
        page.evaluate(() =>
            JSON.parse(localStorage.getItem('bus-coming-user-v1')!).bookmarks.map(
                (b: { id: string }) => b.id,
            ),
        )
    expect(await readOrder()).toEqual(['c', 'b', 'a'])
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await page.reload()
    await page.getByRole('button', { name: 'Reorder', exact: true }).click()
    expect(await labels()).toEqual(['1A · Saved c', '1A · Saved b', '1A · Saved a'])
    const up = page.getByRole('button', { name: /^Move up:.*Saved b/ })
    await up.focus()
    await page.keyboard.press('Enter')
    expect(await readOrder()).toEqual(['b', 'c', 'a'])
    await page.getByRole('button', { name: 'Language', exact: true }).click()
    await expect(page.getByRole('button', { name: /^向下移動/ }).first()).toBeVisible()
    await expect(page.getByText('使用箭頭調整收藏車站的次序，變更會自動儲存。')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('Citybus rush-hour ETA order is chronological in route details and saved bookmarks', async ({
    page,
}) => {
    // Reproduce the reported response ordering without relying on a live rush-hour window.
    const fixtureStop = {
        ...stop,
        id: 'CTB:720TEST',
        code: '720TEST',
        provider: 'CTB',
        name: { en: 'Tung Hiu House Tung Yuk Court', tc: '東旭苑東曉閣' },
    }
    const fixtureRoute = {
        ...route,
        id: 'CTB:720:I:1',
        number: '720',
        provider: 'CTB',
        bound: 'I',
        destination: { en: 'Central', tc: '中環' },
        stops: [{ id: fixtureStop.id, seq: 2 }],
    }
    await seed(page, 2, { route: fixtureRoute, stop: fixtureStop })
    await page.route('**/eta/**', (request) =>
        request.fulfill({
            json: {
                data: [13, 2, 7].map((minutes) => ({
                    dir: 'I',
                    seq: 2,
                    eta: new Date(Date.now() + minutes * 60000).toISOString(),
                    rmk_en: `Variant ${minutes}`,
                })),
            },
        }),
    )
    await navigateTab(page, 'Routes')
    await page.locator('.route-row').click()
    await page.locator('.stop-main').click()
    await expect(page.locator('.arrival-time strong')).toHaveText(['2', '7', '13'])
    await page.getByRole('button', { name: 'Save stop', exact: true }).click()
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await navigateTab(page, 'Saved')
    await expect(page.locator('.arrival-time strong')).toHaveText(['2', '7', '13'])
})

test('Citybus imminent buses and mixed destinations survive in details and saved stops', async ({
    page,
}, testInfo) => {
    test.setTimeout(120000)
    const fixtureNow = Date.now()
    await page.clock.install({ time: new Date(fixtureNow) })
    const fixtureStop = { ...stop, id: 'CTB:003156', code: '003156', provider: 'CTB' }
    const fixtureRoute = {
        ...route,
        id: 'CTB:720:O:1',
        number: '720',
        provider: 'CTB',
        destination: {
            en: 'Central (Macao Ferry / Wing Wo Street)',
            tc: '中環（港澳碼頭／永和街）',
        },
        stops: [{ id: fixtureStop.id, seq: 2 }],
    }
    await seed(page, 2, { route: fixtureRoute, stop: fixtureStop })
    // Constructed regression data based on the report, not a captured morning API response.
    const minutes = [-1.5, 6, 14, 21]
    await page.route('**/eta/**', (request) =>
        request.fulfill({
            json: {
                data: minutes.map((minute, i) => ({
                    co: 'CTB',
                    route: '720',
                    dir: 'O',
                    stop: '003156',
                    seq: 2,
                    eta: new Date(fixtureNow + minute * 60000).toISOString(),
                    dest_en: i < 2 ? 'Central (Wing Wo Street)' : 'Central (Macao Ferry)',
                    dest_tc: i < 2 ? '中環（永和街）' : '中環（港澳碼頭）',
                    rmk_en: i < 2 ? 'Omit Taikoo Shing and Admiralty' : '',
                    rmk_tc: i < 2 ? '不經太古城和金鐘' : '',
                })),
            },
        }),
    )
    await navigateTab(page, 'Routes')
    await page.locator('.route-row').click()
    await page.locator('.stop-main').click()
    await expect(page.locator('.arrival-time strong')).toHaveText(['Due', '6', '14'])
    await expect(page.locator('.arrival-destination')).toHaveText([
        'To Central (Wing Wo Street)',
        'To Central (Wing Wo Street)',
        'To Central (Macao Ferry)',
    ])
    await expect(page.locator('.arrival-time').first()).toContainText(
        'Omit Taikoo Shing and Admiralty',
    )
    const detailsToggle = page.getByRole('button', { name: 'Hide departure destinations' })
    await detailsToggle.click()
    await expect(page.locator('.arrival-destination')).toHaveCount(0)
    await expect(page.locator('.arrival-remark').first()).toHaveText(
        'Omit Taikoo Shing and Admiralty',
    )
    await page.getByRole('button', { name: 'Show departure destinations' }).click()
    await expect(page.locator('.arrival-destination')).toHaveCount(3)
    await expect(
        page.locator('.arrival-time').first().locator('.arrival-countdown > span'),
    ).toHaveCount(0)
    await page.getByRole('button', { name: 'Save stop', exact: true }).click()
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await navigateTab(page, 'Saved')
    await expect(page.locator('.arrival-time strong')).toHaveText(['Due', '6', '14'])
    await page.getByRole('button', { name: 'Language', exact: true }).click()
    await expect(page.locator('.arrival-time strong')).toHaveText(['就到', '6', '14'])
    await expect(page.locator('.arrival-destination')).toHaveText([
        '往 中環（永和街）',
        '往 中環（永和街）',
        '往 中環（港澳碼頭）',
    ])
    await expect(page.locator('.arrival-time').first()).toContainText('不經太古城和金鐘')
    await page.screenshot({
        path: testInfo.outputPath('citybus-mixed-destinations.png'),
        fullPage: true,
    })
    await page.setViewportSize({ width: 320, height: 568 })
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    // Different destinations and remarks must retain horizontal predictions in both languages.
    for (const width of [320, 390, 440, 1280]) {
        await page.clock.setSystemTime(new Date(fixtureNow))
        await page.setViewportSize({ width, height: 900 })
        for (const language of ['tc', 'en']) {
            if (language === 'en') {
                await page.getByRole('button', { name: '語言', exact: true }).click()
            }
            await expect(page.locator('.arrival-time')).toHaveCount(3)
            const geometry = await page.locator('.arrival-time').evaluateAll((elements) =>
                elements.map((element) => {
                    const box = element.getBoundingClientRect()
                    const countdown = element.querySelector('.arrival-countdown')!
                    return {
                        top: box.top,
                        left: box.left,
                        right: box.right,
                        countdownWidth: countdown.scrollWidth,
                        width: box.width,
                    }
                }),
            )
            expect(new Set(geometry.map((box) => box.top)).size).toBe(1)
            expect(geometry[0].right).toBeLessThanOrEqual(geometry[1].left)
            expect(geometry[1].right).toBeLessThanOrEqual(geometry[2].left)
            for (const box of geometry)
                expect(box.countdownWidth).toBeLessThanOrEqual(box.width + 1)
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
        }
        await page.getByRole('button', { name: 'Language', exact: true }).click()
        await expect(page.locator('.arrival-time strong')).toHaveText(['就到', '6', '14'])
    }
    await page.setViewportSize({ width: 440, height: 956 })
    // Move beyond responses cached before the geometry clock resets.
    await page.clock.setSystemTime(new Date(fixtureNow + 10 * 60000))
    // A failed refresh must keep the operator prediction explicitly labelled as stale.
    await page.route('**/eta/**', (request) => request.abort('internetdisconnected'))
    await page.clock.fastForward(16000)
    await page.getByRole('button', { name: '重新整理', exact: true }).click()
    await expect(page.locator('.arrival-panel')).toContainText('上次預計時間')
    await expect(page.locator('.arrival-panel')).toContainText('無法更新到站時間')
    await expect(page.locator('.arrival-time strong').first()).toHaveText('就到')
    await expect(page.getByRole('button', { name: '重新整理', exact: true })).toBeEnabled()
    // Override the failed response without exposing a gap to the live endpoint.
    // Reinstall a successful response with all destinations equal; no extra labels.
    await page.route('**/eta/**', (request) =>
        request.fulfill({
            json: {
                data: [-1, 0, 0.5, 6].map((minute, i) => ({
                    dir: 'O',
                    seq: 2,
                    eta: new Date(fixtureNow + minute * 60000).toISOString(),
                    dest_en: i < 3 ? 'Central (Macao Ferry)' : 'Central (Wing Wo Street)',
                    dest_tc: i < 3 ? '中環（港澳碼頭）' : '中環（永和街）',
                })),
            },
        }),
    )
    await page.getByRole('button', { name: '重新整理', exact: true }).click()
    await expect(page.locator('.arrival-time strong')).toHaveText(['就到', '就到', '就到'])
    await expect(page.locator('.arrival-destination')).toHaveCount(0)
    const toggle = page.locator('.arrival-destination-toggle')
    await expect(toggle).toHaveAccessibleName('顯示班次目的地')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    // Tap the countdown through the full-card hit target, then hide with another tap.
    const countdownBox = await page.locator('.arrival-countdown').first().boundingBox()
    const toggleBox = await toggle.boundingBox()
    await toggle.click({
        position: {
            x: countdownBox!.x - toggleBox!.x + countdownBox!.width / 2,
            y: countdownBox!.y - toggleBox!.y + countdownBox!.height / 2,
        },
    })
    await expect(page.locator('.arrival-destination')).toHaveText([
        '往 中環（港澳碼頭）',
        '往 中環（港澳碼頭）',
        '往 中環（港澳碼頭）',
    ])
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(toggle).toHaveAccessibleName('隱藏班次目的地')
    await page.screenshot({
        path: testInfo.outputPath('eta-destinations-expanded.png'),
        fullPage: true,
    })
    await toggle.click()
    await expect(page.locator('.arrival-destination')).toHaveCount(0)
    await toggle.focus()
    await toggle.press('Enter')
    await expect(page.locator('.arrival-destination')).toHaveCount(3)
    await toggle.press('Space')
    await expect(page.locator('.arrival-destination')).toHaveCount(0)
    await toggle.press('Enter')
    // A refresh does not change the explicit visibility choice.
    await page.clock.fastForward(16000)
    await page.getByRole('button', { name: '重新整理', exact: true }).click()
    await expect(page.getByRole('button', { name: '重新整理', exact: true })).toBeEnabled()
    await expect(page.locator('.arrival-destination')).toHaveCount(3)
    await page.getByRole('button', { name: '語言', exact: true }).click()
    // Language changes remount the panel and restore its automatic default.
    await page.getByRole('button', { name: 'Show departure destinations' }).click()
    await expect(page.locator('.arrival-destination')).toHaveText([
        'To Central (Macao Ferry)',
        'To Central (Macao Ferry)',
        'To Central (Macao Ferry)',
    ])
    await expect(toggle).toHaveAccessibleName('Hide departure destinations')
    // No catalogue fallback or toggle when the response has no departure destinations.
    await page.route('**/eta/**', (request) =>
        request.fulfill({
            json: { data: [{ dir: 'O', seq: 2, eta: new Date(fixtureNow).toISOString() }] },
        }),
    )
    await page.clock.fastForward(16000)
    await page.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(page.locator('.arrival-time')).toHaveCount(1)
    await expect(page.locator('.arrival-destination')).toHaveCount(0)
    await expect(toggle).toHaveCount(0)
    await expect(page.locator('.arrival-rows')).toHaveCount(0)
    await expect(page.locator('.arrival-countdown > span')).toHaveCount(0)
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
})

test('Settings footer uses the package version in both languages', async ({ page }) => {
    const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
    await seed(page)
    await navigateTab(page, 'Settings')
    await expect(page.locator('.about')).toContainText(`Bus Coming · v${version}`)
    await page.getByRole('button', { name: 'Language', exact: true }).click()
    await expect(page.locator('.about')).toContainText(`Bus Coming · v${version}`)
})

test('opening and returning from a saved visit preserves the viewport position', async ({
    page,
}) => {
    const visits = Array.from({ length: 30 }, (_, i) => ({ id: stop.id, seq: i + 1 }))
    const itinerary = { ...route, stops: visits }
    await page.addInitScript(
        ({ route, stop }) => {
            localStorage.setItem(
                'bus-coming-user-v1',
                JSON.stringify({
                    version: 1,
                    language: 'en',
                    bookmarks: [2, 18, 25].map((seq) => ({
                        id: `${route.id}:${stop.id}:${seq}`,
                        routeId: route.id,
                        stopId: stop.id,
                        seq,
                        route,
                        stop,
                        group: '',
                    })),
                }),
            )
        },
        { route: itinerary, stop },
    )
    await seed(page, 2, { route: itinerary, stop })
    const bookmark = page.locator('.bookmark-card').nth(1)
    await expect(bookmark.locator('.arrival-skeleton')).toHaveCount(0)
    await bookmark
        .locator('.bookmark-route')
        .evaluate((el) => el.scrollIntoView({ block: 'center' }))
    const savedY = await page.evaluate(() => window.scrollY)
    expect(savedY).toBeGreaterThan(0)
    const before = await bookmark.locator('.arrival-panel').boundingBox()
    await bookmark.locator('.bookmark-route').click()
    const visit = page.locator('.stop-row').nth(17)
    await expect(visit.locator('.stop-main')).toHaveAttribute('aria-expanded', 'true')
    await expect
        .poll(async () =>
            Math.abs((await visit.locator('.arrival-panel').boundingBox())!.y - before!.y),
        )
        .toBeLessThanOrEqual(1)

    const savedTab = page.getByRole('tab', { name: 'Saved', exact: true })
    // A glass-control tap can finish at pointerup without delivering a click to React.
    await page.evaluate(() => {
        window.addEventListener('click', (event) => event.stopImmediatePropagation(), {
            capture: true,
            once: true,
        })
    })
    if (test.info().project.use.hasTouch) await savedTab.tap()
    else await savedTab.click()
    await expect(bookmark).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(savedY)

    await bookmark.locator('.bookmark-route').click()
    await expect(visit).toBeVisible()
    const edge = page.locator('.app-shell.route-detail')
    if (test.info().project.use.hasTouch)
        expect(await edge.evaluate((el) => el.contains(document.elementFromPoint(4, 320)))).toBe(
            true,
        )
    const touch = { pointerId: 1, pointerType: 'touch', isPrimary: true }
    await edge.dispatchEvent('pointerdown', { ...touch, clientX: 4, clientY: 320 })
    await edge.dispatchEvent('pointerup', { ...touch, clientX: 110, clientY: 328 })
    await expect(bookmark).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(savedY)

    await page.goForward()
    await expect(visit.locator('.stop-main')).toHaveAttribute('aria-expanded', 'true')
    await page.goBack()
    await expect(bookmark).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(savedY)
})

test('other routes show only the next timed departure and sort by its destination', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 700 })
    await seed(page, 2, { route, stop }, ['1A', '2', '3', '10'])
    await page.route('**/eta/ABC/*/1', (request) => {
        const number = request.request().url().split('/').at(-2)
        const data = (number === '3' ? [null] : [12, 5]).map((minutes) => ({
            dir: 'O',
            seq: 1,
            service_type: 1,
            dest_en: number === '10' ? 'Airport' : 'Star Ferry',
            eta: minutes ? new Date(Date.now() + minutes * 60000).toISOString() : null,
        }))
        return request.fulfill({ json: { data } })
    })
    await openStop(page)
    const toggle = page.getByRole('button', { name: 'Other routes at this stop' })
    await toggle.click()
    const list = page.getByRole('table', { name: 'Other routes at this stop' })
    const badges = list.locator('.route-badge')
    await expect(badges).toHaveText(['2', '10'])
    await expect(list.locator('tbody td:last-child')).toHaveText(['5 min', '5 min'])
    await list.getByRole('button', { name: 'Destination' }).click()
    await expect(list.getByRole('columnheader', { name: 'Destination' })).toHaveAttribute(
        'aria-sort',
        'ascending',
    )
    await expect(badges).toHaveText(['10', '2'])
    await expect(list.locator('tbody tr').first()).toContainText('Airport')
    expect(await list.evaluate((table) => table.getBoundingClientRect().right <= innerWidth)).toBe(
        true,
    )
    for (const button of await list.getByRole('button').all()) {
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    await list.getByRole('button', { name: 'Route' }).click()
    await expect(badges).toHaveText(['2', '10'])
    await toggle.click()
    await expect(list).toHaveCount(0)
})

test('an empty next departure table stays available for refresh', async ({ page }) => {
    await seed(page)
    await page.clock.install()
    await page.route('**/eta/ABC/2/1', (request) => request.fulfill({ json: { data: [] } }), {
        times: 1,
    })
    await openStop(page)
    await page.getByRole('button', { name: 'Other routes at this stop' }).click()
    await expect(page.getByText('No arrival estimate', { exact: true })).toBeVisible()
    await expect(page.locator('.other-routes tbody tr')).toHaveCount(0)
    await page.clock.fastForward(31000)
    await expect(page.locator('.other-routes tbody tr')).toHaveCount(1)
})

test('other route rows open the exact visit and restore nested tables on back and edge swipe', async ({
    page,
}) => {
    const stops = Array.from({ length: 26 }, (_, index) => ({ id: stop.id, seq: index + 1 }))
    await seed(page, 2, { route: { ...route, stops }, stop })
    await page.route('**/eta/ABC/*/1', (request) => {
        const number = request.request().url().split('/').at(-2)
        const seq = number === '2' ? 18 : 1
        return request.fulfill({
            json: {
                data: [3, 8, 15].map((minutes) => ({
                    dir: 'O',
                    seq,
                    service_type: 1,
                    eta: new Date(Date.now() + minutes * 60000).toISOString(),
                })),
            },
        })
    })
    await navigateTab(page, 'Routes')
    await page.getByRole('textbox', { name: 'Route number' }).fill('1A')
    await page.locator('.route-row').click()
    await page.locator('.stop-main').first().click()
    const toggle = page.getByRole('button', { name: 'Other routes at this stop' })
    await toggle.click()
    const table = page.getByRole('table')
    await table.getByRole('button', { name: 'Destination' }).click()
    const row = table.locator('tbody tr')
    await expect(row).toHaveCount(1)
    await row.scrollIntoViewIfNeeded()
    const top = (await row.boundingBox())!.y
    await row.locator('td').first().click()
    await expect(page.locator('.route-heading .route-badge')).toHaveText('2')
    const visit = page.locator('.stop-row').nth(17)
    await expect(visit.locator('.arrival-panel')).toBeInViewport({ ratio: 0.95 })
    await expect(visit.locator('.arrival-time')).toHaveCount(3)
    await toggle.click()
    await row.locator('td').last().click()
    await expect(page.locator('.route-heading .route-badge')).toHaveText('1A')
    await page.getByRole('button', { name: 'Back to 2', exact: true }).click()
    await expect(visit.locator('tbody button')).toBeFocused()
    const edge = page.locator('.app-shell.route-detail')
    const touch = { pointerId: 1, pointerType: 'touch', isPrimary: true, clientY: 320 }
    await edge.dispatchEvent('pointerdown', { ...touch, clientX: 3 })
    await edge.dispatchEvent('pointerup', { ...touch, clientX: 110 })
    await expect(table.getByRole('button', { name: 'Destination' })).toHaveAttribute(
        'aria-pressed',
        'true',
    )
    await expect(row.getByRole('button')).toBeFocused()
    await expect
        .poll(async () => Math.abs((await row.boundingBox())!.y - top))
        .toBeLessThanOrEqual(2)
    await page.goForward()
    await expect(visit.locator('.arrival-panel')).toBeVisible()
    await navigateTab(page, 'Routes')
    await expect(page.locator('.route-row')).toHaveCount(1)
})

test('matching KMB service predictions share a row that opens the regular route', async ({
    page,
}) => {
    await seed(page, 2, { route, stop }, [
        '1A',
        { number: '171', service: '7' },
        { number: '171', service: '2' },
        '171',
    ])
    const now = Date.now()
    await page.route('**/eta/ABC/171/*', (request) => {
        const service = Number(request.request().url().split('/').at(-1))
        const minutes = service === 1 ? [4, 11, 18] : [4]
        return request.fulfill({
            json: {
                data: minutes.map((value) => ({
                    dir: 'O',
                    seq: 1,
                    service_type: service,
                    dest_en: 'South Horizons',
                    eta: new Date(now + value * 60000).toISOString(),
                })),
            },
        })
    })
    await openStop(page)
    await page.getByRole('button', { name: 'Other routes at this stop' }).click()
    const table = page.getByRole('table')
    await expect(table.locator('tbody tr')).toHaveCount(1)
    await expect(page.getByText('Checking arrivals…', { exact: true })).toHaveCount(0)
    await expect(table.locator('.route-badge')).toHaveText(['171'])
    await table.getByText('South Horizons').click()
    await expect(page.locator('.arrival-time')).toHaveCount(3)
})
