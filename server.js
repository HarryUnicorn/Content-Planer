// Sit&Watch Content-Planer: abhängigkeitsfreier Server für Railway.
// Liefert die gebaute index.html aus, hält den gemeinsamen Team-Stand und speichert hochgeladene Dateien
// (Rohmaterial, fertige Videos, Visuals) im Volume.
//
// Umgebungsvariablen:
//   APP_PASSWORD  Pflicht. Ohne Passwort liefert der Server NICHTS aus.
//   APP_USERNAME  optional, Standard "team".
//   DATA_DIR      Ordner für Team-Stand und Dateien, Standard ./data. Auf Railway ein Volume einhängen (/data),
//                 sonst gehen Stand und Dateien bei jedem Deploy verloren.
//   PORT          setzt Railway automatisch.
//
// Synchronisation: Browser schicken Änderungen pro Datensatz (Aufgabe, Inhalt, Idee …) als Operationen.
// Damit überschreiben sich zwei Personen nur, wenn sie gleichzeitig denselben Datensatz ändern.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const PASSWORD = process.env.APP_PASSWORD || '';
const USERNAME = process.env.APP_USERNAME || 'team';
const DATA_DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, 'data');
const STAND = path.join(DATA_DIR, 'stand.json');
const VERLAUF = path.join(DATA_DIR, 'verlauf');
const DATEIEN = path.join(DATA_DIR, 'dateien');
const MAX_JSON = 30 * 1024 * 1024;     // Startstand / Operationen
const MAX_CHUNK = 16 * 1024 * 1024;    // ein Upload-Stück (Browser schickt 8 MB)
const MAX_LOG = 5000;                  // so viele Änderungspakete hält der Server zum Nachladen bereit
const MAX_VERLAUF = 200;               // Sicherungen des Team-Stands (höchstens eine pro Stunde)

fs.mkdirSync(VERLAUF, { recursive: true });
fs.mkdirSync(DATEIEN, { recursive: true });

const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
function passwordOk(req) {
  const [scheme, enc] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Basic' || !enc) return false;
  const dec = Buffer.from(enc, 'base64').toString('utf8'); const i = dec.indexOf(':');
  if (i < 0) return false;
  const u = same(dec.slice(0, i), USERNAME), p = same(dec.slice(i + 1), PASSWORD);
  return u && p;
}

const html = fs.readFileSync(path.join(__dirname, 'index.html'));
const etag = '"' + crypto.createHash('sha1').update(html).digest('hex').slice(0, 16) + '"';

// ---------------------------------------------------------------- Team-Stand
let team = { rev: 0, gespeichert: null, stand: null };
try { team = JSON.parse(fs.readFileSync(STAND, 'utf8')); } catch (e) { /* noch kein Stand */ }
let log = [];                 // [{rev, client, wer, ops}]
let logStart = team.rev + 1;  // ältere Revisionen nur über den Vollstand
let schreibTimer = null, letzteSicherung = 0;

function schreibenJetzt() {
  clearTimeout(schreibTimer); schreibTimer = null;
  if (!team.stand) return;
  const tmp = STAND + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(team));
  fs.renameSync(tmp, STAND);
  if (Date.now() - letzteSicherung > 3600e3) {
    letzteSicherung = Date.now();
    fs.copyFileSync(STAND, path.join(VERLAUF, 'stand-' + new Date().toISOString().replace(/[:.]/g, '-') + '-r' + team.rev + '.json'));
    const alle = fs.readdirSync(VERLAUF).filter(f => f.endsWith('.json')).sort();
    alle.slice(0, Math.max(0, alle.length - MAX_VERLAUF)).forEach(f => fs.unlinkSync(path.join(VERLAUF, f)));
  }
}
const schreiben = () => { if (!schreibTimer) schreibTimer = setTimeout(() => { try { schreibenJetzt(); } catch (e) { console.error('Speichern fehlgeschlagen:', e); } }, 1500); };
['SIGTERM', 'SIGINT'].forEach(sig => process.on(sig, () => { try { schreibenJetzt(); } catch (e) { console.error(e); } process.exit(0); }));

const VERBOTEN = new Set(['__proto__', 'constructor', 'prototype']);
function opOk(op) {
  return op && typeof op === 'object' && typeof op.k === 'string' && op.k && !VERBOTEN.has(op.k) && op.k.length < 60 &&
    (op.id === undefined || (typeof op.id === 'string' && op.id.length < 120));
}
function anwenden(s, op) {
  if (op.id === undefined) { if (op.del) delete s[op.k]; else s[op.k] = op.v; return; }
  if (!Array.isArray(s[op.k])) s[op.k] = [];
  const arr = s[op.k]; const i = arr.findIndex(x => x && x.id === op.id);
  if (op.del) { if (i >= 0) arr.splice(i, 1); }
  else if (i >= 0) arr[i] = op.v; else arr.push(op.v);
}

// ---------------------------------------------------------------- Hilfen
const security = {
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...security }); res.end(JSON.stringify(obj)); };
function bodyLesen(req, res, max, fertig) {
  let size = 0; const teile = [];
  req.on('data', c => { size += c.length; if (size > max) { json(res, 413, { fehler: 'Zu groß' }); req.destroy(); } else teile.push(c); });
  req.on('end', () => { if (!res.writableEnded) fertig(Buffer.concat(teile)); });
}
const dateiPfad = id => /^[A-Za-z0-9_-]{4,80}$/.test(id) ? path.join(DATEIEN, id) : null;
const dateiMeta = id => ((team.stand && team.stand.dateien) || []).find(d => d && d.id === id);
const INLINE = /^(image\/(png|jpe?g|gif|webp|avif|heic|heif)|video\/|audio\/|application\/pdf)/i;
function belegt() { let n = 0; for (const f of fs.readdirSync(DATEIEN)) { try { n += fs.statSync(path.join(DATEIEN, f)).size; } catch (e) {} } return n; }

// ---------------------------------------------------------------- Server
http.createServer((req, res) => {
  const [url, qs] = (req.url || '/').split('?');
  const q = new URLSearchParams(qs || '');
  if (url === '/favicon.ico') { res.writeHead(204); return res.end(); }
  if (url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  if (!PASSWORD) { res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', ...security }); return res.end('APP_PASSWORD ist nicht gesetzt. Bitte in Railway unter Variables eintragen.'); }
  if (!passwordOk(req)) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Sit&Watch Content-Planer", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8', ...security });
    return res.end('Zugriff nur mit Team-Passwort.');
  }

  // Vollstand
  if (url === '/api/stand' && req.method === 'GET') return json(res, 200, { rev: team.rev, stand: team.stand });

  // Erster Browser legt den Startstand an (nur solange es noch keinen gibt)
  if (url === '/api/init' && req.method === 'PUT') return bodyLesen(req, res, MAX_JSON, buf => {
    if (team.stand) return json(res, 409, { rev: team.rev, stand: team.stand });
    let stand; try { stand = JSON.parse(buf.toString('utf8')); } catch (e) { return json(res, 400, { fehler: 'Kein gültiges JSON' }); }
    if (!stand || !Array.isArray(stand.items) || !Array.isArray(stand.tasks)) return json(res, 400, { fehler: 'Kein gültiger Planer-Stand' });
    team = { rev: 1, gespeichert: new Date().toISOString(), stand }; log = []; logStart = 2;
    schreibenJetzt();
    return json(res, 200, { rev: team.rev });
  });

  // Änderungen einspielen
  if (url === '/api/ops' && req.method === 'POST') return bodyLesen(req, res, MAX_JSON, buf => {
    if (!team.stand) return json(res, 409, { fehler: 'Noch kein Team-Stand' });
    let d; try { d = JSON.parse(buf.toString('utf8')); } catch (e) { return json(res, 400, { fehler: 'Kein gültiges JSON' }); }
    if (!d || !Array.isArray(d.ops) || !d.ops.every(opOk)) return json(res, 400, { fehler: 'Ungültige Änderung' });
    d.ops.forEach(op => anwenden(team.stand, op));
    team.rev++; team.gespeichert = new Date().toISOString();
    log.push({ rev: team.rev, client: String(d.client || ''), wer: String(d.wer || '').slice(0, 40), ops: d.ops });
    if (log.length > MAX_LOG) { log = log.slice(-MAX_LOG); logStart = log[0].rev; }
    schreiben();
    return json(res, 200, { rev: team.rev });
  });

  // Änderungen der anderen abholen
  if (url === '/api/ops' && req.method === 'GET') {
    const since = Number(q.get('since')) || 0;
    if (since + 1 < logStart) return json(res, 200, { rev: team.rev, voll: team.stand });
    return json(res, 200, { rev: team.rev, pakete: log.filter(p => p.rev > since) });
  }

  if (url === '/api/info' && req.method === 'GET') {
    let frei = null; try { const st = fs.statfsSync(DATEIEN); frei = st.bavail * st.bsize; } catch (e) {}
    return json(res, 200, { rev: team.rev, gespeichert: team.gespeichert, belegt: belegt(), frei });
  }

  // Dateien: /api/datei/<id>
  const m = url.match(/^\/api\/datei\/([^/]+)$/);
  if (m) {
    const p = dateiPfad(m[1]);
    if (!p) return json(res, 400, { fehler: 'Ungültige Datei-ID' });

    if (req.method === 'POST') {   // Stückweise hochladen: ?offset=<Bytes bisher>
      const offset = Number(q.get('offset')) || 0;
      let ist = 0; try { ist = fs.statSync(p).size; } catch (e) {}
      if (offset !== ist) { req.resume(); return json(res, 409, { size: ist }); }
      return bodyLesen(req, res, MAX_CHUNK, buf => {
        try { fs.appendFileSync(p, buf); } catch (e) { console.error(e); return json(res, 507, { fehler: 'Speicher voll oder nicht beschreibbar' }); }
        return json(res, 200, { size: ist + buf.length });
      });
    }
    if (req.method === 'DELETE') { try { fs.unlinkSync(p); } catch (e) {} return json(res, 200, { ok: true }); }

    if (req.method === 'GET' || req.method === 'HEAD') {
      let st; try { st = fs.statSync(p); } catch (e) { return json(res, 404, { fehler: 'Datei nicht gefunden' }); }
      const meta = dateiMeta(m[1]) || {};
      const typ = meta.type || 'application/octet-stream';
      const name = (meta.name || m[1]).replace(/[\r\n"]/g, '');
      const inline = !q.has('dl') && INLINE.test(typ);
      const kopf = {
        'Content-Type': inline ? typ : 'application/octet-stream',
        'Content-Disposition': (inline ? 'inline' : 'attachment') + '; filename="' + name.replace(/[^\x20-\x7e]/g, '_') + '"; filename*=UTF-8\'\'' + encodeURIComponent(name),
        'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400', 'Content-Security-Policy': 'sandbox', ...security,
      };
      const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (r && st.size) {
        let a = r[1] === '' ? Math.max(0, st.size - Number(r[2])) : Number(r[1]);
        let b = r[1] !== '' && r[2] !== '' ? Math.min(Number(r[2]), st.size - 1) : st.size - 1;
        if (a > b || a >= st.size) { res.writeHead(416, { 'Content-Range': 'bytes */' + st.size, ...security }); return res.end(); }
        res.writeHead(206, { ...kopf, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 });
        return req.method === 'HEAD' ? res.end() : fs.createReadStream(p, { start: a, end: b }).pipe(res);
      }
      res.writeHead(200, { ...kopf, 'Content-Length': st.size });
      return req.method === 'HEAD' ? res.end() : fs.createReadStream(p).pipe(res);
    }
  }

  if ((req.method === 'GET' || req.method === 'HEAD') && (url === '/' || url === '/index.html')) {
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag, ...security }); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-cache', ETag: etag, ...security });
    return res.end(req.method === 'HEAD' ? undefined : html);
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...security }); res.end('Nicht gefunden.');
}).listen(PORT, '0.0.0.0', () => {
  console.log(`Content-Planer läuft auf Port ${PORT}, Daten in ${DATA_DIR} (Revision ${team.rev})`);
  if (!PASSWORD) console.warn('WARNUNG: APP_PASSWORD fehlt. Der Planer wird erst ausgeliefert, wenn es gesetzt ist.');
  if (!process.env.DATA_DIR && !process.env.RAILWAY_VOLUME_MOUNT_PATH && process.env.RAILWAY_ENVIRONMENT) console.warn('WARNUNG: Kein Volume eingehängt. Stand und Dateien gehen beim nächsten Deploy verloren.');
});
