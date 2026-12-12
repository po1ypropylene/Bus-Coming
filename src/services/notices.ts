import type { Localized, Route } from '../types/transit'

const base = 'https://search.kmb.hk/KMBWebSite/'
const documentUrl = base + 'AnnouncementPicture.ashx?url='

export interface Notice {
    title: Localized
    url: string
}

export function noticeRoute(route: Route) {
    if (route.provider === 'KMB') return route
    return route.jointPartners?.find((p) => p.provider === 'KMB' && p.number === route.number)
}

export async function fetchNotices(
    route: Pick<Route, 'number' | 'bound'>,
    signal: AbortSignal,
): Promise<Notice[]> {
    const bound = route.bound === 'O' ? '1' : '2'
    const query = new URLSearchParams({ action: 'getAnnounce', route: route.number, bound })
    const response = await fetch(base + 'Function/FunctionRequest.ashx?' + query, {
        signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
    })
    if (!response.ok) throw new Error('Notice request failed')
    const body = await response.json()
    if (body?.result !== true || !Array.isArray(body.data)) throw new Error('Invalid notices')
    const notices = new Map<string, Notice>()
    for (const row of body.data) {
        if (row?.krbpiid_routeno !== route.number || row.krbpiid_boundno !== bound) continue
        const file = row.kpi_noticeimageurl
        if (typeof file !== 'string' || !/^[a-z0-9_-]+\.(pdf|html?)$/i.test(file)) continue
        const en = typeof row.kpi_title === 'string' ? row.kpi_title.trim() : ''
        const tc = typeof row.kpi_title_chi === 'string' ? row.kpi_title_chi.trim() : ''
        if (en || tc)
            notices.set(file, { title: { en: en || tc, tc: tc || en }, url: documentUrl + file })
    }
    if (body.data.length && !notices.size) throw new Error('No usable notices')
    return [...notices.values()]
}

// Manually verified KBD2612 - 029. Never infer closures from missing predictions or headlines.
export const victoriaPark = {
    message: 'victoriaParkNotice' as const,
    start: Date.parse('2026-12-11T10:00:00+08:00'),
    end: Date.parse('2027-01-05T10:00:00+08:00'),
    url: documentUrl + '1796797916_9360_0.pdf',
}

const suspensions = [
    {
        ...victoriaPark,
        stops: new Map([
            ['KMB:102:I:1', 'KMB:EAFC59DD23C39D5C'],
            ['KMB:106:O:1', 'KMB:EAFC59DD23C39D5C'],
            ['CTB:102:I:1', 'CTB:001213'],
            ['CTB:106:I:1', 'CTB:001213'],
        ]),
    },
]

export const boundaries = suspensions
    .flatMap(({ start, end }) => [start, end])
    .sort((a, b) => a - b)

export function suspensionFor(route: Route, stopId: string, now: number) {
    const key = [route.provider, route.number, route.bound, route.service].join(':')
    return suspensions.find(
        (rule) => now >= rule.start && now < rule.end && rule.stops.get(key) === stopId,
    )
}
