// Checks that a request came from a page on this computer (the app has no password).
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

const isLocalRequest = req => LOCAL_HOST.test(req.headers.host || '');
// A browser adds "origin" to requests that change things; if it is there it must also be local.
const isLocalOrigin = req => !req.headers.origin || LOCAL_ORIGIN.test(req.headers.origin);

module.exports = {isLocalRequest, isLocalOrigin};
