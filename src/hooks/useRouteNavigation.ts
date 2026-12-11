import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { Estimate } from './useNextDepartures'
import type { Lang, Route, Tab } from '../types/transit'

export type TableSort =
    'route' | 'routeDesc' | 'destination' | 'destinationDesc' | 'fare' | 'fareDesc'
interface Page {
    depth: number
    tab: Tab
    route: Route | null
    stop: string | null
    variant: string | null
    tables: Record<string, TableSort>
    previousRoute: string | null
}

interface RowAnchor {
    table: string
    row: string
    top: number
    lang: Lang
    estimates: Map<string, Estimate>
}

interface Entry {
    page: Page
    scrollY: number
    anchor?: RowAnchor
}

function root(tab: Tab): Page {
    return {
        depth: 0,
        tab,
        route: null,
        stop: null,
        variant: null,
        tables: {},
        previousRoute: null,
    }
}

export function useRouteNavigation() {
    const [page, setPage] = useState(() => root('saved'))
    const entries = useRef<Entry[]>([])
    const session = useRef(0)
    const destination = useRef<Tab | null>(null)
    const pending = useRef(false)
    const restore = useRef<number | null>(null)
    const [returnRow, setReturnRow] = useState<RowAnchor | null>(null)
    const etaAnchorRef = useRef<{ key: string; top?: number } | null>(null)

    // Only the session and depth belong in browser history. Route catalogues stay in memory.
    function openRoute(
        route: Route,
        stop?: { id: string; seq: number; etaTop?: number },
        anchor?: RowAnchor,
    ) {
        const key = stop ? stop.id + ':' + stop.seq : null
        const switchingDirection = !!page.route && !stop
        const next = {
            ...root(page.tab),
            route,
            stop: key,
            variant: anchor ? 'operator' : null,
            depth: switchingDirection ? page.depth : page.depth + 1,
            previousRoute: switchingDirection ? page.previousRoute : (page.route?.number ?? null),
        }
        if (!switchingDirection) {
            if (!page.depth) {
                session.current = performance.timeOrigin + performance.now()
                history.scrollRestoration = 'manual'
                history.replaceState({ routeSession: session.current, depth: 0 }, '')
            }
            entries.current.length = page.depth
            entries.current.push({ page, scrollY: window.scrollY, anchor })
            history.pushState({ routeSession: session.current, depth: next.depth }, '')
        }
        setReturnRow(null)
        etaAnchorRef.current = key ? { key, top: stop?.etaTop } : null
        if (!key) window.scrollTo({ top: 0 })
        setPage(next)
    }

    function back(tab?: Tab) {
        if (pending.current || !page.depth) return
        pending.current = true
        destination.current = tab ?? null
        history.go(tab ? -page.depth : -1)
    }

    function navigate(tab: Tab) {
        if (page.depth) return back(tab)
        if (page.tab !== tab) {
            setReturnRow(null)
            setPage(root(tab))
        }
        window.scrollTo({ top: 0 })
    }

    const onPop = useEffectEvent((event: PopStateEvent) => {
        if (event.state?.routeSession !== session.current) return
        const entry = entries.current[event.state.depth]
        if (!entry) return
        entries.current[page.depth] = {
            page,
            scrollY: window.scrollY,
            anchor: entries.current[page.depth]?.anchor,
        }
        const tab = destination.current
        destination.current = null
        pending.current = false
        const switchingTabs = tab && tab !== entry.page.tab
        etaAnchorRef.current = null
        setReturnRow(
            switchingTabs || event.state.depth > page.depth ? null : (entry.anchor ?? null),
        )
        restore.current = switchingTabs ? 0 : entry.scrollY
        setPage(switchingTabs ? root(tab) : entry.page)
    })
    useEffect(() => {
        const pop = (event: PopStateEvent) => onPop(event)
        window.addEventListener('popstate', pop)
        return () => window.removeEventListener('popstate', pop)
    }, [])
    useLayoutEffect(() => {
        if (restore.current === null) return
        window.scrollTo({ top: restore.current, behavior: 'instant' })
        restore.current = null
    }, [page])

    return {
        routeDepth: page.depth,
        tab: page.tab,
        selectedRoute: page.route,
        selectedStop: page.stop,
        previousRoute: page.previousRoute,
        manualVariant: page.variant,
        setManualVariant: (variant: string | null) =>
            setPage((current) => ({ ...current, variant })),
        setSelectedStop: (stop: string | null) => {
            setReturnRow(null)
            setPage((current) => ({ ...current, stop, tables: {} }))
        },
        tables: page.tables,
        setTable: (id: string, byDestination: TableSort | undefined) => {
            if (byDestination === undefined && returnRow?.table === id) setReturnRow(null)
            setPage((current) => {
                const tables = { ...current.tables }
                if (byDestination === undefined) delete tables[id]
                else tables[id] = byDestination
                return { ...current, tables }
            })
        },
        etaAnchorRef,
        returnRow,
        openRoute,
        navigate,
        closeRoute: () => back(),
    }
}
