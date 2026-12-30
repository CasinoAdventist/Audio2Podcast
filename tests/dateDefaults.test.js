const {lastSaturdayAt11, previousSaturdayAt11, todayName, todayAt11} = require('../src/dateUtil');

// UTC+10 (600 minutes). 2026-12-26 is a Saturday.
const at = iso => new Date(iso);
const AEST = 600;

describe('lastSaturdayAt11', () => {
    test('on a Saturday it is today at 11:00, whatever the time', () => {
        expect(lastSaturdayAt11(at('2026-12-26T03:00:00Z'), AEST)).toBe('2026-12-26T11:00'); // 13:00 local
        expect(lastSaturdayAt11(at('2026-12-25T23:30:00Z'), AEST)).toBe('2026-12-26T11:00'); // 09:30 local, before 11:00
        expect(lastSaturdayAt11(at('2026-12-26T01:00:00Z'), AEST)).toBe('2026-12-26T11:00');
    });
    test('on Sunday to Friday it is the Saturday just gone', () => {
        expect(lastSaturdayAt11(at('2026-12-26T20:00:00Z'), AEST)).toBe('2026-12-26T11:00'); // Sun 06:00 local
        expect(lastSaturdayAt11(at('2026-12-31T02:00:00Z'), AEST)).toBe('2026-12-26T11:00'); // Thu
        expect(lastSaturdayAt11(at('2026-12-25T10:00:00Z'), AEST)).toBe('2026-12-19T11:00'); // Fri 20:00 local
    });
    test('uses the feed time zone, not the computer clock', () => {
        // 2026-12-25 15:00 UTC is already Saturday 01:00 in UTC+10.
        expect(lastSaturdayAt11(at('2026-12-25T15:00:00Z'), AEST)).toBe('2026-12-26T11:00');
    });
});

describe('todayAt11', () => {
    test('is always today at 11:00 in the feed time zone', () => {
        expect(todayAt11(at('2026-12-30T05:00:00Z'), AEST)).toEqual({value: '2026-12-30T11:00'}); // 15:00 local
        expect(todayAt11(at('2026-12-29T22:30:00Z'), AEST)).toEqual({value: '2026-12-30T11:00'}); // 08:30 local
    });
});

describe('endOfToday and the date rule', () => {
    const V = require('../public/validation');
    const {endOfToday} = require('../src/dateUtil');
    const now = at('2026-12-29T22:30:00Z').getTime(); // Wed 30 Dec 08:30 local

    test('the last minute of today', () => {
        expect(endOfToday(new Date(now), AEST)).toBe('2026-12-30T23:59');
    });
    test('later today is allowed (recorded at 9am, or 11am before it arrives)', () => {
        expect(V.validateDate('2026-12-30T11:00', AEST, now).ok).toBe(true);
        expect(V.validateDate('2026-12-30T23:59', AEST, now).ok).toBe(true);
    });
    test('tomorrow and later are refused', () => {
        const r = V.validateDate('2026-12-31T00:00', AEST, now);
        expect(r.ok).toBe(false);
        expect(r.error).toMatch(/after today/);
    });
    test('earlier days are fine', () => {
        expect(V.validateDate('2020-01-01T09:00', AEST, now).ok).toBe(true);
    });
});

describe('previousSaturdayAt11 and todayName', () => {
    test('on a Saturday it goes back a whole week', () => {
        expect(previousSaturdayAt11(at('2026-12-26T03:00:00Z'), AEST)).toBe('2026-12-19T11:00');
    });
    test('on other days it is the most recent Saturday', () => {
        expect(previousSaturdayAt11(at('2026-12-30T03:00:00Z'), AEST)).toBe('2026-12-26T11:00');
        expect(previousSaturdayAt11(at('2026-12-27T03:00:00Z'), AEST)).toBe('2026-12-26T11:00');
    });
    test('todayName uses the feed time zone', () => {
        expect(todayName(at('2026-12-29T20:00:00Z'), AEST)).toBe('Wednesday');
    });
});
