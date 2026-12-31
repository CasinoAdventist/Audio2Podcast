const http = require('http');
const {getDriveAudioDuration} = require('../src/services/driveDuration');

// A WAV file of silence (5.5 seconds, 8000 Hz, 8-bit mono), small enough to build in memory.
function wav(seconds) {
    const rate = 8000;
    const data = Buffer.alloc(Math.round(seconds * rate), 128);
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8);
    h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate, 28); h.writeUInt16LE(1, 32); h.writeUInt16LE(8, 34);
    h.write('data', 36); h.writeUInt32LE(data.length, 40);
    return Buffer.concat([h, data]);
}

// A stand-in for Google Drive's download address: needs the right token, and understands Range requests.
function fakeDrive(file, seen) {
    return http.createServer((req, res) => {
        seen.push({auth: req.headers.authorization, range: req.headers.range, url: req.url});
        if (req.headers.authorization !== 'Bearer good-token') { res.writeHead(401); return res.end(); }
        const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (!m) { res.writeHead(200, {'content-length': file.length, 'accept-ranges': 'bytes'}); return res.end(file); }
        const start = m[1] === '' ? file.length - Number(m[2]) : Number(m[1]);
        const end = m[1] === '' || m[2] === '' ? file.length - 1 : Math.min(Number(m[2]), file.length - 1);
        res.writeHead(206, {'content-range': `bytes ${start}-${end}/${file.length}`, 'content-length': end - start + 1, 'accept-ranges': 'bytes'});
        res.end(file.subarray(start, end + 1));
    });
}

let drive; let seen;
beforeEach(async () => {
    seen = [];
    drive = fakeDrive(wav(5.5), seen);
    await new Promise(r => drive.listen(0, '127.0.0.1', r));
});
afterEach(() => new Promise(r => drive.close(r)));

test('reads the length through the sign-in, without needing the whole file', async () => {
    const url = `http://127.0.0.1:${drive.address().port}/files`;
    const seconds = await getDriveAudioDuration('good-token', 'FILE123', {driveFilesUrl: url});
    expect(seconds).toBeCloseTo(5.5, 1);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(r => r.auth === 'Bearer good-token')).toBe(true);
    expect(seen[0].url).toContain('/files/FILE123?alt=media');
});

test('fails clearly when Drive refuses the token', async () => {
    const url = `http://127.0.0.1:${drive.address().port}/files`;
    await expect(getDriveAudioDuration('bad-token', 'FILE123', {driveFilesUrl: url})).rejects.toThrow();
});
