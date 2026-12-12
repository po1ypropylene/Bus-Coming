import { isExpired } from '../services/catalog/expired'
import { makeSnapshot } from '../utils/transit'
import { type DBSchema, openDB } from 'idb'
import type { Provider, RouteCatalog, RouteDetails, Snapshot } from '../types/transit'

interface BusDB extends DBSchema {
    snapshots: { key: Provider; value: Snapshot }
    responses: { key: string; value: { at: number; generation: number; data: unknown } }
    generations: { key: Provider; value: number }
    routeCatalogs: { key: Provider; value: RouteCatalog }
    routeDetails: { key: string; value: RouteDetails }
}

export function db() {
    const opening = openDB<BusDB>('bus-coming-v1', 2, {
        upgrade(database, oldVersion) {
            if (oldVersion < 1) {
                database.createObjectStore('snapshots', { keyPath: 'provider' })
                database.createObjectStore('responses')
                database.createObjectStore('generations')
            }
            if (oldVersion < 2) {
                database.createObjectStore('routeCatalogs', { keyPath: 'provider' })
                database.createObjectStore('routeDetails', { keyPath: 'id' })
            }
        },
        blocking() {
            void opening.then((database) => database.close())
        },
    })
    return opening
}

// Clean up existing offline generations atomically without changing their freshness.
export async function restoreCatalogs(database: Awaited<ReturnType<typeof db>>) {
    const tx = database.transaction(['snapshots', 'routeCatalogs', 'routeDetails'], 'readwrite')
    const [snapshots, catalogs] = await Promise.all([
        tx.objectStore('snapshots').getAll(),
        tx.objectStore('routeCatalogs').getAll(),
    ])
    for (const snapshot of snapshots) {
        if (snapshot.provider !== 'CTB' || !snapshot.routes.some(isExpired)) continue
        snapshot.routes = snapshot.routes.filter((route) => !isExpired(route))
        const rebuilt = makeSnapshot('CTB', snapshot.routes, snapshot.stops)
        snapshot.stopRoutes = rebuilt.stopRoutes
        await tx.objectStore('snapshots').put(snapshot)
    }
    for (const catalog of catalogs) {
        if (!catalog.routes.some(isExpired)) continue
        catalog.routes = catalog.routes.filter((route) => !isExpired(route))
        await tx.objectStore('routeCatalogs').put(catalog)
    }
    const details = tx.objectStore('routeDetails')
    for (const id of ['CTB:50K:O:1', 'CTB:50K:I:1']) {
        const detail = await details.get(id)
        if (detail && isExpired(detail.route)) await details.delete(id)
    }
    await tx.done
    return [snapshots, catalogs] as const
}
