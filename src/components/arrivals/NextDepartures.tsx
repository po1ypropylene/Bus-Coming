import { GlassButton } from '@zakisheriff/liquid-glass'
import { useEffect, useMemo, useRef } from 'react'
import { ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react'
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
    const { lang, t, stops, tables, setTable, openRoute, returnRow } = useApp()
    const byDestination = tables[table]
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
                    time: next.time,
                    provider: next.provider ?? visit.route.provider,
                    remark: next.remark,
                    destination: next.destination || visit.route.destination[lang],
                    fetchedAt: result.fetchedAt,
                    incomplete: estimate.failed || result.partial,
                },
            ]
        })
        return sortDepartures(distinctDepartures(timed), lang, byDestination)
    }, [visits, estimates, lang, byDestination])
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
            <table className="other-routes" ref={tableRef} aria-label={t.otherRoutes}>
                <thead>
                    <tr>
                        {[false, true].map((destination) => {
                            const selected = destination === byDestination
                            const Icon = selected ? ArrowUp : ArrowUpDown
                            return (
                                <th
                                    key={String(destination)}
                                    scope="col"
                                    aria-sort={selected ? 'ascending' : undefined}
                                >
                                    <GlassButton
                                        type="button"
                                        variant={selected ? 'tinted-filled' : 'glass'}
                                        tint={selected ? 'var(--accent)' : undefined}
                                        aria-pressed={selected}
                                        onClick={() => setTable(table, destination)}
                                    >
                                        {destination ? t.destination : t.routeColumn}
                                        <Icon size={14} aria-hidden="true" />
                                    </GlassButton>
                                </th>
                            )
                        })}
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
                                    ].join(' ')}
                                >
                                    <RouteBadge route={row.route} />
                                </button>
                            </th>
                            <td>{row.destination}</td>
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
