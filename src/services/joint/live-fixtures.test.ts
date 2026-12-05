import { expect, it } from 'vitest'
import data102 from './fixtures/102.json'
import data106 from './fixtures/106.json'
import type { Route, Stop } from '../../types/transit'
import { jointItinerary, jointRoutes, matchJointStops } from './matching'

for (const [number, data] of [
    ['102', data102],
    ['106', data106],
] as const) {
    it(`matches the audited ${number} journeys without equating operator direction codes`, () => {
        const raw = data.routes as Route[],
            stops = data.stops as Record<string, Stop>
        const { routes } = jointRoutes(raw, { updatedAt: 1, numbers: [number] }, stops)
        expect(routes).toHaveLength(2)
        for (const route of routes) {
            const partner = route.jointPartners![0]
            expect(partner.bound === route.bound).toBe(number === '102')
            const matched = matchJointStops(route, partner, stops)
            expect(matched.map(({ a }) => a)).toEqual(route.stops)
            const citybusOnly = number === '102' && route.bound === 'I' ? [17, 18] : []
            expect(matched.map(({ b }) => b)).toEqual(
                partner.stops.filter(({ seq }) => !citybusOnly.includes(seq)),
            )
        }
    })
}

it('shows the 34 Shau Kei Wan stops from either operator and keeps original ETA sequences', () => {
    const stops = data102.stops as Record<string, Stop>
    const { byRoute } = jointRoutes(
        data102.routes as Route[],
        { updatedAt: 1, numbers: ['102'] },
        stops,
    )
    for (const provider of ['KMB', 'CTB']) {
        const route = byRoute.get(provider + ':102:I:1')!
        const entries = jointItinerary(route, stops)
        expect(entries).toHaveLength(34)
        expect(entries[32]).toMatchObject(
            provider === 'KMB'
                ? { id: 'KMB:884300BD53E9D626', seq: 33 }
                : { id: 'CTB:002694', seq: 35 },
        )
        expect(
            entries.some(({ id }) => /Typhoon Shelter|Wing Hing Street/i.test(stops[id].name.en)),
        ).toBe(false)
    }
})
