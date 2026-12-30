// Date helpers for the feed. All feed dates use one fixed time zone (default UTC+10), set in config/app.json as "utcOffset".

const {parseOffset} = require('../public/validation');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = n => String(n).padStart(2, '0');

function configuredOffsetMinutes() {
    try {
        return parseOffset(require('../config/app.json').utcOffset);
    } catch (error) {
        return 600;
    }
}

function offsetLabel(minutes) {
    const sign = minutes < 0 ? '-' : '+';
    const abs = Math.abs(minutes);
    return `UTC${sign}${Math.floor(abs / 60)}${abs % 60 ? ':' + pad(abs % 60) : ''}`;
}

/** The clock reading (year, month, ...) a Date has in the feed's time zone. */
function parts(date, offsetMinutes) {
    const s = new Date(date.getTime() + offsetMinutes * 60000);
    return {year: s.getUTCFullYear(), month: s.getUTCMonth(), day: s.getUTCDate(), hour: s.getUTCHours(), minute: s.getUTCMinutes(), dow: s.getUTCDay()};
}

/** RFC 822 date for the feed, e.g. "Wed, 30 Dec 2026 09:30:00 +1000" (seconds are always :00). */
function toRfc822(date, offsetMinutes = configuredOffsetMinutes()) {
    const p = parts(date, offsetMinutes);
    const sign = offsetMinutes < 0 ? '-' : '+';
    const abs = Math.abs(offsetMinutes);
    return `${DAYS[p.dow]}, ${pad(p.day)} ${MONTHS[p.month]} ${p.year} ${pad(p.hour)}:${pad(p.minute)}:00 ${sign}${pad(Math.floor(abs / 60))}${pad(abs % 60)}`;
}

/** Value for a web page date-and-time box: "2026-12-30T09:30" (no seconds). */
function toLocalInput(date, offsetMinutes = configuredOffsetMinutes()) {
    const p = parts(date, offsetMinutes);
    return `${p.year}-${pad(p.month + 1)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** The season is just the year the episode was published, in the feed's time zone. */
function seasonOf(date, offsetMinutes = configuredOffsetMinutes()) {
    return parts(date, offsetMinutes).year;
}

/** "2026-12-26T11:00" style text for a time given as clock milliseconds (a Date whose UTC fields are the clock reading). */
function clockToLocalInput(clockMs) {
    const d = new Date(clockMs);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/**
 * The default date for a new episode: the most recent Saturday at 11:00 (today, if it is Saturday and
 * 11:00 has passed). It is never in the future, so a Saturday morning before 11:00 gives last Saturday.
 */
function lastSaturdayAt11(now = new Date(), offsetMinutes = configuredOffsetMinutes()) {
    const clock = new Date(now.getTime() + offsetMinutes * 60000);
    const daysBack = (clock.getUTCDay() + 1) % 7; // Saturday 0, Sunday 1, ... Friday 6
    let candidate = Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth(), clock.getUTCDate() - daysBack, 11, 0);
    if (candidate > clock.getTime()) candidate -= 7 * 86400000;
    return clockToLocalInput(candidate);
}

/** Today at 11:00, or the current time if 11:00 today has not arrived yet (dates cannot be in the future). */
function todayAt11(now = new Date(), offsetMinutes = configuredOffsetMinutes()) {
    const clock = new Date(now.getTime() + offsetMinutes * 60000);
    const eleven = Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth(), clock.getUTCDate(), 11, 0);
    return eleven <= clock.getTime()
        ? {value: clockToLocalInput(eleven), usedNow: false}
        : {value: toLocalInput(now, offsetMinutes), usedNow: true};
}

module.exports = {lastSaturdayAt11, todayAt11, configuredOffsetMinutes, offsetLabel, toRfc822, toLocalInput, seasonOf};
