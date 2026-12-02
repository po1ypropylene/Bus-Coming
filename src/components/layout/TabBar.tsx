import { type PointerEvent, useRef } from 'react'
import { GlassNav } from '@zakisheriff/liquid-glass'
import { Bookmark as BookmarkIcon, Navigation, Search, Settings2 } from 'lucide-react'
import { useApp } from '../../app/AppContext'

const tabs = [
    { key: 'saved', icon: BookmarkIcon },
    { key: 'nearby', icon: Navigation },
    { key: 'search', icon: Search },
    { key: 'settings', icon: Settings2 },
] as const

function hitsSelectedTab(event: PointerEvent<HTMLElement>) {
    const button = event.currentTarget.querySelector(
        '[role="tablist"] > [role="tab"][aria-selected="true"]',
    )
    if (!button) return false
    const { left, right, top, bottom } = button.getBoundingClientRect()
    return (
        event.clientX >= left &&
        event.clientX < right &&
        event.clientY >= top &&
        event.clientY < bottom
    )
}

export function TabBar() {
    const { tab, tc, t, navigate } = useApp()
    const pressed = useRef<number | null>(null)
    const handledRelease = useRef(false)
    return (
        <nav
            className="tab-bar"
            aria-label={tc ? '主導覽' : 'Main navigation'}
            onPointerDownCapture={(event) => {
                handledRelease.current = false
                pressed.current =
                    event.isPrimary && event.button === 0 && hitsSelectedTab(event)
                        ? event.pointerId
                        : null
            }}
            onPointerCancelCapture={() => {
                pressed.current = null
            }}
            onPointerUpCapture={(event) => {
                const start = pressed.current
                pressed.current = null
                if (start !== event.pointerId || !hitsSelectedTab(event)) return
                // GlassNav commits changed tabs on release and may suppress the subsequent click.
                handledRelease.current = true
                navigate(tab)
            }}
            onClickCapture={(event) => {
                if (handledRelease.current && event.detail !== 0) return
                if (
                    event.target instanceof Element &&
                    event.target.closest('[aria-selected="true"]')
                )
                    navigate(tab)
            }}
        >
            <GlassNav
                aria-label={tc ? '主導覽' : 'Main navigation'}
                items={tabs.map(({ key, icon: Icon }) => ({
                    label: t[key],
                    icon: <Icon size={23} />,
                }))}
                activeIndex={tabs.findIndex((item) => item.key === tab)}
                onChange={(index) => navigate(tabs[index].key)}
            />
        </nav>
    )
}
