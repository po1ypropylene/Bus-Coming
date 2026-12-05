import { useEffect, useMemo, useState } from 'react'
import type { Route, RouteDetails, Stop } from '../types/transit'
import { loadRouteDetails } from '../services/catalog/routeDetails'
import { jointItinerary } from '../services/joint/matching'

// Preload partner metadata for arrivals while the itinerary is visible.
export function useJointItinerary(
    route: Route,
    primaryStops: Record<string, Stop>,
    downloadedStops: Record<string, Stop>,
) {
    const partner = route.jointPartners?.[0]
    const complete = !!partner?.stops.length && partner.stops.every((s) => downloadedStops[s.id])
    const [loaded, setLoaded] = useState<RouteDetails | null>(null)
    useEffect(() => {
        if (!partner || complete) return
        let active = true
        void loadRouteDetails(partner)
            .then((data) => {
                if (active) setLoaded(data)
            })
            .catch(() => {
                /* Arrival panel reports unavailable partner data and retries. */
            })
        return () => {
            active = false
        }
    }, [partner, complete])
    return useMemo(() => {
        const details = loaded?.id === partner?.id ? loaded : null
        const stops = { ...downloadedStops, ...primaryStops, ...details?.stops }
        return { entries: jointItinerary(route, stops), stops }
    }, [route, primaryStops, downloadedStops, partner, loaded])
}
