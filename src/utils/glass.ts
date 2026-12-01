export interface GlassPreferences {
    intensity: number
    mode: 'auto' | 'full' | 'reduced'
    refraction: boolean
}

export const DEFAULT_GLASS: GlassPreferences = {
    intensity: 0.45,
    mode: 'auto',
    refraction: true,
}

export function validGlass(value: unknown): value is GlassPreferences {
    if (!value || typeof value !== 'object') return false
    const data = value as GlassPreferences
    return (
        Number.isFinite(data.intensity) &&
        data.intensity >= 0 &&
        data.intensity <= 1 &&
        ['auto', 'full', 'reduced'].includes(data.mode) &&
        typeof data.refraction === 'boolean'
    )
}
