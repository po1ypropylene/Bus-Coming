import { requestJson } from '../http'
import { publicationDue } from '../catalog/schedule'
import { db } from '../../storage/catalogDb'
import { type CatalogEvent, WEEK } from '../../types/transit'
import { fetchVerifiedBytes, validateManifest } from '../catalog/citybusSnapshot'

export interface FareEdition {
    raw: string
    effectiveFrom: number
}

export interface FareCache {
    latest: FareEdition
    previous?: FareEdition
    hash: string
    updatedAt: number
}

const key = 'fare-editions-v1'

const datePattern = /^\d{4}-\d{2}-\d{2}$/

export function validateEdition(input: unknown): FareEdition {
    const edition = input as FareEdition
    if (
        !Number.isSafeInteger(edition?.effectiveFrom) ||
        edition.effectiveFrom <= 0 ||
        typeof edition.raw !== 'string'
    )
        throw new Error('Invalid fare edition')
    const [date, holidays, ...rows] = edition.raw.trimEnd().split('\n')
    if (
        !datePattern.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        !/^\d{8}(,\d{8})*$/.test(holidays)
    )
        throw new Error('Invalid fare dates')
    const providers = new Set<string>()
    const seen = new Set<string>()
    for (const row of rows) {
        const [id, stops, ...tables] = row.split('\t')
        const provider = id.split(':')[0]
        const identity = id + '\t' + stops
        if (
            !/^(?:(?:KMB|CTB):[A-Z0-9-]+:[OI]:\d+|NLB:\d+|TD:[A-Z0-9-]+)$/.test(id) ||
            !stops ||
            !/^[A-Za-z0-9]+(,[A-Za-z0-9]+)+$/.test(stops) ||
            seen.has(identity) ||
            tables.length !== (provider === 'NLB' ? 2 : 1)
        )
            throw new Error('Invalid fare itinerary')
        seen.add(identity)
        providers.add(provider)
        const length = stops.split(',').length
        for (const table of tables) {
            let last = 0
            for (const pair of table.split(',')) {
                const match = /^(\d+):(\?|\d+(?:\.\d+)?(?:~\d+(?:\.\d+)?)?)$/.exec(pair)
                if (!match) throw new Error('Invalid fare section')
                const seq = Number(match[1])
                const [low, high] = match[2].split('~').map(Number)
                if (
                    seq <= last ||
                    (!last && seq !== 1) ||
                    seq >= length ||
                    low > 500 ||
                    high > 500 ||
                    high < low
                )
                    throw new Error('Invalid fare value')
                last = seq
            }
        }
    }
    if (providers.size !== 4) throw new Error('Incomplete fare edition')
    return edition
}

export function activeEdition(cache: FareCache, now: number) {
    return cache.latest.effectiveFrom <= now ? cache.latest : cache.previous
}

export async function downloadFares(force: boolean, emit: (event: CatalogEvent) => void) {
    const base = import.meta.env.VITE_CITYBUS_CATALOG_URL
    if (!base) return
    const url = new URL('fares/manifest.json', new URL(base, location.href)).href
    const database = await db()
    try {
        const record = await database.get('responses', key)
        const cached = record?.data as FareCache | undefined
        const now = Date.now()
        if (cached) emit({ type: 'fares', cache: cached })
        if (!force && cached && !publicationDue(cached.updatedAt, 6, now)) return
        const manifest = validateManifest(await requestJson(url, { timeout: 10000 }))
        if (now - manifest.updatedAt >= WEEK || (cached && manifest.updatedAt < cached.updatedAt))
            throw new Error('Outdated fare publication')
        const latest =
            cached?.hash === manifest.sha256
                ? cached.latest
                : validateEdition(
                      JSON.parse(new TextDecoder().decode(await fetchVerifiedBytes(url, manifest))),
                  )
        if (cached && latest.raw.slice(0, 10) < cached.latest.raw.slice(0, 10))
            throw new Error('Older fare source')
        const cache: FareCache = {
            hash: manifest.sha256,
            updatedAt: manifest.updatedAt,
            latest,
            previous: latest.effectiveFrom > now && cached ? activeEdition(cached, now) : undefined,
        }
        const tx = database.transaction('responses', 'readwrite')
        const current = await tx.store.get(key)
        if (!current || current.generation <= manifest.updatedAt) {
            await tx.store.put({ at: now, generation: manifest.updatedAt, data: cache }, key)
        }
        await tx.done
        emit({
            type: 'fares',
            cache:
                current && current.generation > manifest.updatedAt
                    ? (current.data as FareCache)
                    : cache,
        })
    } finally {
        database.close()
    }
}
