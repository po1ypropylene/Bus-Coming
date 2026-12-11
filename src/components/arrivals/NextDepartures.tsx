import { compareFare, formatFare, minimumFare, isTerminal } from '../../services/fares/catalog'
import type { TableSort } from '../../hooks/useRouteNavigation'
import { GlassButton } from '@zakisheriff/liquid-glass'
import { useEffect, useMemo, useRef } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react'
import { useApp } from '../../app/AppContext'
import { useNextDepartures, visitKey, type Visit } from '../../hooks/useNextDepartures'
import type { Stop } from '../../types/transit'
import { arrivalCountdown, upcomingArrivals } from '../../utils/arrivals'
import { distinctDepartures, sortDepartures } from '../../utils/otherVisits'
import { RouteBadge } from '../routes/RouteBadge'

export function NextDepartures({
    table,
    visits,
    stop,
}: {
    table: string
    visits: Visit[]
    stop: Stop
}) {
    const { lang, t, stops, fares, tables, setTable, openRoute, returnRow } = useApp()
    const sort = !fares && tables[table]?.startsWith('fare') ? 'route' : (tables[table] ?? 'route')
    const fareSort = sort.startsWith('fare')
    const descending = sort.endsWith('Desc')
    const anchor = returnRow?.table === table && returnRow.lang === lang ? returnRow : null
    const { tableRef, estimates, now, online } = useNextDepartures(
        visits,
        stop,
        lang,
        stops,
        anchor?.estimates,
    )
    const rows = useMemo(() => {
        const timed = visits.flatMap((visit) => {
            const estimate = estimates.get(visitKey(visit))
            const result = estimate?.result
            if (!result) return []
            const next = upcomingArrivals(result.arrivals)[0]
            if (next?.time == null) return []
            return [
                {
                    ...visit,
                    fare: fares?.get(visit.route, visit.seq) ?? null,
                    time: next.time,
                    provider: next.provider ?? visit.route.provider,
                    remark: next.remark,
                    destination: next.destination || visit.route.destination[lang],
                    fetchedAt: result.fetchedAt,
                    incomplete: estimate.failed || result.partial,
                },
            ]
        })
        const sorted = sortDepartures(
            distinctDepartures(timed),
            lang,
            sort.startsWith('destination'),
        )
        if (fareSort)
            return sorted.sort((a, b) =>
                compareFare(minimumFare(a.fare), minimumFare(b.fare), descending),
            )
        return descending ? sorted.reverse() : sorted
    }, [visits, estimates, lang, sort, fares, fareSort, descending])
    const cheapest = Math.min(...rows.flatMap((row) => minimumFare(row.fare) ?? []))
    const loading = visits.some((visit) => !estimates.has(visitKey(visit)))
    // Restore the tapped row from the previous estimates while fresh requests run.
    const returningRow = useRef<HTMLTableRowElement>(null)
    useEffect(() => {
        const row = returningRow.current
        if (!anchor || !row) return
        row.querySelector('button')?.focus({ preventScroll: true })
        window.scrollBy({ top: row.getBoundingClientRect().top - anchor.top, behavior: 'instant' })
    }, [anchor])
    const failed = visits.some((visit) => estimates.get(visitKey(visit))?.failed)
    const status = !online
        ? t.offlineLabel
        : loading
          ? t.loadingEta
          : failed
            ? t.unavailable
            : !rows.length
              ? t.noEta
              : ''
    return (
        <>
            <table
                className={fares ? 'other-routes with-fares' : 'other-routes'}
                ref={tableRef}
                aria-label={t.otherRoutes}
            >
                <thead>
                    <tr>
                        {(['route', 'destination', ...(fares ? ['fare'] : [])] as const).map(
                            (column) => {
                                const selected = sort.startsWith(column)
                                const Icon = selected
                                    ? descending
                                        ? ArrowDown
                                        : ArrowUp
                                    : ArrowUpDown
                                return (
                                    <th
                                        key={column}
                                        scope="col"
                                        aria-sort={
                                            selected
                                                ? descending
                                                    ? 'descending'
                                                    : 'ascending'
                                                : undefined
                                        }
                                    >
                                        <GlassButton
                                            type="button"
                                            variant={selected ? 'tinted-filled' : 'glass'}
                                            tint={selected ? 'var(--accent)' : undefined}
                                            aria-pressed={selected}
                                            onClick={() =>
                                                setTable(
                                                    table,
                                                    (column +
                                                        (selected && !descending
                                                            ? 'Desc'
                                                            : '')) as TableSort,
                                                )
                                            }
                                        >
                                            {column === 'fare'
                                                ? t.fare
                                                : column === 'destination'
                                                  ? t.destination
                                                  : t.routeColumn}
                                            <Icon size={14} aria-hidden="true" />
                                        </GlassButton>
                                    </th>
                                )
                            },
                        )}
                        <th scope="col">{t.nextEta}</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr
                            key={visitKey(row)}
                            ref={anchor?.row === visitKey(row) ? returningRow : undefined}
                            onClick={(event) => {
                                openRoute(
                                    row.route,
                                    { id: stop.id, seq: row.seq },
                                    {
                                        table,
                                        lang,
                                        estimates,
                                        row: visitKey(row),
                                        top: event.currentTarget.getBoundingClientRect().top,
                                    },
                                )
                            }}
                        >
                            <th scope="row">
                                <button
                                    type="button"
                                    aria-label={[
                                        row.route.number,
                                        t.toward,
                                        row.destination,
                                        '·',
                                        t.stop,
                                        row.seq,
                                        ...(fares
                                            ? [
                                                  isTerminal(row.route, row.seq)
                                                      ? ''
                                                      : t.fare + ' ' + formatFare(row.fare),
                                                  t.nextEta,
                                                  arrivalCountdown(row.time, now, t),
                                                  row.time - now > 60000 ? t.min : '',
                                              ]
                                            : []),
                                    ].join(' ')}
                                >
                                    <RouteBadge route={row.route} />
                                </button>
                            </th>
                            <td title={row.destination}>{row.destination}</td>
                            {fares && (
                                <td className="comparison-fare">
                                    {!isTerminal(row.route, row.seq) && (
                                        <>
                                            {formatFare(row.fare)}
                                            {fares.pattern(row.route).holiday && (
                                                <small>{t.holidayFare}</small>
                                            )}
                                            {fareSort && typeof row.fare === 'number' && (
                                                <small>
                                                    {row.fare === cheapest
                                                        ? t.cheapest
                                                        : '+' + formatFare(row.fare - cheapest)}
                                                </small>
                                            )}
                                        </>
                                    )}
                                </td>
                            )}
                            <td>
                                <strong>{arrivalCountdown(row.time, now, t)}</strong>
                                {row.time - now > 60000 && ' ' + t.min}
                                <ChevronRight size={15} aria-hidden="true" />
                                {(!online || row.incomplete || now - row.fetchedAt > 90000) && (
                                    <small>{t.stale}</small>
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            {status && (
                <p className="muted-text" role="status">
                    {status}
                </p>
            )}
        </>
    )
}
