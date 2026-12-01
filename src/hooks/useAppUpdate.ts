import { useEffect, useRef, useState } from 'react'

export function useAppUpdate() {
    const [status, setStatus] = useState<'idle' | 'checking' | 'current' | 'ready' | 'error'>(
        'idle',
    )
    const applyRef = useRef<() => void>(() => {})
    const checkRef = useRef<() => Promise<void>>(async () => {})

    useEffect(() => {
        if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
        let disposed = false
        let checking = false
        let lastCheck = 0
        let pageController = navigator.serviceWorker.controller
        let registration: ServiceWorkerRegistration | null = null
        let applying: ServiceWorker | null = null
        const cleanups: (() => void)[] = []
        const waitingUpdate = () => registration?.active && registration.waiting
        const controllerReplaced = () =>
            !!pageController &&
            !!navigator.serviceWorker.controller &&
            navigator.serviceWorker.controller !== pageController
        const updateStatus = (next: typeof status) => {
            if (!disposed) setStatus(waitingUpdate() || controllerReplaced() ? 'ready' : next)
        }
        const controllerChanged = () => {
            pageController ??= navigator.serviceWorker.controller
            if (applying && navigator.serviceWorker.controller === applying) {
                applying = null
                window.location.reload()
                return
            }
            updateStatus('current')
        }
        applyRef.current = () => {
            if (applying && applying.state !== 'redundant') return
            const waiting = waitingUpdate()
            if (waiting) {
                applying = waiting
                waiting.postMessage({ type: 'SKIP_WAITING' })
            } else if (controllerReplaced()) {
                window.location.reload()
            } else {
                updateStatus('current')
            }
        }
        navigator.serviceWorker.addEventListener('controllerchange', controllerChanged)
        const registered = navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
        const check = async () => {
            if (checking || document.hidden) return
            checking = true
            lastCheck = Date.now()
            updateStatus('checking')
            try {
                if (!navigator.onLine) throw new Error('Offline')
                const reg = await registered
                await reg.update()
                if (!reg.installing) updateStatus('current')
            } catch {
                updateStatus('error')
            } finally {
                checking = false
            }
        }
        checkRef.current = check
        void registered
            .then((reg) => {
                if (disposed) return
                registration = reg
                const watch = () => {
                    const worker = reg.installing
                    if (!worker) return
                    const changed = () => {
                        if (worker.state === 'installed' || worker.state === 'activated')
                            updateStatus('current')
                        if (worker.state === 'redundant') updateStatus('error')
                    }
                    worker.addEventListener('statechange', changed)
                    cleanups.push(() => worker.removeEventListener('statechange', changed))
                }
                reg.addEventListener('updatefound', watch)
                cleanups.push(() => reg.removeEventListener('updatefound', watch))
                watch()
                if (waitingUpdate()) updateStatus('current')
                else void check()
            })
            .catch(() => updateStatus('error'))
        const resume = () => {
            if (!document.hidden && Date.now() - lastCheck > 60000) void check()
        }
        document.addEventListener('visibilitychange', resume)
        window.addEventListener('pageshow', resume)
        window.addEventListener('online', resume)
        const timer = window.setInterval(resume, 60 * 60 * 1000)
        return () => {
            disposed = true
            applyRef.current = () => {}
            checkRef.current = async () => {}
            cleanups.forEach((cleanup) => cleanup())
            clearInterval(timer)
            navigator.serviceWorker.removeEventListener('controllerchange', controllerChanged)
            document.removeEventListener('visibilitychange', resume)
            window.removeEventListener('pageshow', resume)
            window.removeEventListener('online', resume)
        }
    }, [])

    return {
        status,
        supported: import.meta.env.PROD && 'serviceWorker' in navigator,
        check: () => checkRef.current(),
        applyUpdate: () => applyRef.current(),
    }
}
