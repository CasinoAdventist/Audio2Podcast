const {lastSaturdayAt11, todayAt11} = require('../src/dateUtil');

// UTC+10 (600 minutes). 2026-12-26 is a Saturday.
const at = iso => new Date(iso);
const AEST = 600;

describe('lastSaturdayAt11', () => {
    test('on a Saturday after 11:00 it is today', () => {
        expect(lastSaturdayAt11(at('2026-12-26T03:00:00Z'), AEST)).toBe('2026-12-26T11:00'); // 13:00 local
    });
    test('on a Saturday before 11:00 it is last Saturday (not the future)', () => {
        expect(lastSaturdayAt11(at('2026-12-25T23:30:00Z'), AEST)).toBe('2026-12-19T11:00'); // Sat 09:30 local
    });
    test('exactly 11:00 on Saturday counts as today', () => {
        expect(lastSaturdayAt11(at('2026-12-26T01:00:00Z'), AEST)).toBe('2026-12-26T11:00');
    });
    test('on Sunday and on Friday it is the Saturday just gone', () => {
        expect(lastSaturdayAt11(at('2026-12-26T20:00:00Z'), AEST)).toBe('2026-12-26T11:00'); // Sun 06:00 local
        expect(lastSaturdayAt11(at('2026-12-31T02:00:00Z'), AEST)).toBe('2026-12-26T11:00'); // Thu
        expect(lastSaturdayAt11(at('2026-12-25T10:00:00Z'), AEST)).toBe('2026-12-19T11:00'); // Fri 20:00 local
    });
    test('uses the feed time zone, not the computer clock', () => {
        // 2026-12-25 15:00 UTC is already Saturday 01:00 in UTC+10.
        expect(lastSaturdayAt11(at('2026-12-25T15:00:00Z'), AEST)).toBe('2026-12-19T11:00');
    });
});

describe('todayAt11', () => {
    test('after 11:00 gives today at 11:00', () => {
        expect(todayAt11(at('2026-12-30T05:00:00Z'), AEST)).toEqual({value: '2026-12-30T11:00', usedNow: false}); // 15:00 local
    });
    test('before 11:00 gives the current time instead, so it is not in the future', () => {
        expect(todayAt11(at('2026-12-29T22:30:00Z'), AEST)).toEqual({value: '2026-12-30T08:30', usedNow: true});
    });
});
