import { SuspensionMessage } from '../routes/RouteNotices'
import { useSuspensions } from '../../hooks/useSuspensions'
import { formatFare, type Fare } from '../../services/fares/catalog'
import { GlassButton } from '@zakisheriff/liquid-glass'
import { NextDepartures } from './NextDepartures'
import { oppositeRoute } from '../../utils/routeDirection'
import { routeVariantOptions } from '../../services/variants/matching'
import { otherVisits } from '../../utils/otherVisits'
import { arrivalAge, arrivalCountdown } from '../../utils/arrivals'
import { useId, useMemo, useState } from 'react'
import { useApp } from '../../app/AppContext'
import type { Copy } from '../../i18n'
import { company } from '../../i18n'
import { ChevronDown, ChevronUp, RefreshCw } from 'lucide-react'
import { useArrivals } from '../../hooks/useArrivals'
import type { Lang, Route, Stop } from '../../types/transit'

interface PanelProps {
    route: Route
    stop: Stop
    seq: number
    lang: Lang
    t: Copy
    operatorFares?: Partial<Record<Route['provider'], Fare>>
    combineVisits?: boolean
    knownStops?: Record<string, Stop>
}

export function StopArrivals(props: PanelProps) {
    const { snapshots, byRoute, tables, setTable, stops, variantCatalog, jointCatalog } = useApp()
    const { route, stop, seq, t } = props
    // Saved cards have an operator visit but no selected timetable pattern.
    const combineVisits = useMemo(() => {
        if (props.combineVisits !== undefined) return props.combineVisits
        if (
            route.provider !== 'CTB' ||
            !variantCatalog ||
            route.stops.filter((visit) => visit.id === stop.id).length < 2
        )
            return false
        const reverse = oppositeRoute(route, byRoute.values())
        const options = routeVariantOptions(
            route,
            reverse ? [route, reverse] : [route],
            stops,
            variantCatalog,
            jointCatalog?.numbers,
        )
        return options.some(({ entries }) =>
            entries.some(
                ({ api }) =>
                    api?.route.id === route.id && api.stop.id === stop.id && !!api.otherSequences,
            ),
        )
    }, [props.combineVisits, route, stop.id, byRoute, stops, variantCatalog, jointCatalog])
    const table = route.id + ':' + stop.id + ':' + seq
    const expanded = tables[table] !== undefined
    const snapshot = snapshots.find((item) => item.provider === stop.provider)
    const suspended = useSuspensions()
    const notice = suspended(route, stop.id)
    const visits = useMemo(
        () =>
            otherVisits(
                snapshot?.stopRoutes[stop.id] ?? [],
                byRoute,
                route.id,
                seq,
                combineVisits,
            ).filter((visit) => !suspended(visit.route, stop.id)),
        [snapshot, stop.id, byRoute, route.id, seq, combineVisits, suspended],
    )
    const Chevron = expanded ? ChevronUp : ChevronDown
    return (
        <>
            {notice ? (
                <SuspensionMessage notice={notice} />
            ) : (
                <ArrivalPanel {...props} combineVisits={combineVisits} />
            )}
            {(!snapshot || visits.length > 0) && (
                <GlassButton
                    type="button"
                    className="other-routes-toggle"
                    aria-expanded={expanded}
                    onClick={() => setTable(table, expanded ? undefined : 'route')}
                >
                    {t.otherRoutes} <Chevron size={16} />
                </GlassButton>
            )}
            {expanded && !snapshot && <p className="muted-text">{t.otherRoutesPending}</p>}
            {expanded && visits.length > 0 && (
                <NextDepartures table={table} visits={visits} stop={stop} />
            )}
        </>
    )
}

function ArrivalPanel({
    route,
    stop,
    seq,
    lang,
    t,
    knownStops,
    combineVisits,
    operatorFares,
}: PanelProps) {
    const { stops } = useApp()
    const availableStops = useMemo(
        () => (knownStops ? { ...stops, ...knownStops } : stops),
        [stops, knownStops],
    )
    const { panelRef, result, failed, loading, fetching, online, now, stale, arrivals, refresh } =
        useArrivals(route, stop, seq, lang, availableStops, combineVisits)
    const destinationRegionId = useId()
    const [destinationVisibility, setDestinationVisibility] = useState<boolean | null>(null)
    const departures = arrivals.filter((a) => a.time !== null)
    const hasDestinations = departures.some((a) => a.destination)
    const showDestinations =
        destinationVisibility ??
        new Set(departures.map((a) => a.destination).filter(Boolean)).size > 1
    return (
        <div ref={panelRef} className={`arrival-panel ${stale ? 'stale' : ''}`}>
            {hasDestinations && (
                <button
                    type="button"
                    className="arrival-destination-toggle"
                    aria-label={showDestinations ? t.hideDestinations : t.showDestinations}
                    aria-expanded={showDestinations}
                    aria-controls={destinationRegionId}
                    onClick={() => setDestinationVisibility(!showDestinations)}
                />
            )}
            <div className="arrival-top">
                <span>
                    <i className={`live-dot ${stale ? 'muted' : !result ? 'waiting' : ''}`} />
                    {!online ? t.offlineLabel : stale ? t.stale : t.eta}
                </span>
                <button
                    className="icon-button"
                    aria-label={t.refresh}
                    onClick={refresh}
                    disabled={fetching || !online}
                    aria-busy={fetching}
                >
                    <RefreshCw size={16} className={fetching ? 'spin' : undefined} />
                </button>
            </div>
            <div
                id={destinationRegionId}
                className="arrival-times"
                aria-busy={loading}
                role="region"
                aria-label={t.eta}
            >
                {loading ? (
                    <div className="arrival-skeleton" role="status" aria-label={t.loadingEta}>
                        {[0, 1, 2].map((row) => (
                            <div key={row} />
                        ))}
                    </div>
                ) : arrivals.length ? (
                    arrivals.map((a, i) => (
                        <div className="arrival-time" key={`${a.time}-${i}`}>
                            <div className="arrival-countdown">
                                <strong
                                    className={
                                        a.time !== null && a.time - now <= 60000
                                            ? 'arrival-due'
                                            : undefined
                                    }
                                >
                                    {arrivalCountdown(a.time, now, t)}
                                </strong>
                                {a.time !== null && a.time - now > 60000 && <span>{t.min}</span>}
                                {a.time !== null && (
                                    <small className="arrival-clock">
                                        {new Date(a.time).toLocaleTimeString(
                                            lang === 'tc' ? 'zh-HK' : 'en-GB',
                                            {
                                                hour: '2-digit',
                                                minute: '2-digit',
                                                hour12: false,
                                                timeZone: 'Asia/Hong_Kong',
                                            },
                                        )}
                                    </small>
                                )}
                            </div>
                            <div className="arrival-description">
                                {showDestinations && a.destination && (
                                    <small className="arrival-destination">
                                        {t.toward} {a.destination}
                                    </small>
                                )}
                                {a.provider && <small>{company(a.provider, lang === 'tc')}</small>}
                                {a.provider && operatorFares?.[a.provider] != null && (
                                    <small>
                                        {t.fare} {formatFare(operatorFares[a.provider]!)}
                                    </small>
                                )}
                                {a.remark && <small className="arrival-remark">{a.remark}</small>}
                            </div>
                        </div>
                    ))
                ) : (
                    <p className="muted-text">
                        {!online ? t.offline : failed ? t.unavailable : t.noEta}
                    </p>
                )}
                {failed && arrivals.length > 0 && (
                    <p className="muted-text" role="status">
                        {t.unavailable}
                    </p>
                )}
                {result?.partial && (
                    <p className="muted-text" role="status">
                        {t.partialEta}
                    </p>
                )}
            </div>
            <div className="arrival-foot">
                {result && <span>{arrivalAge(result.fetchedAt, now, t)}</span>}
                {failed && online && (
                    <button className="text-button" onClick={refresh} disabled={fetching}>
                        {t.retryEta}
                    </button>
                )}
            </div>
            {route.provider === 'NLB' && <small className="muted-text">{t.nlbEstimate}</small>}
        </div>
    )
}
