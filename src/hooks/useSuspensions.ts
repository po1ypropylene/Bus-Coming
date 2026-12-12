import { useCallback, useSyncExternalStore } from 'react'
import { suspensionFor, boundaries } from '../services/notices'
import type { Route } from '../types/transit'

function phase() {
    const now = Date.now()
    return boundaries.findLast((time) => time <= now) ?? 0
}

function subscribe(update: () => void) {
    let timer: ReturnType<typeof setTimeout>
    function check() {
        clearTimeout(timer)
        update()
        const next = boundaries.find((time) => time > phase())
        if (next) timer = setTimeout(check, Math.min(2147483647, Math.max(0, next - Date.now())))
    }
    check()
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => {
        clearTimeout(timer)
        document.removeEventListener('visibilitychange', check)
        window.removeEventListener('focus', check)
    }
}

export function useSuspensions() {
    const since = useSyncExternalStore(subscribe, phase)
    return useCallback((route: Route, id: string) => suspensionFor(route, id, since), [since])
}
