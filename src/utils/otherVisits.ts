import type { Lang, Route, Snapshot } from '../types/transit'

export function otherVisits(
    links: Snapshot['stopRoutes'][string],
    byRoute: ReadonlyMap<string, Route>,
    currentId: string,
    currentSeq: number,
    lang: Lang,
    byDestination: boolean,
) {
    const visits = links.flatMap(({ routeId, seq }) => {
        const route = byRoute.get(routeId)
        if (!route || (routeId === currentId && seq === currentSeq)) return []
        return [{ route, seq }]
    })
    const { compare } = new Intl.Collator(lang === 'tc' ? 'zh-HK' : 'en', {
        numeric: true,
        sensitivity: 'base',
    })
    return visits.sort((a, b) => {
        const number = compare(a.route.number, b.route.number)
        const destination = compare(a.route.destination[lang], b.route.destination[lang])
        return (
            (byDestination ? destination || number : number || destination) ||
            compare(a.route.id, b.route.id) ||
            a.seq - b.seq
        )
    })
}
