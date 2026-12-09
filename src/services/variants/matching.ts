import type { Route, Stop } from '../../types/transit'
import { distance, isCitybusStop } from '../../utils/transit'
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

type Visit = NonNullable<VariantEntry['api']>

// The two Citybus directions can overlap for several stops. Sequence 1 alone
// does not locate the turnaround (e.g. 27). For a shared stretch require a
// shorter timetable ending at the turn with the very same approach.
function circularVisits(
    variant: RouteVariant,
    catalog: VariantCatalog,
    mapped: { candidates: Visit[] }[],
) {
    const result = new Map<number, Visit>()
    if (variant.stops[0] !== variant.stops.at(-1)) return result
    const termini = new Set(
        catalog.variants
            .filter(
                (v) =>
                    v.number === variant.number &&
                    v.stops.length < variant.stops.length &&
                    v.stops.every((id, i) => id === variant.stops[i]),
            )
            .map((v) => v.stops.length - 1),
    )
    let start = -1
    for (const [end, entry] of mapped.entries()) {
        if (entry.candidates.length !== 1) continue
        const previous = start
        start = end
        if (previous < 0 || end === previous + 1) continue
        const before = mapped[previous].candidates[0]
        const after = entry.candidates[0]
        if (before.route.bound === after.route.bound) continue
        const turns = [...termini].filter((i) => i > previous && i < end)
        const turn = end === previous + 2 ? previous + 1 : turns.length === 1 ? turns[0] : undefined
        if (turn === undefined) continue
        const leg: Visit[] = []
        let arrivingSeq = before.seq
        for (let i = previous + 1; i < end; i++) {
            const { candidates } = mapped[i]
            const arriving = candidates.filter(
                (v) => v.route.id === before.route.id && v.seq > arrivingSeq,
            )
            const departing = candidates.filter((v) => v.route.id === after.route.id)
            if (!arriving.length || departing.length !== 1 || (i < turn && arriving.length !== 1))
                break
            const visit = departing[0]
            if (visit.seq !== i - previous || visit.seq >= after.seq) break
            arrivingSeq = arriving[0].seq
            leg.push(i < turn ? arriving[0] : visit)
        }
        if (leg.length === end - previous - 1)
            leg.forEach((visit, i) => result.set(previous + i + 1, visit))
    }
    return result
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
    const available = [...ids]
        .map((id) => (stops[id]?.id === id ? stops[id] : undefined))
        .filter((s): s is Stop => !!s && isCitybusStop(s) && !s.metadataMissing)
    const mapped = variant.stops.map((id) => {
        const stop = catalog.stops[id]
        const en = normalize(stop.name.en)
        const tc = normalize(stop.name.tc)
        const matches = available
            .map((s) => ({ stop: s, meters: distance(stop, s) }))
            .filter(({ meters }) => meters <= 80)
            .map((match) => ({
                ...match,
                names:
                    Number(!!en && normalize(match.stop.name.en) === en) +
                    Number(!!tc && normalize(match.stop.name.tc) === tc),
            }))
            .filter(({ meters, names }) => meters <= 15 || names > 0)
            .sort((a, b) => a.meters - b.meters)
        // A TD pin can sit beside a differently named platform (27 at
        // Braemar Hill Mansions). Prefer a unique bilingual match nearby.
        const named = matches.filter((m) => m.names === 2)
        const match =
            named.length === 1
                ? named[0].stop
                : matches.length &&
                    (matches.length === 1 || matches[1].meters - matches[0].meters > 10)
                  ? matches[0].stop
                  : null
        const candidates = match
            ? family.flatMap((route) =>
                  route.stops
                      .filter((visit) => visit.id === match.id)
                      .map(({ seq }) => ({ route, stop: match, seq })),
              )
            : []
        return { stop, candidates, matches }
    })
    const circular = circularVisits(variant, catalog, mapped)
    const entries: VariantEntry[] = mapped.map(({ stop, candidates }, index) => {
        if (circular.has(index)) return { stop, api: circular.get(index) }
        let api = candidates.length === 1 ? candidates[0] : undefined
        const before = mapped.slice(0, index).findLast((e) => e.candidates.length === 1)
            ?.candidates[0]
        const after = mapped.slice(index + 1).find((e) => e.candidates.length === 1)?.candidates[0]
        // Citybus can publish several sequences for one timetable stop (720 at
        // Statue Square). Require direction evidence on both sides. Predictions
        // can use either sequence for the same timetable stop.
        if (new Set(candidates.map((visit) => visit.route.id)).size < candidates.length) {
            if (
                !before ||
                mapped.some(
                    (entry, i) =>
                        i !== index && entry.candidates[0]?.stop.id === candidates[0].stop.id,
                )
            )
                return { stop }
            const visits = candidates.filter((visit) => visit.route.id === before.route.id)
            // A terminating pattern can end at consecutive duplicate final
            // sequences (720P). Never combine a separate earlier visit.
            if (
                index === mapped.length - 1 &&
                visits.length > 1 &&
                visits.every(
                    (v, i) =>
                        v.seq > before.seq &&
                        v.seq === before.route.stops.at(i - visits.length)?.seq,
                )
            )
                return {
                    stop,
                    api: { ...visits[0], otherSequences: visits.slice(1).map((v) => v.seq) },
                }
            if (!after || before.route.id !== after.route.id) return { stop }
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
    // Opposite platforms can be closer than the coordinate tolerance. Fill
    // a single gap only when both neighbours identify the exact intervening
    // sequence and its name agrees with the nearby timetable stop.
    return entries.map((entry, index) => {
        if (entry.api || mapped[index].candidates.length > 1) return entry
        const before = entries[index - 1]?.api
        const after = entries[index + 1]?.api
        if (!before || !after || before.route.id !== after.route.id || after.seq !== before.seq + 2)
            return entry
        const route = before.route
        const visit = route.stops.find((v) => v.seq === before.seq + 1)
        if (!visit || route.stops.filter((v) => v.id === visit.id).length !== 1) return entry
        if (
            mapped[index].matches.some(
                (m) => m.stop.id !== visit.id && route.stops.some((v) => v.id === m.stop.id),
            )
        )
            return entry
        const stop = mapped[index].matches.find((m) => m.stop.id === visit.id && m.names > 0)?.stop
        if (!stop) return entry
        return { stop: entry.stop, api: { route, stop, seq: visit.seq } }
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
