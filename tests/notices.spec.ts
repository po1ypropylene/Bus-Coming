import { expect, test } from './test'
import { seed, stop, route } from './fixtures'
import { navigateTab } from './navigation'

test('verified suspension expires on an open route independently of the notice server', async ({
    page,
}) => {
    await page.clock.install({ time: new Date('2027-01-05T09:58:00+08:00') })
    const park = {
        ...stop,
        id: 'KMB:EAFC59DD23C39D5C',
        code: 'EAFC59DD23C39D5C',
        name: { en: 'Victoria Park', tc: '維多利亞公園' },
    }
    let requests = 0
    let unavailable = true
    await page.route('https://search.kmb.hk/**', (request) => {
        requests++
        if (unavailable) return request.abort()
        return request.fulfill({
            json: {
                result: true,
                data: [
                    {
                        krbpiid_routeno: '106',
                        krbpiid_boundno: '1',
                        kpi_title: 'Temporary Bus Stop Suspension',
                        kpi_title_chi: '巴士站臨時停用',
                        kpi_noticeimageurl: '1796797916_9360_0.pdf',
                    },
                ],
            },
        })
    })
    await seed(
        page,
        2,
        {
            stop: park,
            route: { ...route, id: 'KMB:106:O:1', number: '106', stops: [{ id: park.id, seq: 1 }] },
        },
        ['106'],
    )
    await navigateTab(page, 'Routes')
    for (const name of '106') await page.getByRole('button', { name, exact: true }).click()
    await page.locator('.route-row').click()
    await expect(page.locator('.stop-main')).toContainText('Stop temporarily suspended')
    await page.locator('.stop-main').click()
    await expect(page.locator('.suspension')).toContainText('Ngan Mok Street')
    expect(requests).toBe(0)
    const toggle = page.locator('.route-notices summary')
    await toggle.click()
    await expect(page.locator('.route-notices')).toContainText('Could not load')
    await toggle.click()
    unavailable = false
    await expect(page.locator('.route-notices p')).toHaveCount(0)
    await toggle.click()
    await expect(page.locator('.route-notices a')).toHaveAttribute('href', /1796797916_9360_0.pdf$/)
    await page.clock.fastForward(125000)
    await expect(page.locator('.suspension')).toHaveCount(0)
    await expect(page.locator('.arrival-panel')).toBeVisible()
})
