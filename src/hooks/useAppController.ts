import { useBookmarkNavigation } from './useBookmarkNavigation'
import { jointRoutes } from '../services/joint/matching'
import { useAppUpdate } from './useAppUpdate'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useCatalog } from './useCatalog.ts'
import { strings } from '../i18n'
import { type Bookmark, type Route, type Stop, type Tab } from '../types/transit'
import { useBackups } from './useBackups'
import { useNearbyStops } from './useNearbyStops'
import { useOnline } from './useOnline'
import { useRouteSearch } from './useRouteSearch'
import { useTheme } from './useTheme'
import { useUserData } from './useUserData'

export function useAppController() {
    const appUpdate = useAppUpdate()
    const {
        snapshots,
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
    useTheme(user.appearance)
    const [tab, setTab] = useState<Tab>('saved')
    const [selectedRoute, setSelectedRoute] = useState<Route | null>(null)
    const [selectedStop, setSelectedStop] = useState<string | null>(null)
    const bookmarkNavigation = useBookmarkNavigation(
        tab,
        selectedRoute,
        setTab,
        setSelectedRoute,
        setSelectedStop,
    )
    const bookmarkEtaAnchorRef = useRef<{ key: string; top: number } | null>(null)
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

    function navigate(next: Tab) {
        bookmarkEtaAnchorRef.current = null
        if (bookmarkNavigation.leave(next)) return
        setTab(next)
        setSelectedRoute(null)
        setSelectedStop(null)
        window.scrollTo({ top: 0 })
    }

    function openRoute(route: Route, stop?: { id: string; seq: number; etaTop?: number }) {
        setSelectedRoute(route)
        const key = stop ? `${stop.id}:${stop.seq}` : null
        bookmarkNavigation.enter(route, key)
        setSelectedStop(key)
        bookmarkEtaAnchorRef.current =
            key && stop?.etaTop !== undefined ? { key, top: stop.etaTop } : null
        if (!bookmarkEtaAnchorRef.current) window.scrollTo({ top: 0 })
    }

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

    const backups = useBackups(user, updateUser, setNotice, t)
    return {
        appUpdate,
        variantCatalog,
        variantError,
        jointCatalog,
        jointError,
        snapshots,
        progress,
        busy,
        storageError,
        refresh,
        user,
        saveError,
        tab,
        selectedRoute,
        closeRoute: () => {
            bookmarkEtaAnchorRef.current = null
            if (!bookmarkNavigation.leave(tab)) setSelectedRoute(null)
        },
        selectedStop,
        setSelectedStop,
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
        navigate,
        openRoute,
        bookmarkEtaAnchorRef,
        bookmark,
        currentRoute,
        ...search,
        ...nearbyState,
        ...backups,
    }
}
