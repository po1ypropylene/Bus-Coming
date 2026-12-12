import { WEEK } from '../../types/transit'

// Monday 05:00 and 06:00 HKT fall on Sunday evening UTC.
export function publicationDue(updatedAt: number, hour: 5 | 6, now = Date.now()) {
    const first = Date.UTC(1970, 0, 4, hour + 16)
    const scheduled = now - ((now - first) % WEEK)
    return updatedAt < scheduled
}
