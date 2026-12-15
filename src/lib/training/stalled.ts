// Pure, so the Training page (client) and the server share it.

/** No lesson in 14+ days and nothing booked: the students most likely to quietly quit. */
export const STALLED_DAYS = 14;

export const isStalled = (s: { daysSinceFlown: number | null; nextBooked: string | null }) =>
  !s.nextBooked && (s.daysSinceFlown === null || s.daysSinceFlown >= STALLED_DAYS);
