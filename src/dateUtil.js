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

/** The default date for a new episode: the most recent Saturday at 11:00 (today, if it is Saturday, even before 11:00). */
function lastSaturdayAt11(now = new Date(), offsetMinutes = configuredOffsetMinutes()) {
    const clock = new Date(now.getTime() + offsetMinutes * 60000);
    const daysBack = (clock.getUTCDay() + 1) % 7; // Saturday 0, Sunday 1, ... Friday 6
    return clockToLocalInput(Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth(), clock.getUTCDate() - daysBack, 11, 0));
}

/** The Saturday before today (never today) at 11:00, even when today is a Saturday. */
function previousSaturdayAt11(now = new Date(), offsetMinutes = configuredOffsetMinutes()) {
    const clock = new Date(now.getTime() + offsetMinutes * 60000);
    const daysBack = ((clock.getUTCDay() + 1) % 7) || 7;
    return clockToLocalInput(Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth(), clock.getUTCDate() - daysBack, 11, 0));
}

/** Weekday name of today in the feed's time zone. */
function todayName(now = new Date(), offsetMinutes = configuredOffsetMinutes()) {
    const clock = new Date(now.getTime() + offsetMinutes * 60000);
    return ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][clock.getUTCDay()];
}

/** Today at 11:00 in the feed's time zone. */
function todayAt11(now = new Date(), offsetMinutes = configuredOffsetMinutes()) {
    const clock = new Date(now.getTime() + offsetMinutes * 60000);
    return {value: clockToLocalInput(Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth(), clock.getUTCDate(), 11, 0))};
}

/** The latest time the date box accepts: the last minute of today. */
function endOfToday(now = new Date(), offsetMinutes = configuredOffsetMinutes()) {
    return toLocalInput(now, offsetMinutes).slice(0, 10) + 'T23:59';
}

module.exports = {lastSaturdayAt11, previousSaturdayAt11, todayName, todayAt11, endOfToday, configuredOffsetMinutes, offsetLabel, toRfc822, toLocalInput, seasonOf};
