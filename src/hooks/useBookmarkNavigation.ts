import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Route, Tab } from '../types/transit'

type Visit = {
    token: number
    route: Route
    stop: string | null
    scrollY: number
}

export function useBookmarkNavigation(
    tab: Tab,
    route: Route | null,
    setTab: (tab: Tab) => void,
    setRoute: (route: Route | null) => void,
    setStop: (stop: string | null) => void,
) {
    const visit = useRef<Visit | null>(null)
    const inDetail = useRef(false)
    const destination = useRef<Tab | null>(null)
    const restore = useRef<number | null>(null)

    function enter(next: Route, stop: string | null) {
        if (tab !== 'saved') return
        if (inDetail.current && visit.current) {
            visit.current.route = next
            visit.current.stop = stop
            return
        }
        const token = performance.timeOrigin + performance.now()
        history.pushState({ bookmarkVisit: token }, '')
        history.scrollRestoration = 'manual'
        visit.current = { token, route: next, stop, scrollY: window.scrollY }
        inDetail.current = true
    }

    function leave(next: Tab) {
        if (!inDetail.current) return false
        if (!destination.current) {
            destination.current = next
            history.back()
        }
        return true
    }

    useEffect(() => {
        function onPop(event: PopStateEvent) {
            const saved = visit.current
            if (!saved) return
            if (event.state?.bookmarkVisit === saved.token) {
                inDetail.current = true
                setTab('saved')
                setRoute(saved.route)
                setStop(saved.stop)
            } else if (inDetail.current) {
                inDetail.current = false
                const next = destination.current ?? 'saved'
                destination.current = null
                restore.current = next === 'saved' ? saved.scrollY : 0
                setTab(next)
                setRoute(null)
                setStop(null)
            }
        }
        window.addEventListener('popstate', onPop)
        return () => window.removeEventListener('popstate', onPop)
    }, [setTab, setRoute, setStop])

    useLayoutEffect(() => {
        if (!route && restore.current !== null) {
            window.scrollTo({ top: restore.current, behavior: 'instant' })
            restore.current = null
        }
    }, [tab, route])

    return { enter, leave }
}
