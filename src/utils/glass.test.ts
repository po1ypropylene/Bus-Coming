import { describe, expect, it } from 'vitest'
import { DEFAULT_GLASS, validGlass } from './glass'
import { validateUserData } from './transit'

const user = { version: 1, language: 'tc', bookmarks: [] }
describe('glass preferences and migration', () => {
    it('keeps old backups and defaults without changing their storage schema', () => {
        expect(validateUserData(user)).toEqual({ ...user, theme: 'blue' })
        expect(validGlass(DEFAULT_GLASS)).toBe(true)
    })
    it('round-trips explicit preferences', () => {
        const data = { ...user, glass: { intensity: 0, mode: 'reduced', refraction: false } }
        expect(validateUserData(JSON.parse(JSON.stringify(data))).glass).toEqual(data.glass)
    })
    it.each([
        null,
        {},
        { ...DEFAULT_GLASS, intensity: -1 },
        { ...DEFAULT_GLASS, intensity: 1.1 },
        { ...DEFAULT_GLASS, intensity: NaN },
        { ...DEFAULT_GLASS, mode: 'unknown' },
        { ...DEFAULT_GLASS, refraction: 1 },
    ])('rejects malformed settings %j', (glass) => {
        expect(() => validateUserData({ ...user, glass })).toThrow('Invalid backup')
    })
})

describe('appearance preference migration', () => {
    it.each(['auto', 'dark', 'light'])('restores %s from a version-one backup', (appearance) => {
        expect(validateUserData({ ...user, appearance }).appearance).toBe(appearance)
    })
    it('accepts a legacy palette and rejects invalid appearance values', () => {
        expect(validateUserData({ ...user, theme: 'purple' }).appearance).toBeUndefined()
        expect(() => validateUserData({ ...user, appearance: 'purple' })).toThrow('Invalid backup')
    })
})
