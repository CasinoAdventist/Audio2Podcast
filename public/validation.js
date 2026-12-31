// Input rules shared by the web pages (browser) and the server (Node), so both always agree.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.Validation = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    const LIMITS = {
        description: 500,
        speakerMax: 60,
        titleMax: 60,
        audioMB: 1024, // 1 GB
        resourceMB: 1024 // 1 GB
    };

    // The audio types Apple Podcasts accepts in a feed, and the content type written for each.
    const AUDIO_TYPES = {'.mp3': 'audio/mpeg', '.m4a': 'audio/x-m4a', '.mp4': 'audio/mp4'};
    const AUDIO_EXTENSIONS = Object.keys(AUDIO_TYPES);

    // Characters XML cannot hold (control characters except tab/newline, FFFE/FFFF, lone surrogates)
    // plus invisible text-direction overrides, which can be used to disguise text.
    const BAD_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFFFE\uFFFF\u202A-\u202E\u2066-\u2069]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
    const NAME_FORBIDDEN = /[<>\/\\]/;
    const BASIC_FORBIDDEN = /[<>]/;

    /** "1 GB" or "500 MB" for a limit given in MB. */
    const sizeLabel = mb => (mb >= 1024 ? `${mb / 1024} GB` : `${mb} MB`);

    const length = s => Array.from(s).length; // counts emoji as one character

    /** Tidies a one-line field: trims, joins runs of spaces, normalises accents. */
    function cleanLine(value) {
        return String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
    }

    /** Tidies the description: trims, normalises line endings and accents. */
    function cleanText(value) {
        return String(value ?? '').normalize('NFC').replace(/\r\n?/g, '\n').trim();
    }

    function checkName(label, value, max, { required }) {
        if (!value) return required ? `${label} is required.` : null;
        if (BAD_CHARS.test(value)) return `${label} contains a character that is not allowed (an invisible or control character). Try typing it again instead of pasting.`;
        if (NAME_FORBIDDEN.test(value)) return `${label} cannot contain these characters: < > / \\`;
        const n = length(value);
        if (n > max) return `${label} must be ${max} characters or fewer (it is ${n}).`;
        return null;
    }

    function validateSpeaker(value, { required = true } = {}) {
        const v = cleanLine(value);
        const error = checkName('Speaker name', v, LIMITS.speakerMax, { required });
        if (error) return { ok: false, error, value: v };
        if (v.includes(' - ')) return { ok: false, error: 'Speaker name cannot contain " - " (a space, a dash, a space). Use a dash with no spaces around it, like Smith-Jones.', value: v };
        return { ok: true, value: v };
    }

    function validateTitle(value) {
        const v = cleanLine(value);
        const error = checkName('Sermon title', v, LIMITS.titleMax, { required: true });
        return error ? { ok: false, error, value: v } : { ok: true, value: v };
    }

    // The sentence the app adds itself when slides are attached. It is HTML, so it is not part of the 500 characters.
    const SLIDES_SENTENCE = /Please view the <a href="[^"]*">presentation (?:slides|resources) on Google Drive<\/a> or (?:view|download) the <a href="[^"]*">(?:PDF|file) directly here<\/a>\./g;

    function validateDescription(value) {
        const v = cleanText(value);
        const typed = v.replace(SLIDES_SENTENCE, '').trim();
        if (BAD_CHARS.test(typed)) return { ok: false, error: 'The description contains a character that is not allowed (an invisible or control character). Try typing it again instead of pasting.', value: v };
        if (BASIC_FORBIDDEN.test(typed)) return { ok: false, error: 'The description cannot contain the characters < or >.', value: v };
        const n = length(typed);
        if (n > LIMITS.description) return { ok: false, error: `The description must be ${LIMITS.description} characters or fewer (it is ${n}).`, value: v };
        return { ok: true, value: v };
    }

    /** Parses an offset like "+10:00", "+1000" or "UTC+10" into minutes. Defaults to UTC+10. */
    function parseOffset(text) {
        const m = String(text ?? '').trim().replace(/^UTC/i, '').match(/^([+-])(\d{1,2}):?(\d{2})?$/);
        if (!m) return 600;
        return (m[1] === '-' ? -1 : 1) * (parseInt(m[2], 10) * 60 + parseInt(m[3] || '0', 10));
    }

    /** "2026-12-30T09:30" (a time on the clock in the chosen zone) to a real Date, or null if impossible. */
    function dateFromLocal(text, offsetMinutes) {
        const m = String(text ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
        if (!m) return null;
        const [y, mo, d, h, mi] = m.slice(1).map(Number);
        const utc = Date.UTC(y, mo - 1, d, h, mi) - offsetMinutes * 60000;
        const back = new Date(utc + offsetMinutes * 60000);
        // Reject impossible dates such as 31 February or 25:00.
        if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || back.getUTCHours() !== h || back.getUTCMinutes() !== mi) return null;
        return new Date(utc);
    }

    function validateDate(text, offsetMinutes, now = Date.now()) {
        if (!String(text ?? '').trim()) return { ok: false, error: 'Please choose a date and time.' };
        const date = dateFromLocal(text, offsetMinutes);
        if (!date) return { ok: false, error: 'That is not a valid date and time.' };
        if (date.getTime() < Date.UTC(2000, 0, 1)) return { ok: false, error: 'The date must be in the year 2000 or later.' };
        // Any time up to the end of today (in the feed's time zone) is allowed, e.g. a recording made at 9am.
        const clock = new Date(now + offsetMinutes * 60000);
        const endOfToday = Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth(), clock.getUTCDate() + 1) - offsetMinutes * 60000;
        if (date.getTime() >= endOfToday) return { ok: false, error: 'The date cannot be after today.' };
        return { ok: true, value: date };
    }

    function extensionOf(name) {
        const m = String(name ?? '').toLowerCase().match(/\.[a-z0-9]+$/);
        return m ? m[0] : '';
    }

    function validateAudioFile(name, sizeBytes, type) {
        if (name !== undefined && !AUDIO_EXTENSIONS.includes(extensionOf(name))) {
            if (['.wav', '.flac'].includes(extensionOf(name))) {
                return `${extensionOf(name).slice(1).toUpperCase()} files cannot be used, because Apple Podcasts does not accept them. Please export the recording as MP3 or M4A first, then choose that file.`;
            }
            return 'That audio type cannot be used. Please use an MP3 or M4A file (export the recording as MP3 or M4A first).';
        }
        if (type && !/^(audio\/|video\/mp4|application\/ogg|application\/octet-stream)/i.test(type)) return 'That does not look like an audio file.';
        if (sizeBytes > LIMITS.audioMB * 1048576) return `The audio file is too big (limit ${sizeLabel(LIMITS.audioMB)}). Files over ${sizeLabel(LIMITS.audioMB)} should be uploaded manually.`;
        return null;
    }

    /** Resources can be any kind of file, as long as it is not too big. */
    function validateResourceFile(name, sizeBytes) {
        if (sizeBytes > LIMITS.resourceMB * 1048576) return `The resources file is too big (limit ${sizeLabel(LIMITS.resourceMB)}).`;
        return null;
    }

    return { LIMITS, cleanLine, cleanText, validateSpeaker, validateTitle, validateDescription, parseOffset, dateFromLocal, validateDate, validateAudioFile, validateResourceFile, extensionOf, sizeLabel, AUDIO_TYPES, AUDIO_EXTENSIONS, length };
});
