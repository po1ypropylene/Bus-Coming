import { expect, it, vi, afterEach } from 'vitest'
import type { Route } from '../types/transit'
import { fetchNotices, noticeRoute, suspensionFor, victoriaPark } from './notices'

const kmb: Route = {
    id: 'KMB:106:O:1',
    provider: 'KMB',
    number: '106',
    bound: 'O',
    service: '1',
    origin: { en: 'Wong Tai Sin', tc: '黃大仙' },
    destination: { en: 'Siu Sai Wan', tc: '小西灣' },
    stops: [],
}
const ctb: Route = { ...kmb, id: 'CTB:106:I:1', bound: 'I', provider: 'CTB' }
afterEach(() => vi.unstubAllGlobals())

it('uses operator-specific bounds and only the exact published window', () => {
    const start = Date.parse('2026-12-11T02:00Z')
    const end = Date.parse('2027-01-05T02:00Z')
    for (const route of [
        kmb,
        ctb,
        { ...kmb, number: '102', bound: 'I' as const },
        { ...ctb, number: '102' },
    ]) {
        const id = route.provider === 'KMB' ? 'KMB:EAFC59DD23C39D5C' : 'CTB:001213'
        expect(
            suspensionFor(
                route,
                route.provider === 'KMB' ? 'KMB:BD0E2A233376612E' : 'CTB:002561',
                start,
            ),
        ).toBeUndefined()
        expect(suspensionFor(route, id, start - 1)).toBeUndefined()
        expect(suspensionFor(route, id, start)).toMatchObject(victoriaPark)
        expect(suspensionFor(route, id, end - 1)).toMatchObject(victoriaPark)
        expect(suspensionFor(route, id, end)).toBeUndefined()
        expect(
            suspensionFor({ ...route, bound: route.bound === 'O' ? 'I' : 'O' }, id, start),
        ).toBeUndefined()
        expect(suspensionFor({ ...route, service: '2' }, id, start)).toBeUndefined()
        expect(suspensionFor({ ...route, number: '106P' }, id, start)).toBeUndefined()
    }
})

it('uses the matched KMB partner and limits links to valid route documents', async () => {
    expect(noticeRoute(ctb)).toBeUndefined()
    expect(noticeRoute({ ...ctb, jointPartners: [kmb] })).toBe(kmb)
    const row = {
        krbpiid_routeno: '106',
        krbpiid_boundno: '1',
        kpi_title: 'Temporary Bus Stop Suspension',
        kpi_title_chi: '巴士站臨時停用',
        kpi_noticeimageurl: '1796797916_9360_0.pdf',
    }
    const data = [
        row,
        row,
        null,
        { ...row, kpi_noticeimageurl: '../other.pdf' },
        { ...row, krbpiid_boundno: '2', kpi_noticeimageurl: 'wrong.pdf' },
        { ...row, krbpiid_routeno: '102', kpi_noticeimageurl: 'other.html' },
    ]
    const request = vi.fn().mockResolvedValue(Response.json({ result: true, data }))
    vi.stubGlobal('fetch', request)
    expect(await fetchNotices(kmb, new AbortController().signal)).toEqual([
        { title: { en: row.kpi_title, tc: row.kpi_title_chi }, url: victoriaPark.url },
    ])
    expect(request.mock.calls[0][0]).toContain('route=106&bound=1')
})
