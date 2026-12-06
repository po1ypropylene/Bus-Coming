import { useMemo } from 'react'
import { useApp } from '../app/AppContext'
import type { Route, Stop } from '../types/transit'
import { jointItinerary } from '../services/joint/matching'

export function useJointItinerary(
    route: Route,
    primaryStops: Record<string, Stop>,
    downloadedStops: Record<string, Stop>,
) {
    const { jointDetails } = useApp()
    const partner = route.jointPartners?.[0]
    const details = partner && jointDetails.get(partner.id)
    return useMemo(() => {
        const stops = { ...details?.stops, ...downloadedStops, ...primaryStops }
        return { entries: jointItinerary(route, stops), stops }
    }, [route, primaryStops, downloadedStops, details])
}
