import { useRouteNavigation } from './useRouteNavigation'
import { useJointNames } from './useJointNames'
import { jointRoutes } from '../services/joint/matching'
import { useAppUpdate } from './useAppUpdate'
import { useEffect, useMemo, useState } from 'react'
import { useCatalog } from './useCatalog.ts'
import { strings } from '../i18n'
import { type Bookmark, type Route, type Stop } from '../types/transit'
import { useBackups } from './useBackups'
import { useNearbyStops } from './useNearbyStops'
import { useOnline } from './useOnline'
import { useRouteSearch } from './useRouteSearch'
import { useTheme } from './useTheme'
import { useUserData } from './useUserData'

import { useFares } from './useFares'

export function useAppController() {
    const appUpdate = useAppUpdate()
    const {
        fareError,
        snapshots,
        fareCache,
        catalogs,
        variantCatalog,
        variantError,
        jointCatalog,
        jointError,
        progress,
        busy,
        storageError,
        refresh,
    } = useCatalog()
    const { user, saveError, updateUser } = useUserData()
    const fareCatalog = useFares(fareCache)
    useTheme(user.appearance)
    const navigation = useRouteNavigation()
    const { tab, selectedRoute } = navigation
    const [saveItem, setSaveItem] = useState<Bookmark | null>(null)
    const [activeGroup, setActiveGroup] = useState('')
    const [notice, setNotice] = useState('')
    const online = useOnline()
    const lang = user.language,
        t = strings[lang],
        tc = lang === 'tc'
    const rawRoutes = useMemo(
        () =>
            [
                ...snapshots.flatMap((s) => s.routes),
                ...catalogs
                    .filter((c) => !snapshots.some((s) => s.provider === c.provider))
                    .flatMap((c) => c.routes),
            ].sort(
                (a, b) =>
                    a.number.localeCompare(b.number, 'en', { numeric: true }) ||
                    a.provider.localeCompare(b.provider),
            ),
        [snapshots, catalogs],
    )
    const stops = useMemo(
        () => Object.assign({}, ...snapshots.map((s) => s.stops)) as Record<string, Stop>,
        [snapshots],
    )
    const { routes, byRoute } = useMemo(
        () => jointRoutes(rawRoutes, jointCatalog, stops),
        [rawRoutes, jointCatalog, stops],
    )
    const search = useRouteSearch(routes, snapshots)
    const nearbyState = useNearbyStops(stops)
    const groups = [...new Set(user.bookmarks.map((b) => b.group).filter(Boolean))]
    const currentRoute = selectedRoute ? (byRoute.get(selectedRoute.id) ?? selectedRoute) : null
    useEffect(() => {
        document.documentElement.lang = lang === 'tc' ? 'zh-Hant' : 'en'
        const page = currentRoute
            ? `${currentRoute.number} · ${t.toward} ${currentRoute.destination[lang]}`
            : t[tab]
        document.title = `${page} | ${t.brand}`
    }, [lang, t, tab, currentRoute])
    useEffect(() => {
        if (!notice) return
        const timer = setTimeout(() => setNotice(''), 5000)
        return () => clearTimeout(timer)
    }, [notice])

    function bookmark(route: Route, stop: Stop, seq: number) {
        const id = `${route.id}:${stop.id}:${seq}`
        setSaveItem(
            user.bookmarks.find((b) => b.id === id) ?? {
                id,
                routeId: route.id,
                stopId: stop.id,
                seq,
                route: { ...route, jointPartners: undefined },
                stop,
                group: '',
            },
        )
    }

    const jointNames = useJointNames(user, byRoute, stops, currentRoute)
    const backups = useBackups(user, updateUser, setNotice, t)
    return {
        appUpdate,
        fareCatalog,
        fares: user.showFares === false ? null : fareCatalog,
        variantCatalog,
        variantError,
        jointCatalog,
        jointError,
        fareError,
        snapshots,
        progress,
        busy,
        storageError,
        refresh,
        user,
        saveError,
        ...navigation,
        saveItem,
        setSaveItem,
        activeGroup: groups.includes(activeGroup) ? activeGroup : '',
        setActiveGroup,
        notice,
        setNotice,
        online,
        lang,
        t,
        tc,
        routes,
        stops,
        byRoute,
        groups,
        updateUser,
        bookmark,
        ...jointNames,
        currentRoute,
        ...search,
        ...nearbyState,
        ...backups,
    }
}
