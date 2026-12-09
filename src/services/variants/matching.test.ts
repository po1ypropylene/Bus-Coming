import { expect, it } from 'vitest'
import { matchesDirection, variantEntries } from './matching'
import {
    morningVariant,
    normalVariant,
    timetableFixture,
    variantRoute,
    variantStops,
} from './fixtures'

it('preserves operator route IDs, directions, services and original sequences', () => {
    const entries = variantEntries(morningVariant, timetableFixture(), [variantRoute], variantStops)
    expect(entries.map((e) => e.api?.seq)).toEqual([1, 2, 3, 5])
    expect(entries[3].api?.route).toBe(variantRoute)
    expect(matchesDirection(entries, variantRoute)).toBe(true)
    expect(entries.some((e) => e.api?.stop.id === 'CTB:000004')).toBe(false)
})
it('rejects distant, ambiguous and repeated operator visits while keeping the TD stop visible', () => {
    const catalog = timetableFixture()
    catalog.stops['3'] = { ...catalog.stops['3'], lat: 23 }
    const ambiguous = { ...variantStops['CTB:000002'], id: 'CTB:999999', code: '999999' }
    const route = {
        ...variantRoute,
        stops: [...variantRoute.stops, { id: ambiguous.id, seq: 7 }, { id: 'CTB:000005', seq: 8 }],
    }
    const entries = variantEntries(morningVariant, catalog, [route], {
        ...variantStops,
        [ambiguous.id]: ambiguous,
    })
    expect(entries).toHaveLength(4)
    expect(entries.slice(1).every((e) => !e.api)).toBe(true)
    expect(matchesDirection(entries, route)).toBe(false)
})
it('never maps by TD direction codes or route number alone', () => {
    const other = {
        ...variantRoute,
        id: 'CTB:720:I:1',
        bound: 'I' as const,
        stops: [...variantRoute.stops].reverse().map((s, i) => ({ ...s, seq: i + 1 })),
    }
    const entries = variantEntries(normalVariant, timetableFixture(), [other], variantStops)
    expect(matchesDirection(entries, other)).toBe(false)
    expect(
        variantEntries(
            normalVariant,
            timetableFixture(),
            [{ ...variantRoute, number: '2X' }],
            variantStops,
        ).every((e) => !e.api),
    ).toBe(true)
})

it('does not resolve a repeated visit by falling back to the opposite direction', () => {
    const repeated = {
        ...variantRoute,
        stops: [...variantRoute.stops, { id: 'CTB:000005', seq: 7 }],
    }
    const opposite = {
        ...variantRoute,
        id: 'CTB:720:I:1',
        bound: 'I' as const,
        stops: [{ id: 'CTB:000005', seq: 1 }],
    }
    const entries = variantEntries(
        morningVariant,
        timetableFixture(),
        [repeated, opposite],
        variantStops,
    )
    expect(entries.at(-1)?.api).toBeUndefined()
})

it('rejects an isolated opposite-direction match between ordered stops on the selected journey', () => {
    const primary = {
        ...variantRoute,
        stops: variantRoute.stops.filter((s) => s.id !== 'CTB:000003'),
    }
    const opposite = {
        ...variantRoute,
        id: 'CTB:720:I:1',
        bound: 'I' as const,
        stops: [{ id: 'CTB:000003', seq: 1 }],
    }
    const entries = variantEntries(
        morningVariant,
        timetableFixture(),
        [primary, opposite],
        variantStops,
    )
    expect(entries[2].api).toBeUndefined()
})

it('ignores KMB metadata even when a cached Citybus visit points to it', () => {
    const id = 'CTB:000002'
    const entries = variantEntries(morningVariant, timetableFixture(), [variantRoute], {
        ...variantStops,
        [id]: { ...variantStops[id], provider: 'KMB' },
    })
    expect(entries[1].api).toBeUndefined()
})

it('uses a matching short working to locate the turn inside overlapping directions', () => {
    const catalog = timetableFixture()
    const loop = { ...morningVariant, stops: ['1', '2', '3', '4', '5', '1'] }
    const route = (bound: 'O' | 'I', ids: number[]) => ({
        ...variantRoute,
        bound,
        id: `CTB:720:${bound}:1`,
        stops: ids.map((id, i) => ({ id: `CTB:00000${id}`, seq: i + 1 })),
    })
    const family = [route('O', [1, 2, 3, 4]), route('I', [3, 4, 5, 1])]
    const visits = () =>
        variantEntries(loop, catalog, family, variantStops)
            .slice(2, 4)
            .map((e) => e.api?.route.bound)
    expect(visits()).toEqual([undefined, undefined])
    catalog.variants.push({ ...morningVariant, stops: ['1', '2', '3', '4'] })
    expect(visits()).toEqual(['O', 'I'])
})

it('separates circular boarding from consecutive outbound terminal duplicates like 720P', () => {
    const catalog = timetableFixture()
    const outbound = {
        ...variantRoute,
        stops: [...variantRoute.stops.slice(0, 3), { id: 'CTB:000003', seq: 4 }],
    }
    const inbound = {
        ...variantRoute,
        id: 'CTB:720:I:1',
        bound: 'I' as const,
        stops: [3, 4, 1].map((id, i) => ({ id: `CTB:00000${id}`, seq: i + 1 })),
    }
    const match = (stops: string[]) =>
        variantEntries({ ...morningVariant, stops }, catalog, [outbound, inbound], variantStops)[2]
            .api
    expect(match(['1', '2', '3', '4', '1'])).toMatchObject({ route: inbound, seq: 1 })
    expect(match(['1', '2', '3'])).toMatchObject({ route: outbound, seq: 3, otherSequences: [4] })
})

it('uses both neighbours to distinguish nearby opposite platforms only with name evidence', () => {
    const catalog = timetableFixture()
    const other = { ...variantStops['CTB:000002'], id: 'CTB:999999', code: '999999' }
    const opposite = {
        ...variantRoute,
        id: 'CTB:720:I:1',
        bound: 'I' as const,
        stops: [{ id: other.id, seq: 1 }],
    }
    const match = () =>
        variantEntries(morningVariant, catalog, [variantRoute, opposite], {
            ...variantStops,
            [other.id]: other,
        })[1].api
    expect(match()?.stop.id).toBe('CTB:000002')
    catalog.stops['2'].name = { en: 'Different', tc: '其他' }
    expect(match()).toBeUndefined()
})

it('prefers a unique bilingual match over a closer differently named stop as on route 27', () => {
    const catalog = timetableFixture()
    const correct = variantStops['CTB:000002']
    const nearby = { ...variantStops['CTB:000004'], lat: correct.lat, lng: correct.lng }
    const stops = {
        ...variantStops,
        [nearby.id]: nearby,
        [correct.id]: { ...correct, lat: correct.lat + 0.0002 },
    }
    expect(variantEntries(morningVariant, catalog, [variantRoute], stops)[1].api?.stop.id).toBe(
        correct.id,
    )
})
