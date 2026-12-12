import { useEffect, useState } from 'react'
import { loadFares } from '../services/fares/catalog'
import { activeEdition, type FareCache } from '../services/fares/download'

export function useFares(cache?: FareCache) {
    const [bundled, setBundled] = useState('')
    const [catalog, setCatalog] = useState<ReturnType<typeof loadFares> | null>(null)
    useEffect(() => {
        void import('../services/fares/snapshot.tsv?raw')
            .then(({ default: raw }) => setBundled(raw))
            .catch(() => {})
    }, [])
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>
        function refreshDay() {
            clearTimeout(timer)
            const now = Date.now()
            const remote = cache && activeEdition(cache, now)?.raw
            const raw = remote && remote.slice(0, 10) >= bundled.slice(0, 10) ? remote : bundled
            if (raw) setCatalog(loadFares(raw, now))
            const midnight = 86400000 - ((now + 28800000) % 86400000)
            const next =
                cache && cache.latest.effectiveFrom > now
                    ? cache.latest.effectiveFrom - now
                    : midnight
            timer = setTimeout(refreshDay, Math.min(midnight, next))
        }
        refreshDay()
        document.addEventListener('visibilitychange', refreshDay)
        return () => {
            clearTimeout(timer)
            document.removeEventListener('visibilitychange', refreshDay)
        }
    }, [bundled, cache])
    return catalog
}
