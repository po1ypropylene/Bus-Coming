import { useLayoutEffect } from 'react'
import type { Appearance } from '../types/transit'

export function useTheme(mode: Appearance = 'auto') {
    useLayoutEffect(() => {
        const root = document.documentElement
        const appearance = window.matchMedia('(prefers-color-scheme: dark)')
        const updateChrome = () => {
            root.dataset.theme = mode === 'auto' ? (appearance.matches ? 'dark' : 'light') : mode
            document
                .querySelector('meta[name="theme-color"]')
                ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim())
        }
        updateChrome()
        appearance.addEventListener('change', updateChrome)
        return () => appearance.removeEventListener('change', updateChrome)
    }, [mode])
}
