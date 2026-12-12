import { useEffect, useState } from 'react'
import { useApp } from '../../app/AppContext'
import { fetchNotices, noticeRoute, type suspensionFor, type Notice } from '../../services/notices'
import type { Route } from '../../types/transit'

export function RouteNotices({ route }: { route: Route }) {
    const { t } = useApp()
    const [open, setOpen] = useState(false)
    const kmb = noticeRoute(route)
    if (!kmb) return null
    return (
        <details className="route-notices" onToggle={(event) => setOpen(event.currentTarget.open)}>
            <summary>{t.routeNotices}</summary>
            {open && <NoticeList key={kmb.id} route={kmb} />}
        </details>
    )
}

function NoticeList({ route }: { route: Route }) {
    const { lang, t } = useApp()
    const { number, bound } = route
    const [items, setItems] = useState<Notice[] | null>()
    useEffect(() => {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 10000)
        let active = true
        fetchNotices({ number, bound }, controller.signal)
            .catch(() => null)
            .then((result) => {
                if (active) setItems(result)
            })
            .finally(() => clearTimeout(timer))
        return () => {
            active = false
            clearTimeout(timer)
            controller.abort()
        }
    }, [number, bound])
    if (!items?.length)
        return (
            <p role="status">
                {items === undefined
                    ? t.loadingNotices
                    : items === null
                      ? t.noticeError
                      : t.noNotices}
            </p>
        )
    return (
        <>
            {items.map((item) => (
                <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer">
                    {item.title[lang]}
                </a>
            ))}
        </>
    )
}

export function SuspensionMessage({
    notice,
}: {
    notice: NonNullable<ReturnType<typeof suspensionFor>>
}) {
    const { t } = useApp()
    return (
        <div className="arrival-panel suspension">
            <strong>{t.suspended}</strong>
            <p>{t[notice.message]}</p>
            <a href={notice.url} target="_blank" rel="noopener noreferrer">
                {t.sourceNotice} (PDF)
            </a>
        </div>
    )
}
