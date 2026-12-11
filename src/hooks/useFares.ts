import { useEffect, useState } from 'react'
import { loadFares } from '../services/fares/catalog'

export function useFares() {
    const [catalog, setCatalog] = useState<ReturnType<typeof loadFares> | null>(null)
    useEffect(() => {
        let active = true
        let timer: ReturnType<typeof setTimeout>
        import('../services/fares/snapshot.tsv?raw')
            .then(({ default: raw }) => {
                function refreshDay() {
                    if (!active) return
                    const now = Date.now()
                    setCatalog(loadFares(raw, now))
                    timer = setTimeout(refreshDay, 86400000 - ((now + 28800000) % 86400000))
                }
                refreshDay()
            })
            .catch(() => {})
        return () => {
            active = false
            clearTimeout(timer)
        }
    }, [])
    return catalog
}
