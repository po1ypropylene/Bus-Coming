import { navigateTab } from './navigation'
import { createHash } from 'node:crypto'
import { expect, test } from './test'

test('first launch downloads shared Citybus data and preserves it across offline reload', async ({
    page,
    context,
}) => {
    const updatedAt = Date.now()
    const stop = {
        id: 'CTB:001234',
        code: '001234',
        provider: 'CTB',
        name: { en: 'Shared stop', tc: '共享車站' },
        lat: 22.3,
        lng: 114.2,
    }
    const route = {
        id: 'CTB:2X:I:1',
        number: '2X',
        provider: 'CTB',
        bound: 'I',
        service: '1',
        origin: { en: 'Start', tc: '起點' },
        destination: { en: 'End', tc: '終點' },
        stops: [{ id: stop.id, seq: 1 }],
    }
    const expired = {
        ...route,
        id: 'CTB:50K:I:1',
        number: '50K',
        origin: { en: 'Castle Peak Hospital', tc: '青山醫院' },
        destination: { en: 'Tuen Mun Station', tc: '屯門站' },
    }
    const body = JSON.stringify({
        schemaVersion: 1,
        provider: 'CTB',
        updatedAt,
        routes: [route, expired],
        stops: { [stop.id]: stop },
    })
    const sha256 = createHash('sha256').update(body).digest('hex')
    let payloadRequests = 0
    let officialRequests = 0
    await context.route('**/catalog/citybus/**', async (req) => {
        if (req.request().url().endsWith('/manifest.json')) {
            await req.fulfill({
                json: {
                    schemaVersion: 1,
                    updatedAt,
                    sha256,
                    bytes: Buffer.byteLength(body),
                    file: `snapshot-${sha256}.json`,
                },
            })
        } else {
            payloadRequests++
            await req.fulfill({ body, contentType: 'application/json' })
        }
    })
    await context.route('https://rt.data.gov.hk/v2/transport/citybus/**', async (req) => {
        officialRequests++
        await req.abort()
    })
    await context.route('https://data.etabus.gov.hk/**', (req) => req.abort())
    await context.route('https://rt.data.gov.hk/v2/transport/nlb/**', (req) => req.abort())
    await page.goto('/')
    await navigateTab(page, 'Settings')
    await expect(page.getByText('Ready offline', { exact: true })).toHaveCount(1)
    await navigateTab(page, 'Routes')
    await expect(page.locator('.route-row')).toHaveCount(1)
    await page.locator('.route-row').click()
    await expect(page.locator('.stop-list')).toContainText('Shared stop')
    expect(payloadRequests).toBe(1)
    expect(officialRequests).toBe(0)
    // Block all external data while leaving the dev shell reachable; production offline is checked separately.
    await context.route('**/catalog/citybus/**', (req) => req.abort())
    // Simulate an older cached build that still listed the one-day service.
    await page.evaluate(
        async ({ expired, route, stop, updatedAt }) => {
            const { db } = await import('/src/storage/catalogDb.ts' as string)
            const database = await db()
            const catalog = { provider: 'CTB', updatedAt, routes: [route, expired] }
            await database.put('routeCatalogs', catalog)
            await database.put('routeDetails', {
                id: expired.id,
                route: expired,
                updatedAt,
                stops: { [stop.id]: stop },
            })
            await database.put('snapshots', {
                ...catalog,
                stops: { [stop.id]: stop },
                stopRoutes: { [stop.id]: [{ routeId: expired.id, seq: 1 }] },
            })
            database.close()
        },
        { expired, route, stop, updatedAt },
    )
    await page.reload()
    await navigateTab(page, 'Routes')
    await expect(page.locator('.route-row')).toHaveCount(1)
    await page.locator('.route-row').click()
    await expect(page.locator('.stop-list')).toContainText('Shared stop')
    const restored = await page.evaluate(async (id) => {
        const { db } = await import('/src/storage/catalogDb.ts' as string)
        const database = await db()
        const snapshot = await database.get('snapshots', 'CTB')
        const index = await database.get('routeCatalogs', 'CTB')
        const detail = await database.get('routeDetails', id)
        database.close()
        return { snapshot, index, detail }
    }, expired.id)
    expect(restored.snapshot.routes).toEqual([route])
    expect(restored.snapshot.updatedAt).toBe(updatedAt)
    expect(restored.snapshot.stopRoutes[stop.id]).toEqual([{ routeId: route.id, seq: 1 }])
    expect(restored.index.routes).toEqual([route])
    expect(restored.detail).toBeUndefined()
    expect(officialRequests).toBe(0)
})
