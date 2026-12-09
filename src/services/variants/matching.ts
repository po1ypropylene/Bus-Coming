import type { Route, Stop } from '../../types/transit'
import { distance } from '../../utils/transit'
import type { RouteVariant, TimetableStop, VariantCatalog } from './types'

export interface VariantEntry {
    stop: TimetableStop
    api?: { route: Route; stop: Stop; seq: number; otherSequences?: number[] }
}

export function visitSequences(api: NonNullable<VariantEntry['api']>) {
    return [api.seq, ...(api.otherSequences ?? [])]
}

function normalize(value: string) {
    return value
        .toUpperCase()
        .replace(/<BR\s*\/?\s*>/g, '')
        .replace(/[^A-Z0-9\u3400-\u9fff]/g, '')
}

// TD and operator IDs are independent. Only unique, close physical stops can be
// paired. Preserve the complete operator route, direction and sequence for ETAs.
export function variantEntries(
    variant: RouteVariant,
    catalog: VariantCatalog,
    routes: Route[],
    stops: Record<string, Stop>,
): VariantEntry[] {
    const family = routes.filter((r) => r.provider === 'CTB' && r.number === variant.number)
    const ids = new Set(family.flatMap((r) => r.stops.map((s) => s.id)))
    const available = [...ids].map((id) => stops[id]).filter((s) => s && !s.metadataMissing)
    const mapped = variant.stops.map((id) => {
        const stop = catalog.stops[id]
        const matches = available
            .map((s) => ({ stop: s, meters: distance(stop, s) }))
            .filter(
                ({ stop: s, meters }) =>
                    meters <= 15 ||
                    (meters <= 80 &&
                        (normalize(s.name.en) === normalize(stop.name.en) ||
                            normalize(s.name.tc) === normalize(stop.name.tc))),
            )
            .sort((a, b) => a.meters - b.meters)
        const match =
            matches.length && (matches.length === 1 || matches[1].meters - matches[0].meters > 10)
                ? matches[0].stop
                : null
        const candidates = match
            ? family.flatMap((route) =>
                  route.stops
                      .filter((visit) => visit.id === match.id)
                      .map(({ seq }) => ({ route, stop: match, seq })),
              )
            : []
        return { stop, candidates }
    })
    return mapped.map(({ stop, candidates }, index) => {
        let api = candidates.length === 1 ? candidates[0] : undefined
        const before = mapped.slice(0, index).findLast((e) => e.candidates.length === 1)
            ?.candidates[0]
        const after = mapped.slice(index + 1).find((e) => e.candidates.length === 1)?.candidates[0]
        // Citybus can publish several sequences for one timetable stop (720 at
        // Statue Square). Require direction evidence on both sides. Predictions
        // can use either sequence, so keep each visit separately selectable.
        if (new Set(candidates.map((visit) => visit.route.id)).size < candidates.length) {
            if (
                !before ||
                !after ||
                before.route.id !== after.route.id ||
                mapped.some(
                    (entry, i) =>
                        i !== index && entry.candidates[0]?.stop.id === candidates[0].stop.id,
                )
            )
                return { stop }
            const visits = candidates.filter((visit) => visit.route.id === before.route.id)
            const ordered = visits.find((visit) => before.seq < visit.seq && visit.seq < after.seq)
            if (!ordered || visits.length < 2) return { stop }
            return {
                stop,
                api: {
                    ...ordered,
                    otherSequences: visits.filter((v) => v !== ordered).map((v) => v.seq),
                },
            }
        }
        if (candidates.length > 1) {
            // Shared termini need ordered evidence from a neighbouring unique
            // visit, never a guess from TD's route bound or the selected direction.
            const ordered = candidates.filter(
                (c) =>
                    (before?.route.id === c.route.id && before.seq < c.seq) ||
                    (after?.route.id === c.route.id && after.seq > c.seq),
            )
            if (ordered.length === 1) api = ordered[0]
        }
        if (
            api &&
            ((before &&
                after &&
                before.route.id === after.route.id &&
                api.route.id !== before.route.id) ||
                (before?.route.id === api.route.id && before.seq >= api.seq) ||
                (after?.route.id === api.route.id && after.seq <= api.seq))
        )
            api = undefined
        return { stop, api }
    })
}

export function matchesDirection(entries: VariantEntry[], route: Route) {
    const links = entries.filter((e) => e.api?.route.id === route.id).map((e) => e.api!.seq)
    if (links.length < 3) return false
    // A circular pattern can include both directions; each must have ordered
    // evidence of its own. Shared route numbers or endpoint names are insufficient.
    return links.slice(1).filter((seq, i) => seq > links[i]).length >= (links.length - 1) * 0.75
}

export function routeVariantOptions(
    route: Route,
    family: Route[],
    stops: Record<string, Stop>,
    catalog: VariantCatalog | null,
    jointNumbers: readonly string[] = [],
) {
    // Use the operator itinerary for joint routes even while pairing is pending.
    if (
        route.provider !== 'CTB' ||
        route.jointPartners?.length ||
        jointNumbers.includes(route.number) ||
        !catalog
    )
        return []
    const patterns = new Map<string, { variant: RouteVariant; entries: VariantEntry[] }>()
    for (const variant of catalog.variants
        .filter((v) => v.number === route.number)
        .sort((a, b) => a.id.localeCompare(b.id))) {
        const entries = variantEntries(variant, catalog, family, stops)
        if (!matchesDirection(entries, route)) continue
        // Different TD records/calendars for an identical path do not create a
        // routing choice. Merge their schedules without changing the saved data.
        const key = variant.stops.join(',')
        const previous = patterns.get(key)
        if (previous) previous.variant.departures.push(...variant.departures)
        else
            patterns.set(key, {
                variant: { ...variant, departures: [...variant.departures] },
                entries,
            })
    }
    const options = [...patterns.values()]
    // A timetable's ordinary pattern must never replace the original screen when
    // there is no alternative. This also preserves operator names and sequences.
    return options.length > 1 ? options : []
}
