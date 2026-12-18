// Blockforge dedicated server. No dependencies: needs only Node.js 16+.
//   node server.js            (then open http://localhost:3000)
//   PORT=8080 node server.js  (custom port)
// It serves bbb.html and relays players over WebSocket. Block edits are saved in world.json.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const PORT = +process.env.PORT || 3000;
const MAX = 7;                       // players at once (ids 1..7)
const H = 64, LIMIT = 1000000;
const HOTBAR = [1, 3, 2, 8, 5, 9, 10, 11, 4];
const GAME = path.join(__dirname, 'bbb.html');
const SAVE = path.join(__dirname, 'world.json');

/* ---------- world edits (terrain itself is regenerated from the shared seed) ---------- */
const edits = new Map();             // "x,y,z" -> block id
try { for (const e of JSON.parse(fs.readFileSync(SAVE, 'utf8'))) edits.set(e[0] + ',' + e[1] + ',' + e[2], e[3]); } catch {}
let dirty = false;
setInterval(() => {
  if (!dirty) return;
  dirty = false;
  fs.writeFile(SAVE, JSON.stringify([...edits].map(([k, b]) => [...k.split(',').map(Number), b])), () => {});
}, 10000);
process.on('SIGINT', () => { if (dirty) fs.writeFileSync(SAVE, JSON.stringify([...edits].map(([k, b]) => [...k.split(',').map(Number), b]))); process.exit(0); });

/* ---------- http: serves the game ---------- */
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/' || url === '/index.html' || url === '/bbb.html') {
    fs.readFile(GAME, (err, data) => {
      if (err) { res.writeHead(500); res.end('bbb.html not found next to server.js'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(data);
    });
  } else if (url === '/health') { res.writeHead(200); res.end('ok'); }
  else { res.writeHead(404); res.end('Not found'); }
});

/* ---------- minimal WebSocket (RFC 6455) so no npm install is needed ---------- */
function makeWs(socket) {
  const ws = { open: true, onmessage: null, onclose: null };
  let buf = Buffer.alloc(0), frag = null;
  const frame = (op, b) => {
    const n = b.length; let h;
    if (n < 126) h = Buffer.from([0x80 | op, n]);
    else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2); }
    else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
    socket.write(Buffer.concat([h, b]));
  };
  ws.send = s => { if (ws.open) frame(1, Buffer.from(s)); };
  ws.close = () => { if (!ws.open) return; ws.open = false; try { socket.end(); } catch {} ws.onclose && ws.onclose(); };
  socket.on('data', d => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (buf.length < 2) return;
      const fin = buf[0] & 128, op = buf[0] & 15, masked = buf[1] & 128;
      let len = buf[1] & 127, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (!masked || len > 262144) { ws.close(); return; }
      if (buf.length < off + 4 + len) return;
      const mask = buf.subarray(off, off + 4), p = Buffer.alloc(len);
      for (let i = 0; i < len; i++) p[i] = buf[off + 4 + i] ^ mask[i & 3];
      buf = buf.subarray(off + 4 + len);
      if (op === 8) { ws.close(); return; }
      if (op === 9) { frame(10, p.subarray(0, 125)); continue; }
      if (op === 1 || op === 2) frag = [p]; else if (op === 0 && frag) frag.push(p); else continue;
      if (fin) { const s = Buffer.concat(frag).toString('utf8'); frag = null; ws.onmessage && ws.onmessage(s); }
    }
  });
  socket.on('close', () => ws.close());
  socket.on('error', () => ws.close());
  return ws;
}
server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  handle(makeWs(socket));
});

/* ---------- game logic ---------- */
const players = new Map();           // id -> {ws, name, seen, n}
const clock = () => (8.5 + Date.now() / 1000 * .14) % 24;   // same formula as the game's public server
const clean = (n, id) => String(n || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 14) || ('Player ' + (id + 1));
const broadcast = (m, except) => { const s = JSON.stringify(m); for (const [id, p] of players) if (id !== except) p.ws.send(s); };
const num = v => typeof v === 'number' && Number.isFinite(v);
const validEdit = m => Number.isInteger(m.x) && Number.isInteger(m.y) && Number.isInteger(m.z) &&
  Math.abs(m.x) <= LIMIT && Math.abs(m.z) <= LIMIT && m.y >= 1 && m.y < H && (m.b === 0 || HOTBAR.includes(m.b));

function handle(ws) {
  let id = 0;
  ws.onmessage = s => {
    let m; try { m = JSON.parse(s); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello' && !id) {
      for (let i = 1; i <= MAX; i++) if (!players.has(i)) { id = i; break; }
      if (!id) { ws.send('{"t":"full"}'); setTimeout(() => ws.close(), 300); return; }
      const name = clean(m.name, id);
      const all = [...edits].map(([k, b]) => [...k.split(',').map(Number), b]);
      for (let i = 0; i < all.length; i += 500) ws.send(JSON.stringify({ t: 'chunk', e: all.slice(i, i + 500) }));
      ws.send(JSON.stringify({ t: 'welcome', id, time: clock(), players: [...players].map(([k, p]) => ({ id: k, name: p.name })) }));
      players.set(id, { ws, name, seen: Date.now(), n: 0 });
      broadcast({ t: 'join', id, name }, id);
      console.log(`+ ${name} (#${id}) joined, ${players.size} online`);
      return;
    }
    const me = players.get(id); if (!me) return;
    me.seen = Date.now();
    if (++me.n > 400) return;        // flood guard, reset every second
    if (m.t === 'pos' && [m.x, m.y, m.z, m.yaw, m.pitch].every(num)) {
      broadcast({ t: 'pos', id, x: m.x, y: m.y, z: m.z, yaw: m.yaw, pitch: m.pitch, c: m.c ? 1 : 0 }, id);
    } else if (m.t === 'edit' && validEdit(m)) {
      edits.set(m.x + ',' + m.y + ',' + m.z, m.b); dirty = true;
      broadcast({ t: 'edit', x: m.x, y: m.y, z: m.z, b: m.b });   // sender included, so everyone ends with the same order
    }
  };
  ws.onclose = () => {
    if (!id || !players.has(id)) return;
    const p = players.get(id); players.delete(id);
    broadcast({ t: 'leave', id });
    console.log(`- ${p.name} (#${id}) left, ${players.size} online`);
  };
}
setInterval(() => { for (const p of players.values()) p.n = 0; }, 1000);
setInterval(() => {
  broadcast({ t: 'time', time: clock() });
  const now = Date.now();
  for (const p of [...players.values()]) if (now - p.seen > 30000) p.ws.close();
}, 2000);

server.listen(PORT, () => {
  console.log('Blockforge server running on port ' + PORT);
  console.log('Open http://localhost:' + PORT + '  (friends on your Wi-Fi: http://<your-LAN-IP>:' + PORT + ')');
});
