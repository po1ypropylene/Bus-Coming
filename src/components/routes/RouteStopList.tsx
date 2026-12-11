import { formatFare, type fareProfile } from '../../services/fares/catalog'
import { Fragment, useLayoutEffect, useRef } from 'react'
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
    profile,
    stops,
}: {
    profile: ReturnType<typeof fareProfile> | null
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
                const sequences = api ? visitSequences(api) : []
                const selected = sequences.find((seq) => `${stop.id}:${seq}` === selectedStop)
                const expanded = selectedStop === key || selected !== undefined
                const show = !!profile && !profile.flat && index < entries.length - 1
                const change = profile?.changes[index]
                const lower = expanded && show ? profile.nextLower(index) : null
                return (
                    <Fragment key={key + ':' + index}>
                        {change && (
                            <div className="fare-divider">
                                {t.fareChanges} {formatFare(change.from)} → {formatFare(change.to)}{' '}
                                {change.from > change.to && '↓'}
                            </div>
                        )}
                        <article
                            ref={expanded ? expandedRow : undefined}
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
                                {show && (
                                    <span
                                        className="stop-fare"
                                        aria-label={
                                            t.fare + ' ' + formatFare(profile.values[index])
                                        }
                                    >
                                        {formatFare(profile.values[index])}
                                    </span>
                                )}
                                <ChevronRight size={18} />
                            </button>
                            {expanded && (
                                <div className="stop-expanded">
                                    {api ? (
                                        <VisitPanel
                                            key={`${api.route.id}:${lang}`}
                                            api={api}
                                            seq={selected ?? api.seq}
                                            stops={stops}
                                            fareLine={
                                                show && (
                                                    <p className="expanded-fare">
                                                        {t.fare} {formatFare(profile.values[index])}
                                                        {lower &&
                                                            ' · ' +
                                                                (lower.ahead === 1
                                                                    ? t.cheaperNext
                                                                    : t.cheaperAhead
                                                                )
                                                                    .replace(
                                                                        '{n}',
                                                                        String(lower.ahead),
                                                                    )
                                                                    .replace(
                                                                        '{fare}',
                                                                        formatFare(lower.fare),
                                                                    )}
                                                    </p>
                                                )
                                            }
                                        />
                                    ) : (
                                        <p className="banner">{t.variantStopUnavailable}</p>
                                    )}
                                </div>
                            )}
                        </article>
                    </Fragment>
                )
            })}
        </div>
    )
}

function VisitPanel({
    api,
    seq,
    stops,
    fareLine,
}: {
    fareLine: React.ReactNode
    api: NonNullable<DisplayStop['api']>
    seq: number
    stops: Record<string, Stop>
}) {
    const { user, bookmark, setSaveItem, lang, t } = useApp()
    const { route, stop, otherSequences } = api
    const sequences = visitSequences(api)
    const saved =
        user.bookmarks.find(
            (b) => b.routeId === route.id && b.stopId === stop.id && b.seq === seq,
        ) ??
        user.bookmarks.find(
            (b) => b.routeId === route.id && b.stopId === stop.id && sequences.includes(b.seq),
        )
    return (
        <>
            <StopArrivals
                fareLine={fareLine}
                route={route}
                knownStops={stops}
                combineVisits={!!otherSequences}
                stop={stop}
                seq={seq}
                lang={lang}
                t={t}
            />
            <button
                className="text-button full"
                onClick={() => (saved ? setSaveItem(saved) : bookmark(route, stop, seq))}
            >
                <BookmarkIcon size={17} fill={saved ? 'currentColor' : 'none'} />
                {saved ? t.savedStop : t.save}
            </button>
        </>
    )
}
