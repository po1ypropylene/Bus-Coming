import type { Route } from '../../types/transit'

export type Fare = number | [number, number] | null

export const minimumFare = (value: Fare) => (Array.isArray(value) ? value[0] : value)
const maximumFare = (value: Fare) => (Array.isArray(value) ? value[1] : value)
export const formatFare = (value: Fare) => {
    if (value === null) return '—'
    if (Array.isArray(value)) return '$' + value[0].toFixed(1) + '–$' + value[1].toFixed(1)
    return '$' + value.toFixed(1)
}
export const isTerminal = (route: Route, seq: number) => route.stops.at(-1)?.seq === seq

export function fareProfile(values: Fare[]) {
    const boarding = values.slice(0, -1)
    const known = boarding.filter((v) => v !== null)
    const min = known.length ? Math.min(...known.map((v) => minimumFare(v)!)) : null
    const max = known.length ? Math.max(...known.map((v) => maximumFare(v)!)) : null
    const changes = values.map((to, index) => {
        const from = values[index - 1]
        return typeof from === 'number' && typeof to === 'number' && from !== to
            ? { from, to }
            : null
    })
    return {
        values,
        min,
        max,
        flat: min !== null && min === max && known.length === boarding.length,
        changes,
        nextLower(index: number) {
            const from = values[index]
            if (typeof from !== 'number') return null
            const next = values.findIndex((v, i) => i > index && typeof v === 'number' && v < from)
            return next < 0 ? null : { ahead: next - index, fare: values[next]! }
        },
    }
}

function expand(encoded: string, length: number) {
    const starts = new Map(
        encoded.split(',').map((pair) => {
            const [seq, value] = pair.split(':')
            const [low, high] = value.split('~').map(Number)
            const fare: Fare = value === '?' ? null : high === undefined ? low : [low, high]
            return [Number(seq), fare] as const
        }),
    )
    let fare: Fare = null
    return Array.from({ length }, (_, i) => {
        if (starts.has(i + 1)) fare = starts.get(i + 1) ?? null
        return i === length - 1 ? null : fare
    })
}

// A cached operator list can predate an added repeat visit. Require the same
// termini, same stops, and an ordered subsequence. Reject ambiguous alignments.
function olderVisitIndices(old: string[], current: string[]) {
    if (
        old.length < 2 ||
        old.length >= current.length ||
        old[0] !== current[0] ||
        old.at(-1) !== current.at(-1) ||
        current.some((id) => !old.includes(id))
    )
        return null
    const indices: number[] = []
    let next = 0
    for (const stop of old) {
        next = current.indexOf(stop, next)
        if (next < 0) return null
        indices.push(next++)
    }
    let end = current.length - 1
    for (let i = old.length - 1; i >= 0; i--) {
        end = current.lastIndexOf(old[i], end)
        if (end !== indices[i]) return null
        end--
    }
    return indices
}

export function loadFares(raw: string, now: number) {
    const [date, holidays, ...rows] = raw.trimEnd().split('\n')
    const hk = new Date(now + 8 * 3600000)
    const holiday =
        hk.getUTCDay() === 0 ||
        holidays.split(',').includes(hk.toISOString().slice(0, 10).replaceAll('-', ''))
    const tables = new Map<string, string[]>()
    const cityPatterns = new Map<string, { stops: string[]; regular: string }>()
    for (const row of rows) {
        const [id, stops, regular, special] = row.split('\t')
        tables.set(id + '\t' + stops, [regular, special])
        if (id.startsWith('CTB:')) cityPatterns.set(id, { stops: stops.split(','), regular })
    }
    const cache = new WeakMap<Route['stops'], Map<string, { values: Fare[]; holiday: boolean }>>()
    function pattern(route: Route) {
        let patterns = cache.get(route.stops)
        if (!patterns) {
            patterns = new Map()
            cache.set(route.stops, patterns)
        }
        let result = patterns.get(route.id)
        if (!result) {
            const key = route.id + '\t' + route.stops.map((s) => s.id.slice(4)).join(',')
            const table = tables.get(key)
            const special = !!(holiday && table?.[1])
            result = {
                values:
                    table && route.stops.every((s, i) => s.seq === i + 1)
                        ? expand(table[special ? 1 : 0], route.stops.length)
                        : [],
                holiday: special,
            }
            if (
                !table &&
                route.provider === 'CTB' &&
                route.stops.every((s, i) => s.seq === i + 1)
            ) {
                const current = cityPatterns.get(route.id)
                const indices =
                    current &&
                    olderVisitIndices(
                        route.stops.map((s) => s.id.slice(4)),
                        current.stops,
                    )
                if (indices && current) {
                    const values = expand(current.regular, current.stops.length)
                    result.values = indices.map((index) => values[index])
                }
            }
            patterns.set(route.id, result)
        }
        return result
    }
    return {
        date,
        pattern,
        timetable(number: string, stops: string[]) {
            const table = tables.get('TD:' + number + '\t' + stops.join(','))
            return table ? expand(table[0], stops.length) : null
        },
        get(route: Route, seq: number) {
            return pattern(route).values[seq - 1] ?? null
        },
    }
}

export function compareFare(a: number | null, b: number | null, descending: boolean) {
    if (a === null || b === null) return Number(a === null) - Number(b === null)
    return descending ? b - a : a - b
}
