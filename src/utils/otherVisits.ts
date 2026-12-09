import type { Lang, Provider, Route, Snapshot } from '../types/transit'

export function otherVisits(
    links: Snapshot['stopRoutes'][string],
    byRoute: ReadonlyMap<string, Route>,
    currentId: string,
    currentSeq: number,
    combineVisits = false,
) {
    return links.flatMap(({ routeId, seq }) => {
        const route = byRoute.get(routeId)
        if (!route || (routeId === currentId && (combineVisits || seq === currentSeq))) return []
        return [{ route, seq }]
    })
}

interface Prediction {
    route: Route
    seq: number
    provider: Provider
    destination: string
    time: number
    remark: string
}

// KMB can publish one stop prediction under several service types (e.g. 171).
// Keep the regular itinerary as the tap target when it carries the same prediction.
export function distinctDepartures<T extends Prediction>(rows: T[]) {
    const predictions = new Map<string, T>()
    for (const row of rows) {
        const { route, seq, provider, destination, time, remark } = row
        const key =
            route.provider === 'KMB' && provider === 'KMB'
                ? JSON.stringify([route.number, route.bound, seq, destination, time, remark])
                : route.id + ':' + seq
        const previous = predictions.get(key)
        if (!previous || Number(route.service) < Number(previous.route.service)) {
            predictions.set(key, row)
        }
    }
    return [...predictions.values()]
}

export function sortDepartures<T extends { route: Route; seq: number; destination: string }>(
    rows: T[],
    lang: Lang,
    byDestination: boolean,
) {
    const { compare } = new Intl.Collator(lang === 'tc' ? 'zh-HK' : 'en', {
        numeric: true,
        sensitivity: 'base',
    })
    return rows.sort((a, b) => {
        const number = compare(a.route.number, b.route.number)
        const destination = compare(a.destination, b.destination)
        return (
            (byDestination ? destination || number : number || destination) ||
            compare(a.route.id, b.route.id) ||
            a.seq - b.seq
        )
    })
}
