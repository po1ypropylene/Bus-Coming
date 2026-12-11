import { APPEARANCES } from '../types/transit'
import { validGlass } from './glass'
import type { Arrival, Bookmark, Route, Snapshot, Stop, UserData } from '../types/transit'
import { DEFAULT_THEME, THEMES } from '../types/transit'

export const routeLetters = (routes: Route[]) =>
    [...new Set(routes.flatMap((r) => r.number.toUpperCase().match(/[A-Z]/g) ?? []))].sort()

export function isCitybusStop(stop: Stop) {
    return stop.provider === 'CTB' && stop.id === `CTB:${stop.code}`
}

export function distance(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
    const rad = (n: number) => (n * Math.PI) / 180
    const x =
        Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
        Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
    return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
}

export function makeSnapshot(
    provider: Snapshot['provider'],
    routes: Route[],
    stops: Record<string, Stop>,
): Snapshot {
    const stopRoutes: Snapshot['stopRoutes'] = {}
    for (const route of routes) {
        const sequences = new Set<number>()
        for (const stop of route.stops) {
            if (!stop || !Number.isSafeInteger(stop.seq) || stop.seq < 1 || sequences.has(stop.seq))
                throw new Error('Invalid stop sequence')
            sequences.add(stop.seq)
        }
        route.stops.sort((a, b) => a.seq - b.seq)
        for (const stop of route.stops) {
            if (!stops[stop.id]) throw new Error(`Missing stop ${stop.id}`)
            ;(stopRoutes[stop.id] ??= []).push({ routeId: route.id, seq: stop.seq })
        }
    }
    return {
        provider,
        updatedAt: Date.now(),
        routes: routes.filter((r) => r.stops.length > 0),
        stops,
        stopRoutes,
    }
}

export function hkTime(value: string) {
    const normalized = value.replace(' ', 'T')
    const time = Date.parse(
        /(?:Z|[+-]\d{2}:?\d{2})$/.test(normalized) ? normalized : `${normalized}+08:00`,
    )
    return Number.isFinite(time) ? time : null
}

export function selectArrivals(
    rows: Record<string, unknown>[],
    route: Route,
    seq: number,
    lang: 'en' | 'tc',
): Arrival[] {
    return rows
        .filter(
            (row) =>
                row.dir === route.bound &&
                Number(row.seq) === seq &&
                (row.service_type == null || String(row.service_type) === route.service),
        )
        .map((row) => ({
            time: row.eta ? hkTime(String(row.eta)) : null,
            remark: String(row[`rmk_${lang}`] || ''),
            destination: String(row[`dest_${lang}`] || '').trim() || undefined,
        }))
}

// Citybus ETA sequences may continue across directions (N8P inbound is offset by 11).
// A unique stop is unambiguous without sequence; repeated visits still require it.
export function selectCitybusArrivals(
    rows: Record<string, unknown>[],
    route: Route,
    stopCode: string,
    sequence: number | number[],
    lang: 'en' | 'tc',
): Arrival[] {
    const sequences = typeof sequence === 'number' ? [sequence] : sequence
    const visits = route.stops.filter((stop) => stop.id === `CTB:${stopCode}`)
    const uniqueVisit = visits.length === 1 && visits[0].seq === sequences[0]
    const seen = new Map<string, number>()
    return rows
        .filter(
            (row) =>
                row.dir === route.bound &&
                (row.co == null || row.co === 'CTB') &&
                (row.route == null || row.route === route.number) &&
                (row.stop == null || row.stop === stopCode) &&
                (uniqueVisit || sequences.includes(Number(row.seq))),
        )
        .filter((row) => {
            if (sequences.length === 1) return true
            // Suppress the same prediction echoed under another sequence.
            const key = JSON.stringify([row.eta, row.dest_en, row.dest_tc, row.rmk_en, row.rmk_tc])
            const previous = seen.get(key)
            if (previous !== undefined && previous !== Number(row.seq)) return false
            seen.set(key, Number(row.seq))
            return true
        })
        .map((row) => ({
            time: row.eta ? hkTime(String(row.eta)) : null,
            remark: String(row[`rmk_${lang}`] || ''),
            destination: String(row[`dest_${lang}`] || '').trim() || undefined,
        }))
}

export function validateUserData(input: unknown): UserData {
    if (!input || typeof input !== 'object') throw new Error('Invalid backup')
    const data = input as UserData
    if (
        data.version !== 1 ||
        (data.showFares !== undefined && typeof data.showFares !== 'boolean') ||
        (data.jointOperator !== undefined &&
            data.jointOperator !== 'KMB' &&
            data.jointOperator !== 'CTB') ||
        (data.appearance !== undefined && !APPEARANCES.includes(data.appearance)) ||
        (data.glass !== undefined && !validGlass(data.glass)) ||
        (data.theme !== undefined && !THEMES.includes(data.theme)) ||
        !['en', 'tc'].includes(data.language) ||
        !Array.isArray(data.bookmarks) ||
        data.bookmarks.length > 1000
    )
        throw new Error('Invalid backup')
    const ids = new Set<string>()
    for (const b of data.bookmarks) {
        if (
            !b ||
            (b.showFare !== undefined && typeof b.showFare !== 'boolean') ||
            typeof b.id !== 'string' ||
            ids.has(b.id) ||
            typeof b.group !== 'string' ||
            b.group.length > 80 ||
            !Number.isSafeInteger(b.seq) ||
            b.seq < 1 ||
            !b.route ||
            !b.stop ||
            typeof b.routeId !== 'string' ||
            !b.routeId ||
            b.routeId !== b.route.id ||
            b.stopId !== b.stop.id ||
            !['KMB', 'CTB', 'NLB'].includes(b.route.provider) ||
            b.route.provider !== b.stop.provider ||
            !['O', 'I'].includes(b.route.bound) ||
            typeof b.route.number !== 'string' ||
            !/^[A-Z0-9-]+$/.test(b.route.number) ||
            typeof b.route.service !== 'string' ||
            !/^[0-9]+$/.test(b.route.service) ||
            typeof b.stop.code !== 'string' ||
            !/^[A-Z0-9]+$/.test(b.stop.code) ||
            b.stop.id !== `${b.stop.provider}:${b.stop.code}` ||
            !Number.isFinite(b.stop.lat) ||
            Math.abs(b.stop.lat) > 90 ||
            !Number.isFinite(b.stop.lng) ||
            Math.abs(b.stop.lng) > 180 ||
            (b.stop.metadataMissing !== undefined && typeof b.stop.metadataMissing !== 'boolean') ||
            !Array.isArray(b.route.stops)
        )
            throw new Error('Invalid bookmark')
        for (const text of [b.route.origin, b.route.destination, b.stop.name])
            if (!text || typeof text.en !== 'string' || typeof text.tc !== 'string')
                throw new Error('Invalid name')
        const sequences = new Set<number>()
        for (const link of b.route.stops) {
            if (
                !link ||
                typeof link.id !== 'string' ||
                !link.id.startsWith(`${b.route.provider}:`) ||
                !/^[A-Z0-9]+$/.test(link.id.slice(4)) ||
                !Number.isSafeInteger(link.seq) ||
                link.seq < 1 ||
                sequences.has(link.seq)
            )
                throw new Error('Invalid route stop')
            sequences.add(link.seq)
        }
        ids.add(b.id)
    }
    return {
        ...data,
        theme: data.theme ?? DEFAULT_THEME,
        // Membership comes from the current TD catalogue, never from a backup.
        bookmarks: data.bookmarks.map((bookmark) => {
            const route = { ...bookmark.route }
            delete route.jointPartners
            return { ...bookmark, route }
        }),
    }
}

export function resolveBookmark(bookmark: Bookmark, snapshots: Snapshot[]) {
    const snapshot = snapshots.find((s) => s.provider === bookmark.route.provider)
    if (!snapshot) return { route: bookmark.route, stop: bookmark.stop, available: true }
    const route = snapshot.routes.find((r) => r.id === bookmark.routeId)
    return {
        route: route ?? bookmark.route,
        stop: snapshot.stops[bookmark.stopId] ?? bookmark.stop,
        available: !!route?.stops.some((s) => s.id === bookmark.stopId && s.seq === bookmark.seq),
    }
}
