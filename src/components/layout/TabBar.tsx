import { GlassNav } from '@zakisheriff/liquid-glass'
import { Bookmark as BookmarkIcon, Navigation, Search, Settings2 } from 'lucide-react'
import { useApp } from '../../app/AppContext'

const tabs = [
    { key: 'saved', icon: BookmarkIcon },
    { key: 'nearby', icon: Navigation },
    { key: 'search', icon: Search },
    { key: 'settings', icon: Settings2 },
] as const

export function TabBar() {
    const { tab, tc, t, navigate } = useApp()
    return (
        <nav
            className="tab-bar"
            aria-label={tc ? '主導覽' : 'Main navigation'}
            onClickCapture={(event) => {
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
