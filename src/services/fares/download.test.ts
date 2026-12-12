import { expect, it } from 'vitest'
import { publicationDue } from '../catalog/schedule'
import { activeEdition, validateEdition } from './download'
import raw from './snapshot.tsv?raw'

it('uses the two Monday Hong Kong publication times even after a Sunday refresh', () => {
    const sunday = Date.parse('2027-01-03T12:00:00+08:00')
    const five = Date.parse('2027-01-04T05:00:00+08:00')
    const six = five + 3600000
    expect(publicationDue(sunday, 5, five - 1)).toBe(false)
    expect(publicationDue(sunday, 5, five)).toBe(true)
    expect(publicationDue(sunday, 6, six - 1)).toBe(false)
    expect(publicationDue(sunday, 6, six)).toBe(true)
    expect(publicationDue(six, 6, six + 1)).toBe(false)
    expect(publicationDue(six, 6, six + 7 * 86400000)).toBe(true)
})

it('validates published sections and switches exactly at Hong Kong midnight', () => {
    const effectiveFrom = Date.parse('2027-01-03T00:00:00+08:00')
    const latest = validateEdition({ raw, effectiveFrom })
    const previous = { raw: 'old', effectiveFrom: 1 }
    const cache = { latest, previous, hash: 'test', updatedAt: 1 }
    expect(activeEdition(cache, effectiveFrom - 1)).toBe(previous)
    expect(activeEdition(cache, effectiveFrom)).toBe(latest)
    for (const broken of [
        raw.replace(/\t1:[0-9.]+/, '\t1:NaN'),
        raw.replace(/\t1:/, '\t0:'),
        raw.split('\n').slice(0, 3).join('\n'),
    ])
        expect(() => validateEdition({ raw: broken, effectiveFrom })).toThrow()
})
