import type { Lang, Route, Snapshot } from '../types/transit'

export function otherVisits(
    links: Snapshot['stopRoutes'][string],
    byRoute: ReadonlyMap<string, Route>,
    currentId: string,
    currentSeq: number,
) {
    return links.flatMap(({ routeId, seq }) => {
        const route = byRoute.get(routeId)
        if (!route || (routeId === currentId && seq === currentSeq)) return []
        return [{ route, seq }]
    })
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
