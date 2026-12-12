import snapshot from './snapshot.tsv?raw'
import captured from '../variants/fixtures/720.json'
import { expect, it } from 'vitest'
import type { Route } from '../../types/transit'
import { compareFare, fareProfile, formatFare, loadFares } from './catalog'
import { validateUserData } from '../../utils/transit'

const route: Route = {
    id: 'KMB:1:O:1',
    number: '1',
    provider: 'KMB',
    bound: 'O',
    service: '1',
    origin: { en: 'A', tc: '甲' },
    destination: { en: 'C', tc: '丙' },
    stops: ['A', 'B', 'A', 'C'].map((id, i) => ({ id: 'KMB:' + id, seq: i + 1 })),
}
const raw = '2026-12-11\n20261225\nKMB:1:O:1\tA,B,A,C\t1:12,3:5.4\t1:15,3:8'
it('expands individual boarding sections and rejects other stop patterns and services', () => {
    const fares = loadFares(raw, Date.parse('2026-12-11T12:00:00Z'))
    expect(fares.pattern(route).values).toEqual([12, 12, 5.4, null])
    expect(fares.get({ ...route, id: 'KMB:1:O:2' }, 1)).toBeNull()
    expect(fares.get({ ...route, stops: route.stops.slice(1) }, 2)).toBeNull()
    expect([12, 5.4, null].map(formatFare)).toEqual(['$12.0', '$5.4', '—'])
})
it('selects Sunday and public holiday tables at Hong Kong midnight', () => {
    for (const day of ['2026-12-12', '2026-12-24']) {
        expect(loadFares(raw, Date.parse(day + 'T15:59:59Z')).get(route, 3)).toBe(5.4)
        expect(loadFares(raw, Date.parse(day + 'T16:00:00Z')).get(route, 3)).toBe(8)
    }
})
it('summarises known boarding fares and identifies fare changes', () => {
    const profile = fareProfile([8, 8, 6, 7, null, 5, null])
    expect(profile.changes).toEqual([
        null,
        null,
        { from: 8, to: 6 },
        { from: 6, to: 7 },
        null,
        null,
        null,
    ])
    expect([profile.min, profile.max, profile.flat]).toEqual([5, 8, false])
    expect(fareProfile([5, 5, null]).flat).toBe(true)
    expect(fareProfile([5, null, null]).flat).toBe(false)
})
it('keeps ties in ascending route order and unknowns last in either direction', () => {
    const rows = [5, null, 5, 8]
    for (const descending of [true, false]) {
        const sorted = rows
            .map((fare, number) => ({ fare, number }))
            .sort((a, b) => compareFare(a.fare, b.fare, descending))
        expect(sorted.map((row) => row.number)).toEqual(descending ? [3, 0, 2, 1] : [0, 2, 3, 1])
    }
})
it('round trips fare preferences while accepting legacy backups', () => {
    const base = { version: 1, language: 'en', bookmarks: [] }
    expect(validateUserData(base).showFares).toBeUndefined()
    expect(validateUserData({ ...base, showFares: false }).showFares).toBe(false)
    expect(() => validateUserData({ ...base, showFares: 'false' })).toThrow()
})

it('keeps unknown sections distinct from zero and from the preceding known fare', () => {
    const fares = loadFares('2026-12-08\n20261225\nKMB:1:O:1\tA,B,A,C\t1:12,2:?,3:0', 0)
    expect(fares.pattern(route).values).toEqual([12, null, 0, null])
})

it('keeps operator price ranges and resolves the chosen government itinerary independently', () => {
    const fares = loadFares(
        '2026-12-08\n20261225\nKMB:1:O:1\tA,B,A,C\t1:5.5~8.7\nTD:1\t10,20,30\t1:8.7,2:4.9',
        0,
    )
    expect(formatFare(fares.get(route, 1))).toBe('$5.5–$8.7')
    expect(fares.timetable('1', ['10', '20', '30'])).toEqual([8.7, 4.9, null])
    expect(fares.timetable('1', ['10', '30'])).toBeNull()
})

it('covers every boarding visit on both 720 operator directions and all captured TD itineraries', () => {
    const fares = loadFares(snapshot, Date.UTC(2026, 11, 11))
    for (const route of captured.operator.routes as Route[]) {
        for (const stop of route.stops.slice(0, -1))
            expect(fares.get(route, stop.seq)).not.toBeNull()
        expect(fares.get(route, route.stops.at(-1)!.seq)).toBeNull()
    }
    for (const variant of captured.catalog.variants) {
        const values = fares.timetable(variant.number, variant.stops)
        expect(values).toHaveLength(variant.stops.length)
        expect(values!.slice(0, -1)).not.toContain(null)
        expect(values!.at(-1)).toBeNull()
    }
})

it('uses the Citybus race-day section fare only for the audited stop order', () => {
    const fares = loadFares(snapshot, 0)
    const ids =
        '002470,001475,001412,001413,001534,001535,001772,001529,001572,001642,003005,001689,001452,001448,001503,001504,001505,001506,001797,001508,002977'
    const race: Route = {
        ...route,
        provider: 'CTB',
        number: '101R',
        id: 'CTB:101R:O:1',
        stops: ids.split(',').map((code, i) => ({ id: 'CTB:' + code, seq: i + 1 })),
    }
    expect(fares.get(race, 1)).toBe(19.2)
    expect(fares.get(race, 2)).toBe(10.4)
    expect(fares.get(race, 21)).toBeNull()
    expect(fares.get({ ...race, stops: race.stops.slice(1) }, 1)).toBeNull()
})
