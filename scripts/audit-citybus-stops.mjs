// Compare a published Citybus snapshot with current TD data, without polling ETAs.
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

const file = process.argv[2]
if (!file) throw new Error('Pass the path to a Citybus snapshot JSON file')
const raw = JSON.parse(await readFile(file, 'utf8'))

const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    logLevel: 'error',
})
try {
    const load = (path) => server.ssrLoadModule(`/src/services/${path}.ts`)
    const { validateCitybusSnapshot } = await load('catalog/citybusSnapshot')
    const { fetchJointCatalog } = await load('joint/catalog')
    const { fetchVariantCatalog } = await load('variants/catalog')
    const { routeVariantOptions, visitSequences } = await load('variants/matching')
    const { routes, stops } = validateCitybusSnapshot(raw, raw.updatedAt)
    const [joint, catalog] = await Promise.all([fetchJointCatalog(), fetchVariantCatalog()])
    const families = Map.groupBy(routes, (r) => r.number)
    const unmatched = []
    let patterns = 0,
        visits = 0,
        withVariants = 0
    for (const [number, family] of families) {
        const seen = new Set()
        for (const route of family) {
            for (const { variant, entries } of routeVariantOptions(
                route,
                family,
                stops,
                catalog,
                joint.numbers,
            )) {
                if (seen.has(variant.id)) continue
                seen.add(variant.id)
                patterns++
                entries.forEach(({ stop, api }, i) => {
                    visits++
                    if (!api) {
                        unmatched.push({
                            number,
                            pattern: variant.id,
                            position: i + 1,
                            td: stop.id,
                            name: stop.name.en,
                        })
                        return
                    }
                    if (
                        api.route.provider !== 'CTB' ||
                        api.stop.provider !== 'CTB' ||
                        api.stop.id !== `CTB:${api.stop.code}` ||
                        !visitSequences(api).every((seq) =>
                            api.route.stops.some((v) => v.id === api.stop.id && v.seq === seq),
                        )
                    )
                        throw new Error(`Invalid operator visit on ${variant.id} at ${i + 1}`)
                })
            }
        }
        if (seen.size) withVariants++
    }
    const uppercaseOperatorStops = Object.values(stops)
        .filter(({ name }) => /[A-Z]/.test(name.en) && name.en === name.en.toUpperCase())
        .map(({ id, name }) => ({ id, name: name.en }))
    console.log(
        JSON.stringify(
            {
                snapshot: new Date(raw.updatedAt),
                checked: new Date(),
                numbers: families.size,
                withVariants,
                patterns,
                visits,
                uppercaseOperatorStops,
                unmatchedCount: unmatched.length,
                unmatched,
            },
            null,
            4,
        ),
    )
} finally {
    await server.close()
}
