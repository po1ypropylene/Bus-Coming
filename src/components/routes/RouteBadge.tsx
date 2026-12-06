import { useApp } from '../../app/AppContext'
import { type Route } from '../../types/transit'

export function RouteBadge({ route }: { route: Route }) {
    const { byRoute, user } = useApp()
    const provider = byRoute.get(route.id)?.jointPartners?.length
        ? (user.jointOperator ?? 'KMB')
        : route.provider
    return <span className={`route-badge ${provider.toLowerCase()}`}>{route.number}</span>
}
