const http = require('http');
const fs = require('fs');
const express = require('express');
const staging = require('../src/services/staging');
const fileController = require('../src/controllers/fileController');

let server, port;
beforeAll(() => new Promise(done => {
    staging.init();
    const app = express();
    app.use(express.json());
    app.post('/stage', fileController.stageFile);
    app.delete('/stage/:id', fileController.discardStaged);
    app.post('/stage-discard', fileController.discardStaged);
    server = app.listen(0, '127.0.0.1', () => { port = server.address().port; done(); });
}));
afterAll(() => new Promise(r => server.close(r)));

const send = (path, {method = 'POST', headers = {}, body = '', abortAfter} = {}) => new Promise(resolve => {
    const req = http.request({host: '127.0.0.1', port, path, method, headers}, res => {
        let text = '';
        res.on('data', c => text += c);
        res.on('end', () => resolve({status: res.statusCode, json: text ? JSON.parse(text) : null}));
    });
    req.on('error', () => resolve({aborted: true}));
    req.write(body);
    if (abortAfter) setTimeout(() => req.destroy(), abortAfter); else req.end();
});
const stage = (name, body, kind = 'audio') => send('/stage', {headers: {'X-File-Kind': kind, 'X-File-Name': encodeURIComponent(name), 'X-File-Type': 'audio/mpeg'}, body});
const tick = ms => new Promise(r => setTimeout(r, ms));

test('a chosen file is stored, handed over, and deleted after use', async () => {
    const r = await stage('talk.mp3', 'abcdef');
    expect(r.status).toBe(200);
    expect(r.json.size).toBe(6);
    const file = staging.take(r.json.id, 'audio');
    expect(file.originalFilename).toBe('talk.mp3');
    expect(fs.readFileSync(file.filepath, 'utf8')).toBe('abcdef');
    expect(staging.take(r.json.id, 'pdf')).toBeNull();
    staging.discard(r.json.id);
    expect(fs.existsSync(file.filepath)).toBe(false);
    expect(staging.take(r.json.id, 'audio')).toBeNull();
});

test('a file that is not audio is refused', async () => {
    const r = await stage('talk.wav', 'abc');
    expect(r.status).toBe(400);
});

test('a cancelled (half-sent) file is deleted', async () => {
    const before = fs.readdirSync(staging.DIR).length;
    const req = http.request({host: '127.0.0.1', port, path: '/stage', method: 'POST', headers: {'X-File-Kind': 'pdf', 'X-File-Name': 'a.pdf', 'Content-Length': '1000'}});
    req.on('error', () => {});
    req.write('partial');
    await tick(100);
    req.destroy();
    await tick(300);
    expect(fs.readdirSync(staging.DIR).length).toBe(before);
    expect(staging.files.size).toBe(before);
});

test('DELETE and the page-close message remove loaded files', async () => {
    const a = await stage('a.mp3', 'x');
    const b = await stage('b.mp3', 'y');
    expect((await send('/stage/' + a.json.id, {method: 'DELETE'})).status).toBe(200);
    expect(staging.take(a.json.id, 'audio')).toBeNull();
    await send('/stage-discard', {headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ids: [b.json.id]})});
    expect(staging.take(b.json.id, 'audio')).toBeNull();
});

test('old unused files are swept, files in use are kept', async () => {
    const a = await stage('old.mp3', 'x');
    const b = await stage('busy.mp3', 'y');
    staging.take(b.json.id, 'audio');
    staging.sweep(Date.now() + 7 * 3600 * 1000);
    expect(staging.files.has(a.json.id)).toBe(false);
    expect(staging.files.has(b.json.id)).toBe(true);
    staging.discard(b.json.id);
});
