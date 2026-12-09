import { useLayoutEffect, useRef } from 'react'
import { Bookmark as BookmarkIcon, ChevronRight } from 'lucide-react'
import { useApp } from '../../app/AppContext'
import { StopArrivals } from '../arrivals/ArrivalPanel'
import type { Stop } from '../../types/transit'
import { visitSequences, type VariantEntry } from '../../services/variants/matching'

export interface DisplayStop {
    key: string
    stop: Stop
    api?: VariantEntry['api']
}

export function RouteStopList({
    entries,
    stops,
}: {
    entries: DisplayStop[]
    stops: Record<string, Stop>
}) {
    const { etaAnchorRef, selectedStop, setSelectedStop, stopName, lang, tc, t } = useApp()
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
                const sequences = api ? visitSequences(api).sort((a, b) => a - b) : []
                const selected = sequences.find((seq) => `${stop.id}:${seq}` === selectedStop)
                const expanded = selectedStop === key || selected !== undefined
                const displayed =
                    selected === undefined
                        ? sequences
                        : [selected, ...sequences.filter((seq) => seq !== selected)]
                const openKey = sequences.length > 1 ? `${stop.id}:${sequences[0]}` : key
                return (
                    <article
                        ref={expanded ? expandedRow : undefined}
                        key={`${key}:${index}`}
                        className={`stop-row ${expanded ? 'expanded' : ''}`}
                    >
                        <button
                            className="stop-main"
                            onClick={() => setSelectedStop(expanded ? null : openKey)}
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
                                    displayed.map((seq) => (
                                        <VisitPanel
                                            key={`${api.route.id}:${seq}:${lang}`}
                                            api={api}
                                            seq={seq}
                                            stops={stops}
                                        />
                                    ))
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

function VisitPanel({
    api,
    seq,
    stops,
}: {
    api: NonNullable<DisplayStop['api']>
    seq: number
    stops: Record<string, Stop>
}) {
    const { user, bookmark, lang, t } = useApp()
    const { route, stop, otherSequences } = api
    const saved = user.bookmarks.some(
        (b) => b.routeId === route.id && b.stopId === stop.id && b.seq === seq,
    )
    return (
        <div className="stop-visit">
            {otherSequences && (
                <strong>
                    {t.citybusSequence} {seq}
                </strong>
            )}
            <StopArrivals
                route={route}
                knownStops={stops}
                stop={stop}
                seq={seq}
                lang={lang}
                t={t}
            />
            <button className="text-button full" onClick={() => bookmark(route, stop, seq)}>
                <BookmarkIcon size={17} fill={saved ? 'currentColor' : 'none'} />
                {saved ? t.savedStop : t.save}
            </button>
        </div>
    )
}
