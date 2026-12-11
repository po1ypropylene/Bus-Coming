import { useRef } from 'react'
import { saveBookmark } from '../utils/bookmarks'
import { Check, RefreshCw, WifiOff } from 'lucide-react'
import { useApp } from './AppContext.ts'
import { SaveDialog } from '../components/bookmarks/SaveDialog'
import { AppHeader } from '../components/layout/AppHeader'
import { PageHeading } from '../components/layout/PageHeading'
import { TabBar } from '../components/layout/TabBar'
import { NearbyPage } from '../pages/NearbyPage'
import { RouteDetailsPage } from '../pages/RouteDetailsPage'
import { RoutesPage } from '../pages/RoutesPage'
import { SavedPage } from '../pages/SavedPage'
import { SettingsPage } from '../pages/SettingsPage'

export function AppContent() {
    const {
        appUpdate,
        online,
        saveError,
        storageError,
        t,
        currentRoute,
        closeRoute,
        tab,
        busy,
        snapshots,
        saveItem,
        groups,
        setSaveItem,
        user,
        updateUser,
        setNotice,
        notice,
    } = useApp()
    const edgeStart = useRef<{ x: number; y: number; id: number } | null>(null)
    const routeDetail = !!currentRoute && !saveItem
    return (
        <div
            className={`app-shell ${tab === 'search' && !currentRoute ? 'route-search-shell' : ''} ${routeDetail ? 'route-detail' : ''}`}
            onPointerDown={(event) => {
                edgeStart.current =
                    routeDetail &&
                    event.pointerType === 'touch' &&
                    event.isPrimary &&
                    event.clientX <= 24
                        ? { x: event.clientX, y: event.clientY, id: event.pointerId }
                        : null
            }}
            onPointerCancel={() => {
                edgeStart.current = null
            }}
            onPointerUp={(event) => {
                const start = edgeStart.current
                edgeStart.current = null
                if (!routeDetail || !start || start.id !== event.pointerId) return
                const distance = event.clientX - start.x
                if (distance >= 64 && distance > 2 * Math.abs(event.clientY - start.y)) closeRoute()
            }}
        >
            <AppHeader />
            <main id="main">
                {appUpdate.status === 'ready' && (
                    <div className="banner" role="status">
                        <span>{t.updateReady}</span>
                        <button className="text-button" onClick={appUpdate.applyUpdate}>
                            {t.updateReload}
                        </button>
                    </div>
                )}
                {!online && (
                    <div className="banner">
                        <WifiOff size={17} />
                        {t.offline}
                    </div>
                )}
                {(saveError || storageError) && (
                    <div className="banner error" role="alert">
                        {t.storageError}
                    </div>
                )}
                {currentRoute ? (
                    <RouteDetailsPage />
                ) : (
                    <>
                        <PageHeading />
                        {tab === 'saved' && <SavedPage />}
                        {tab === 'search' && <RoutesPage />}
                        {tab === 'nearby' && <NearbyPage />}
                        {tab === 'settings' && <SettingsPage />}
                    </>
                )}
                {busy && snapshots.length > 0 && tab !== 'settings' && (
                    <div className="background-status" role="status">
                        <RefreshCw size={12} className="spin" />
                        {t.downloadingHint}
                    </div>
                )}
            </main>
            <TabBar />
            {saveItem && (
                <SaveDialog
                    key={saveItem.id}
                    item={saveItem}
                    groups={groups}
                    t={t}
                    onClose={() => setSaveItem(null)}
                    onSave={(group, showFare) => {
                        updateUser({
                            ...user,
                            bookmarks: saveBookmark(user.bookmarks, {
                                ...saveItem,
                                group,
                                showFare,
                            }),
                        })
                        setSaveItem(null)
                        setNotice(t.savedStop)
                        void navigator.storage?.persist?.().catch(() => {})
                    }}
                />
            )}
            {notice && (
                <div className="toast" role="status">
                    <Check size={17} />
                    {notice}
                </div>
            )}
        </div>
    )
}
