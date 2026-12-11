import { fareProfile, formatFare } from '../services/fares/catalog'
import { visitSequences } from '../services/variants/matching'
import { GlassButton } from '@zakisheriff/liquid-glass'
import { RouteStickyHeader } from '../components/routes/RouteStickyHeader'
import { isCitybusStop } from '../utils/transit'
import { oppositeRoute } from '../utils/routeDirection'
import { ArrowLeft, ArrowRightLeft } from 'lucide-react'
import { useApp } from '../app/AppContext'
import { useMemo } from 'react'
import { RouteStopList, type DisplayStop } from '../components/routes/RouteStopList'
import { VariantPicker } from '../components/routes/VariantPicker'
import { useRouteVariants } from '../hooks/useRouteVariants'
import { RouteBadge } from '../components/routes/RouteBadge'
import { useJointItinerary } from '../hooks/useJointItinerary'
import { useRouteDetails } from '../hooks/useRouteDetails'
import { routeCompany } from '../i18n'
import type { Route } from '../types/transit'

export function RouteDetailsPage() {
    const { currentRoute: selectedRoute, routeDepth } = useApp()
    if (!selectedRoute) return null
    return <RouteDetails key={routeDepth + ':' + selectedRoute.id} route={selectedRoute} />
}

function RouteDetails({ route }: { route: Route }) {
    const {
        closeRoute,
        fares,
        previousRoute,
        manualVariant,
        setManualVariant,
        byRoute,
        openRoute,
        t,
        tc,
        lang,
        tab,
        selectedStop,
        stops: downloadedStops,
        variantCatalog,
        jointCatalog,
    } = useApp()
    const {
        route: currentRoute,
        stops,
        loading,
        error,
        retry,
    } = useRouteDetails(route, downloadedStops)
    const backLabel = previousRoute ? t.backTo + ' ' + previousRoute : t[tab]
    const reverse = oppositeRoute(route, byRoute.values())
    const otherDetails = useRouteDetails(reverse ?? route, downloadedStops)
    const family = useMemo(
        () => (reverse ? [currentRoute, otherDetails.route] : [currentRoute]),
        [currentRoute, otherDetails.route, reverse],
    )
    const knownStops = useMemo(
        () => ({ ...downloadedStops, ...stops, ...otherDetails.stops }),
        [downloadedStops, stops, otherDetails.stops],
    )
    const variants = useRouteVariants(
        currentRoute,
        family,
        knownStops,
        variantCatalog,
        selectedStop,
        manualVariant,
        setManualVariant,
        jointCatalog?.numbers,
    )
    const itinerary = useJointItinerary(currentRoute, stops, downloadedStops)
    const displayStops: DisplayStop[] = useMemo(
        () =>
            variants.selected
                ? variants.selected.entries.map(({ stop, api }, index) => ({
                      key: api ? `${api.stop.id}:${api.seq}` : `TD:${stop.id}:${index}`,
                      stop: api?.stop ?? {
                          ...stop,
                          id: `TD:${stop.id}`,
                          code: stop.id,
                          provider: 'CTB',
                      },
                      api,
                  }))
                : itinerary.entries.flatMap(({ id, seq, route: stopRoute }) =>
                      itinerary.stops[id] &&
                      (stopRoute.provider !== 'CTB' ||
                          (itinerary.stops[id].id === id && isCitybusStop(itinerary.stops[id])))
                          ? [
                                {
                                    key: `${id}:${seq}`,
                                    stop: itinerary.stops[id],
                                    api: { route: stopRoute, stop: itinerary.stops[id], seq },
                                },
                            ]
                          : [],
                  ),
        [variants.selected, itinerary],
    )
    const profile = useMemo(() => {
        if (!fares) return null
        if (variants.selected) {
            const { number, stops } = variants.selected.variant
            const values = fares.timetable(number, stops)
            if (values) return fareProfile(values)
        }
        return fareProfile(
            displayStops.map(({ api }, i) => {
                if (!api || i === displayStops.length - 1) return null
                const value = fares.get(api.route, api.seq)
                return visitSequences(api).every(
                    (seq) => formatFare(fares.get(api.route, seq)) === formatFare(value),
                )
                    ? value
                    : null
            }),
        )
    }, [displayStops, fares, variants.selected])
    const label = displayStops.some(({ api }) => api && fares?.pattern(api.route).holiday)
        ? t.holidayFare
        : t.fare
    const first = variants.selected?.entries[0]
    const last = variants.selected?.entries.at(-1)
    const origin = first ? (first.api?.stop.name ?? first.stop.name) : currentRoute.origin
    const destination = last ? (last.api?.stop.name ?? last.stop.name) : currentRoute.destination
    return (
        <>
            <GlassButton
                className="back-button"
                aria-label={backLabel}
                icon={<ArrowLeft size={18} />}
                onClick={closeRoute}
            />
            <section className="route-heading">
                <RouteBadge route={currentRoute} />
                <div className="route-heading-copy">
                    <p className="eyebrow">{routeCompany(currentRoute, tc)}</p>
                    <h1>
                        {t.toward} {destination[lang]}
                    </h1>
                    <p>
                        {t.from} {origin[lang]}
                    </p>
                    {profile && displayStops.length > 0 && (
                        <>
                            <p className="fare-summary">
                                {label} {formatFare(profile.min)}
                                {profile.flat
                                    ? ' (' + t.fareFlat + ')'
                                    : profile.max !== profile.min
                                      ? ' – ' + formatFare(profile.max)
                                      : ''}
                            </p>
                            <small>{t.boardingNote}</small>
                        </>
                    )}
                </div>
                {reverse && (
                    <GlassButton
                        className="direction-switch"
                        icon={<ArrowRightLeft size={18} />}
                        onClick={() => openRoute(reverse)}
                        aria-label={`${t.flipDirection}: ${reverse.destination[lang]}`}
                        title={`${t.flipDirection}: ${reverse.destination[lang]}`}
                    />
                )}
            </section>
            <RouteStickyHeader title={`${currentRoute.number} · ${destination[lang]}`}>
                <button className="icon-button" aria-label={backLabel} onClick={closeRoute}>
                    <ArrowLeft size={18} />
                </button>
            </RouteStickyHeader>
            {currentRoute.provider === 'CTB' && <VariantPicker state={variants} />}
            <div className="section-heading">
                <h2>{t.routeStops}</h2>
                <span>
                    {displayStops.length} {t.stops}
                </span>
            </div>
            {loading && (
                <p className="banner" role="status">
                    {t.routeLoading}
                </p>
            )}
            {error && (
                <div className="banner error" role="alert">
                    <span>{t.routeLoadError}</span>
                    <button className="text-button" onClick={retry}>
                        {t.retryRoute}
                    </button>
                </div>
            )}
            {!loading && !error && !currentRoute.stops.length && (
                <p className="banner">{t.noDirectionStops}</p>
            )}
            <RouteStopList
                profile={profile}
                entries={displayStops}
                stops={variants.selected ? knownStops : itinerary.stops}
            />
            <p className="footnote">{t.minuteRefresh}</p>
        </>
    )
}
