import { useLayoutEffect, useRef } from 'react'
import { Bookmark as BookmarkIcon, ChevronRight } from 'lucide-react'
import { useApp } from '../../app/AppContext'
import { StopArrivals } from '../arrivals/ArrivalPanel'
import type { Route, Stop } from '../../types/transit'

export interface DisplayStop {
    key: string
    stop: Stop
    api?: { route: Route; stop: Stop; seq: number }
}

export function RouteStopList({
    entries,
    stops,
}: {
    entries: DisplayStop[]
    stops: Record<string, Stop>
}) {
    const { etaAnchorRef, selectedStop, setSelectedStop, user, stopName, bookmark, lang, tc, t } =
        useApp()
    const expandedRow = useRef<HTMLElement>(null)
    useLayoutEffect(() => {
        const anchor = etaAnchorRef.current
        const panel = expandedRow.current?.querySelector('.arrival-panel')
        if (anchor && anchor.key === selectedStop && panel) {
            if (anchor.top === undefined) {
                expandedRow.current
                    ?.querySelector<HTMLButtonElement>('.stop-main')
                    ?.focus({ preventScroll: true })
                // Keep the route heading visible when the selected visit already fits above the tabs.
                window.scrollTo({ top: 0, behavior: 'instant' })
                const tabs =
                    document.querySelector('.tab-bar')?.getBoundingClientRect().top ??
                    window.innerHeight
                if ((expandedRow.current ?? panel).getBoundingClientRect().bottom > tabs) {
                    expandedRow.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
                }
            } else {
                window.scrollBy({
                    top: panel.getBoundingClientRect().top - anchor.top,
                    behavior: 'instant',
                })
            }
            etaAnchorRef.current = null
        }
    })
    return (
        <div className="stop-list">
            {entries.map(({ key, stop, api }, index) => {
                const name = api ? stopName(api.route, api.stop, api.seq) : stop.name
                const expanded = selectedStop === key
                const saved =
                    api &&
                    user.bookmarks.some(
                        (b) =>
                            b.routeId === api.route.id &&
                            b.stopId === api.stop.id &&
                            b.seq === api.seq,
                    )
                return (
                    <article
                        ref={expanded ? expandedRow : undefined}
                        key={`${key}:${index}`}
                        className={`stop-row ${expanded ? 'expanded' : ''}`}
                    >
                        <button
                            className="stop-main"
                            onClick={() => setSelectedStop(expanded ? null : key)}
                            aria-expanded={expanded}
                        >
                            <span className="stop-sequence">{index + 1}</span>
                            <span>
                                <strong>{name[lang]}</strong>
                                <small>{name[tc ? 'en' : 'tc']}</small>
                            </span>
                            <ChevronRight size={18} />
                        </button>
                        {expanded && (
                            <div className="stop-expanded">
                                {api ? (
                                    <>
                                        <StopArrivals
                                            key={`${api.route.id}:${key}:${lang}`}
                                            route={api.route}
                                            knownStops={stops}
                                            stop={api.stop}
                                            seq={api.seq}
                                            lang={lang}
                                            t={t}
                                        />
                                        <button
                                            className="text-button full"
                                            onClick={() => bookmark(api.route, api.stop, api.seq)}
                                        >
                                            <BookmarkIcon
                                                size={17}
                                                fill={saved ? 'currentColor' : 'none'}
                                            />
                                            {saved ? t.savedStop : t.save}
                                        </button>
                                    </>
                                ) : (
                                    <p className="banner">{t.variantStopUnavailable}</p>
                                )}
                            </div>
                        )}
                    </article>
                )
            })}
        </div>
    )
}
