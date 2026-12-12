// Fare matching and terminal detection need each route’s complete stop sequence.
import { writeFile } from 'node:fs/promises'

const base = 'https://rt.data.gov.hk/v2/transport/citybus'
const code = '001312'
const responses = {}
const routes = []
async function get(path) {
    const url = new URL(path, base + '/').href
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
    if (!response.ok) throw new Error(url + ' ' + response.status)
    const json = await response.json()
    responses[url] = { capturedAt: new Date().toISOString(), json }
    return json.data
}
for (const number of ['8X', '82', '789']) {
    const route = await get('route/CTB/' + number)
    const visits = await get('route-stop/CTB/' + number + '/outbound')
    const index = visits.findIndex((visit) => visit.stop === code)
    if (index <= 0 || index === visits.length - 1)
        throw new Error('Expected an intermediate stop on ' + number)
    routes.push({
        id: `CTB:${number}:O:1`,
        number,
        provider: 'CTB',
        bound: 'O',
        service: '1',
        origin: { en: route.orig_en, tc: route.orig_tc },
        destination: { en: route.dest_en, tc: route.dest_tc },
        stops: visits.map(({ stop, seq }) => ({ id: 'CTB:' + stop, seq: Number(seq) })),
    })
}
for (const number of ['8P', '118', ...routes.map((route) => route.number)])
    await get(`eta/CTB/${code}/${number}`)
// Joint route 118 also requests the matching KMB visit at Hiu Tsui Street.
await get('https://data.etabus.gov.hk/v1/transport/kmb/eta/339DE84A73768EDC/118/1')
await writeFile(
    'scripts/fixtures/readme-stop.json',
    JSON.stringify(
        { capturedAt: new Date().toISOString(), stopId: 'CTB:' + code, routes, responses },
        null,
        4,
    ) + '\n',
)
