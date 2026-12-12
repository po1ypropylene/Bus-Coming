import type { Route } from '../../types/transit'

// Citybus notice E202601564a03 limits the hospital open day shuttle to 5 Dec 2026.
// Match the endpoints too, since route numbers can be reused.
export function isExpired(route: Route) {
    if (route.provider !== 'CTB' || route.number !== '50K') return false
    const ends = [route.origin.en, route.destination.en]
    return ends.includes('Tuen Mun Station') && ends.includes('Castle Peak Hospital')
}
