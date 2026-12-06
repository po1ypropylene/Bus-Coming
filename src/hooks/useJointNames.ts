import { useEffect, useMemo, useState } from 'react'
import type { Route, RouteDetails, Stop, UserData } from '../types/transit'
import { loadRouteDetails } from '../services/catalog/routeDetails'
import { matchJointStops } from '../services/joint/matching'

// Names are presentation data. Keep the original visit for navigation, storage and ETA requests.
export function useJointNames(
    user: UserData,
    byRoute: Map<string, Route>,
    stops: Record<string, Stop>,
    currentRoute: Route | null,
) {
    const preferred = user.jointOperator ?? 'KMB'
    const [details, setDetails] = useState(new Map<string, RouteDetails>())
    const pairs = useMemo(() => {
        const routes = new Map<string, { kmb: Route; citybus: Route }>()
        const ids = user.bookmarks
            .filter((b) => b.route.provider !== preferred)
            .map((b) => b.routeId)
        if (currentRoute) ids.unshift(currentRoute.id)
        for (const id of ids) {
            const route = byRoute.get(id)
            const partner = route?.jointPartners?.[0]
            if (!route || !partner) continue
            const [kmb, citybus] = route.provider === 'KMB' ? [route, partner] : [partner, route]
            routes.set(kmb.id, { kmb, citybus })
        }
        return [...routes.values()]
    }, [byRoute, currentRoute, user.bookmarks, preferred])

    useEffect(() => {
        // The searchable Citybus index can arrive before the complete snapshot.
        let active = true
        async function load() {
            for (const { citybus } of pairs) {
                if (!active) return
                if (citybus.stops.length) continue
                try {
                    const data = await loadRouteDetails({ ...citybus, jointPartners: undefined })
                    if (active) setDetails((previous) => new Map(previous).set(citybus.id, data))
                } catch {
                    // Keep the original name until the catalogue becomes available.
                }
            }
        }
        void load()
        return () => {
            active = false
        }
    }, [pairs])

    const known = useMemo(
        () =>
            details.size
                ? (Object.assign(
                      {},
                      ...Array.from(details.values(), (detail) => detail.stops),
                      stops,
                  ) as Record<string, Stop>)
                : stops,
        [details, stops],
    )

    const stopName = useMemo(() => {
        const names = new Map<string, Stop['name']>()
        for (const { kmb, citybus } of pairs) {
            const cached = citybus.stops.length ? undefined : details.get(citybus.id)
            const target = cached?.route ?? citybus
            if (!target.stops.length) continue
            for (const { a, b } of matchJointStops(kmb, target, known)) {
                if (preferred === 'CTB') names.set(visitKey(kmb, a.id, a.seq), known[b.id].name)
                else names.set(visitKey(citybus, b.id, b.seq), known[a.id].name)
            }
        }
        return (route: Route, stop: Stop, seq: number) =>
            names.get(visitKey(route, stop.id, seq)) ?? stop.name
    }, [preferred, pairs, known, details])
    return { stopName, jointDetails: details }
}

function visitKey(route: Route, id: string, seq: number) {
    return route.id + ':' + id + ':' + seq
}
