import { distinctDepartures, otherVisits, sortDepartures } from './otherVisits'
import { describe, expect, it } from 'vitest'
import type { Bookmark, Route, Stop } from '../types/transit'
import {
    distance,
    hkTime,
    makeSnapshot,
    resolveBookmark,
    routeLetters,
    selectArrivals,
    selectCitybusArrivals,
    validateUserData,
} from '../utils/transit'

const stop: Stop = {
    id: 'KMB:ABC',
    code: 'ABC',
    provider: 'KMB',
    name: { en: 'Stop', tc: '車站' },
    lat: 22.3,
    lng: 114.2,
}
const route: Route = {
    id: 'KMB:1:O:1',
    number: '1',
    provider: 'KMB',
    bound: 'O',
    service: '1',
    origin: { en: 'A', tc: '甲' },
    destination: { en: 'B', tc: '乙' },
    stops: [
        { id: stop.id, seq: 2 },
        { id: stop.id, seq: 1 },
    ],
}
const bookmark: Bookmark = {
    id: 'bookmark',
    routeId: route.id,
    stopId: stop.id,
    seq: 1,
    group: 'Home',
    route,
    stop,
}
describe('operator correctness', () => {
    it('does not mix directions, special services, or repeated stop sequences', () => {
        const row = {
            dir: 'O',
            seq: 1,
            service_type: 1,
            eta: '2026-09-20T12:00:00+08:00',
            rmk_en: 'Scheduled',
            rmk_tc: '預定班次',
        }
        expect(
            selectArrivals(
                [row, { ...row, dir: 'I' }, { ...row, seq: 2 }, { ...row, service_type: 2 }],
                route,
                1,
                'tc',
            ),
        ).toEqual([{ time: Date.parse(row.eta), remark: '預定班次' }])
    })
    it('preserves operator remarks when ETA is absent', () =>
        expect(
            selectArrivals(
                [{ dir: 'O', seq: 1, eta: null, rmk_en: 'Last bus departed' }],
                route,
                1,
                'en',
            ),
        ).toEqual([{ time: null, remark: 'Last bus departed' }]))
    it('interprets NLB timestamps in Hong Kong even when client is abroad', () => {
        expect(hkTime('2026-09-20 12:30:00')).toBe(Date.parse('2026-09-20T04:30:00Z'))
        expect(hkTime('not-a-date')).toBeNull()
    })
    it('sorts numeric sequences and indexes every visit to a stop', () => {
        const snapshot = makeSnapshot('KMB', [structuredClone(route)], { [stop.id]: stop })
        expect(snapshot.routes[0].stops.map((s) => s.seq)).toEqual([1, 2])
        expect(snapshot.stopRoutes[stop.id]).toHaveLength(2)
    })
    it('rejects snapshots with dangling stop references', () =>
        expect(() => makeSnapshot('KMB', [route], {})).toThrow('Missing stop'))
    it.each([0, -1, NaN, 1.5, Infinity])('rejects invalid operator sequences: %s', (seq) => {
        expect(() =>
            makeSnapshot('KMB', [{ ...route, stops: [{ id: stop.id, seq }] }], {
                [stop.id]: stop,
            }),
        ).toThrow('Invalid stop sequence')
    })
    it('rejects duplicate operator sequences without rejecting repeated stop visits', () => {
        expect(() =>
            makeSnapshot('KMB', [{ ...route, stops: [route.stops[0], route.stops[0]] }], {
                [stop.id]: stop,
            }),
        ).toThrow('Invalid stop sequence')
    })
    it('derives actual keypad letters from prefixes and suffixes', () =>
        expect(
            routeLetters(
                ['A21', '1X', 'NA10', 'B6', 'E11'].map((number) => ({ ...route, number })),
            ),
        ).toEqual(['A', 'B', 'E', 'N', 'X']))
    it('computes nearby distance in meters', () => {
        expect(distance(stop, stop)).toBe(0)
        expect(distance(stop, { lat: 22.301, lng: 114.2 })).toBeCloseTo(111.195, 2)
    })
})
describe('user data protection', () => {
    it('accepts a valid backup', () =>
        expect(
            validateUserData({ version: 1, language: 'tc', bookmarks: [bookmark] }).bookmarks,
        ).toHaveLength(1))
    it.each([
        { version: 5, language: 'en', bookmarks: [] },
        { version: 1, language: 'en', bookmarks: [{}] },
        { version: 1, language: 'en', bookmarks: [{ ...bookmark, stopId: 'wrong' }] },
        { version: 1, language: 'en', bookmarks: [bookmark, bookmark] },
    ])('rejects malformed or incompatible backups', (data) =>
        expect(() => validateUserData(data)).toThrow(),
    )
    it('marks removed route visits unavailable after a refresh', () => {
        const snapshot = makeSnapshot('KMB', [{ ...route, stops: [{ id: stop.id, seq: 2 }] }], {
            [stop.id]: stop,
        })
        expect(resolveBookmark(bookmark, [snapshot]).available).toBe(false)
        expect(resolveBookmark(bookmark, []).available).toBe(true)
    })
    it.each([
        [null],
        [{}],
        [{ id: stop.id, seq: '1' }],
        [{ id: stop.id, seq: 0 }],
        [{ id: stop.id, seq: 1.5 }],
        [{ id: 'CTB:000001', seq: 1 }],
        [{ id: 'KMB:', seq: 1 }],
        [
            { id: stop.id, seq: 1 },
            { id: stop.id, seq: 1 },
        ],
    ])('rejects malformed nested route links: %j', (...stops) => {
        expect(() =>
            validateUserData({
                version: 1,
                language: 'en',
                bookmarks: [{ ...bookmark, route: { ...route, stops } }],
            }),
        ).toThrow('Invalid route stop')
    })
    it.each([
        { ...stop, lat: 91 },
        { ...stop, lng: -181 },
        { ...stop, id: 'wrong' },
    ])('rejects invalid saved stop geometry or identity', (invalid) => {
        expect(() =>
            validateUserData({
                version: 1,
                language: 'en',
                bookmarks: [{ ...bookmark, stopId: invalid.id, stop: invalid }],
            }),
        ).toThrow('Invalid bookmark')
    })
    it('discards imported joint membership without mutating or rejecting old bookmarks', () => {
        const forged = { ...bookmark, route: { ...route, jointPartners: [route] } }
        const data = validateUserData({ version: 1, language: 'tc', bookmarks: [forged] })
        expect(data.bookmarks).toEqual([bookmark])
        expect(data.bookmarks[0].route).not.toHaveProperty('jointPartners')
        expect(forged.route.jointPartners).toEqual([route])
    })
})

it('round-trips the joint operator preference and rejects unrelated operators', () => {
    const data = { version: 1, language: 'tc', bookmarks: [bookmark] }
    for (const jointOperator of ['KMB', 'CTB']) {
        expect(validateUserData({ ...data, jointOperator }).jointOperator).toBe(jointOperator)
    }
    expect(() => validateUserData({ ...data, jointOperator: 'NLB' })).toThrow()
})

describe('theme preference migration', () => {
    it('defaults older backups to blue without changing bookmarks or language', () => {
        const data = validateUserData({ version: 1, language: 'tc', bookmarks: [bookmark] })
        expect(data.theme).toBe('blue')
        expect(data.language).toBe('tc')
        expect(data.bookmarks).toEqual([bookmark])
    })
    it.each(['green', 'blue', 'yellow', 'red', 'purple'])('preserves %s in backups', (theme) => {
        expect(validateUserData({ version: 1, language: 'en', theme, bookmarks: [] }).theme).toBe(
            theme,
        )
    })
    it.each(['unknown', null, {}, 3])('rejects an invalid theme: %s', (theme) => {
        expect(() =>
            validateUserData({ version: 1, language: 'en', theme, bookmarks: [] }),
        ).toThrow()
    })
})

describe('Citybus direction-specific sequence mismatches', () => {
    const inbound: Route = {
        ...route,
        id: 'CTB:N8P:I:1',
        provider: 'CTB',
        number: 'N8P',
        bound: 'I',
        stops: [
            { id: 'CTB:002424', seq: 1 },
            { id: 'CTB:001223', seq: 12 },
        ],
    }
    const row = {
        co: 'CTB',
        route: 'N8P',
        dir: 'I',
        stop: '002424',
        seq: 12,
        eta: '2026-09-21T03:35:42+08:00',
        rmk_en: 'Scheduled',
        rmk_tc: '預定班次',
    }
    it('accepts N8P inbound ETA sequence 12 for unique catalogue stop 1', () => {
        expect(selectCitybusArrivals([row], inbound, '002424', 1, 'tc')).toEqual([
            { time: Date.parse(row.eta), remark: '預定班次' },
        ])
        expect(
            selectCitybusArrivals(
                [{ ...row, stop: '001223', seq: 23 }],
                inbound,
                '001223',
                12,
                'en',
            ),
        ).toHaveLength(1)
    })
    it('does not mix direction, route, stop or company even with matching sequence', () => {
        const wrong = [
            { ...row, dir: 'O' },
            { ...row, route: '8P' },
            { ...row, stop: '001223' },
            { ...row, co: 'KMB' },
        ]
        expect(selectCitybusArrivals(wrong, inbound, '002424', 1, 'en')).toEqual([])
    })
    it('retains strict sequence matching for repeated visits and incomplete stop lists', () => {
        const repeated = { ...inbound, stops: [...inbound.stops, { id: 'CTB:002424', seq: 12 }] }
        expect(selectCitybusArrivals([row], repeated, '002424', 1, 'en')).toEqual([])
        expect(selectCitybusArrivals([row], repeated, '002424', 12, 'en')).toHaveLength(1)
        expect(selectCitybusArrivals([row], { ...inbound, stops: [] }, '002424', 1, 'en')).toEqual(
            [],
        )
    })
    it('preserves normal outbound sequences and null-ETA remarks', () => {
        const outbound = { ...inbound, bound: 'O' as const }
        expect(
            selectCitybusArrivals(
                [{ ...row, dir: 'O', seq: 1, eta: null }],
                outbound,
                '002424',
                1,
                'en',
            ),
        ).toEqual([{ time: null, remark: 'Scheduled' }])
    })
    it('retains per-departure destinations and routing remarks in both languages', () => {
        const special = {
            ...row,
            dest_en: 'Central (Wing Wo Street)',
            dest_tc: '中環（永和街）',
            rmk_en: 'Omit Taikoo Shing and Admiralty',
            rmk_tc: '不經太古城和金鐘',
        }
        const normal = {
            ...row,
            dest_en: 'Central (Macao Ferry)',
            dest_tc: '中環（港澳碼頭）',
            rmk_en: '',
            rmk_tc: '',
        }
        for (const lang of ['en', 'tc'] as const) {
            expect(selectCitybusArrivals([special, normal], inbound, '002424', 1, lang)).toEqual(
                [special, normal].map((a) => ({
                    time: Date.parse(a.eta),
                    destination: a[`dest_${lang}`],
                    remark: a[`rmk_${lang}`],
                })),
            )
        }
    })
})

it('shows the shared 171 prediction once and opens the regular service regardless of response order', () => {
    const prediction = {
        route: { ...route, id: 'KMB:171:O:1', number: '171' },
        seq: 11,
        provider: 'KMB' as const,
        destination: '海怡半島',
        time: Date.parse('2026-12-05T12:54:02+08:00'),
        remark: '',
    }
    const variant = (service: string) => ({
        ...prediction,
        route: { ...prediction.route, id: 'KMB:171:O:' + service, service },
    })
    expect(distinctDepartures([variant('7'), prediction, variant('2')])).toEqual([prediction])
    expect(distinctDepartures([variant('7'), variant('2')])).toEqual([variant('2')])

    // Two predictions can round to the same minute or come from different joint operators.
    for (const different of [
        { ...variant('2'), time: prediction.time + 1000 },
        { ...variant('2'), provider: 'CTB' as const },
        { ...variant('2'), seq: 12 },
        { ...variant('2'), destination: 'Another terminus' },
        { ...variant('2'), remark: 'Special departure' },
        { ...prediction, route: { ...prediction.route, id: 'KMB:171:I:1', bound: 'I' as const } },
    ]) {
        expect(distinctDepartures([prediction, different])).toEqual([prediction, different])
    }
})

it('orders exact stop visits numerically or by localized destination with numeric ties', () => {
    const routes = [
        route,
        ...['10', '2', '3'].map((number) => ({
            ...route,
            id: number,
            number,
            destination: { en: number === '3' ? 'Zoo' : 'Airport', tc: number === '3' ? 'A' : 'Z' },
        })),
    ]
    const index = new Map(routes.map((item) => [item.id, item]))
    const links = makeSnapshot('KMB', routes, { [stop.id]: stop }).stopRoutes[stop.id]
    const order = (lang: 'en' | 'tc', destination: boolean) =>
        sortDepartures(
            otherVisits(links, index, route.id, 1).map((item) => ({
                ...item,
                destination: item.route.destination[lang],
            })),
            lang,
            destination,
        ).map((item) => item.route.number + '/' + item.seq)
    expect(order('en', false)).toEqual(['1/2', '2/1', '2/2', '3/1', '3/2', '10/1', '10/2'])
    expect(order('en', true)).toEqual(['2/1', '2/2', '10/1', '10/2', '1/2', '3/1', '3/2'])
    expect(order('tc', true).indexOf('3/1')).toBeLessThan(order('tc', true).indexOf('2/1'))
})
