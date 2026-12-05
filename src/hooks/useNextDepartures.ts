import { useEffect, useRef, useState } from 'react'
import { getJointArrivals } from '../services/joint/arrivals'
import type { ArrivalResult, Lang, Route, Stop } from '../types/transit'
import { useOnline } from './useOnline'

export interface Visit {
    route: Route
    seq: number
}

export interface Estimate {
    result?: ArrivalResult
    failed: boolean
}

export function visitKey(visit: Visit) {
    return visit.route.id + ':' + visit.seq
}

export function useNextDepartures(
    visits: Visit[],
    stop: Stop,
    lang: Lang,
    stops: Record<string, Stop>,
    initial?: Map<string, Estimate>,
) {
    const tableRef = useRef<HTMLTableElement>(null)
    const online = useOnline()
    const [now, setNow] = useState(Date.now)
    const [estimates, setEstimates] = useState(() => initial ?? new Map<string, Estimate>())

    useEffect(() => {
        const latest = new Map(initial)
        let active = true
        let visible = false
        let running = false
        let timer: ReturnType<typeof setTimeout> | undefined
        const foreground = () => active && visible && !document.hidden && document.hasFocus()

        async function refresh() {
            if (running || !foreground() || !navigator.onLine) return
            clearTimeout(timer)
            running = true
            setNow(Date.now())
            // Limit simultaneous requests at busy stops and publish each result as it arrives.
            const queue = visits.values()
            async function worker() {
                while (foreground() && navigator.onLine) {
                    const visit = queue.next().value
                    if (!visit) return
                    let result: ArrivalResult | undefined
                    try {
                        result = await getJointArrivals(visit.route, stop, visit.seq, lang, stops)
                    } catch {
                        // Keep the last estimate marked stale until a successful refresh.
                    }
                    if (!active) return
                    setNow(Date.now())
                    latest.set(visitKey(visit), {
                        result: result ?? latest.get(visitKey(visit))?.result,
                        failed: !result,
                    })
                    setEstimates(new Map(latest))
                }
            }
            await Promise.all(Array.from({ length: Math.min(4, visits.length) }, worker))
            running = false
            if (active) timer = setTimeout(refresh, 30000)
        }

        const observer = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting
            if (visible) void refresh()
        })
        if (tableRef.current) observer.observe(tableRef.current)
        const clock = setInterval(() => {
            if (foreground()) setNow(Date.now())
        }, 1000)
        document.addEventListener('visibilitychange', refresh)
        window.addEventListener('focus', refresh)
        window.addEventListener('online', refresh)
        return () => {
            active = false
            observer.disconnect()
            clearInterval(clock)
            clearTimeout(timer)
            document.removeEventListener('visibilitychange', refresh)
            window.removeEventListener('focus', refresh)
            window.removeEventListener('online', refresh)
        }
    }, [visits, stop, lang, stops, initial])

    return { tableRef, estimates, now, online }
}
