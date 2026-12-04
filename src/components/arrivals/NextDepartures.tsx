import { GlassButton } from '@zakisheriff/liquid-glass'
import { useMemo, useState } from 'react'
import { ArrowUp, ArrowUpDown } from 'lucide-react'
import { useApp } from '../../app/AppContext'
import { useNextDepartures, type Visit } from '../../hooks/useNextDepartures'
import type { Stop } from '../../types/transit'
import { arrivalCountdown, upcomingArrivals } from '../../utils/arrivals'
import { sortDepartures } from '../../utils/otherVisits'
import { RouteBadge } from '../routes/RouteBadge'

export function NextDepartures({ visits, stop }: { visits: Visit[]; stop: Stop }) {
    const { lang, t, stops } = useApp()
    const [byDestination, setByDestination] = useState(false)
    const { tableRef, estimates, now, online } = useNextDepartures(visits, stop, lang, stops)
    const rows = useMemo(() => {
        const timed = visits.flatMap((visit) => {
            const estimate = estimates.get(visit)
            const result = estimate?.result
            if (!result) return []
            const next = upcomingArrivals(result.arrivals)[0]
            if (next?.time == null) return []
            return [
                {
                    ...visit,
                    time: next.time,
                    destination: next.destination || visit.route.destination[lang],
                    fetchedAt: result.fetchedAt,
                    incomplete: estimate.failed || result.partial,
                },
            ]
        })
        return sortDepartures(timed, lang, byDestination)
    }, [visits, estimates, lang, byDestination])
    const loading = visits.some((visit) => !estimates.has(visit))
    const failed = visits.some((visit) => estimates.get(visit)?.failed)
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
                                        onClick={() => setByDestination(destination)}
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
                        <tr key={row.route.id + ':' + row.seq}>
                            <th scope="row">
                                <RouteBadge route={row.route} />
                            </th>
                            <td>{row.destination}</td>
                            <td>
                                <strong>{arrivalCountdown(row.time, now, t)}</strong>
                                {row.time - now > 60000 && ' ' + t.min}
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
