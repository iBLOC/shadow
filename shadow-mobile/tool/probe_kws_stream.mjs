// 真机探针：设备本地 neuron 的**流式** KWS 口（WS /v1/audio/kws/stream）。
//
// ⚠️ **为什么自己手搓帧** —— Node 内置的 WebSocket（undici）**带不了自定义头**
// ⇒ ⇒ 而那一面**有门**（读门认 shadow key 或 admin token）⇒ ⇒ 不带头 ⇒ ⇒
// ⇒ ⇒ 握手就 401 ⇒ ⇒ ⇒ 所以这里用裸 socket 手搓握手 ＋ 帧。
//
// 用法：
//   node probe_kws_stream.mjs --url ws://127.0.0.1:42000/v1/audio/kws/stream \
//        --wav xiaoying_tts.wav --token <admin token>
//
// 退出码：0＝命中；2＝连不上（判不了）；3＝连上了但没命中。
import net from 'node:net';
import crypto from 'node:crypto';
import fs from 'node:fs';

function arg(name, fallback = '') {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
}

const url = arg('url', 'ws://127.0.0.1:42000/v1/audio/kws/stream');
const wavPath = arg('wav');
const token = arg('token', process.env.KWS_DOOR_TOKEN || '');
const u = new URL(url);

// ⚠️ WAV 头按 chunk 走（固定偏移会读出垃圾）
// ⚠️ **不是 WAV ⇒ ⇒ 当裸 PCM**（16 kHz／单声道／16 bit）—— 麦克风原件就是这么落的盘。
function pcmOf(b) {
  if (b.length < 4 || b.toString('ascii', 0, 4) !== 'RIFF') {
    return { pcm: b, sr: 16000, ch: 1, bits: 16 };
  }
  let off = 12, dataOff = -1, dataLen = 0, sr = 0, ch = 0, bits = 0;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4);
    const size = b.readUInt32LE(off + 4);
    if (id === 'fmt ') { ch = b.readUInt16LE(off + 10); sr = b.readUInt32LE(off + 12); bits = b.readUInt16LE(off + 22); }
    if (id === 'data') { dataOff = off + 8; dataLen = size; break; }
    off += 8 + size + (size % 2);
  }
  if (dataOff < 0) throw new Error('WAV 里没有 data chunk');
  return { pcm: b.subarray(dataOff, dataOff + dataLen), sr, ch, bits };
}

function frame(opcode, payload) {
  const len = payload.length;
  const head = [];
  head.push(0x80 | opcode);
  if (len < 126) head.push(0x80 | len);
  else if (len < 65536) { head.push(0x80 | 126, (len >> 8) & 0xff, len & 0xff); }
  else {
    head.push(0x80 | 127);
    const hi = Math.floor(len / 2 ** 32);
    head.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
    head.push((len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff);
  }
  const mask = crypto.randomBytes(4);
  const body = Buffer.from(payload);
  for (let i = 0; i < body.length; i++) body[i] ^= mask[i % 4];
  return Buffer.concat([Buffer.from(head), mask, body]);
}

const sock = net.connect({ host: u.hostname, port: Number(u.port || 80) });
let handshakeDone = false;
let buf = Buffer.alloc(0);
let hits = 0;
let fed = 0;

function onHttpHead(head) {
  const status = head.split('\r\n')[0];
  console.log('HANDSHAKE ' + status);
  if (!/ 101 /.test(status)) {
    console.log('BODY ' + head.split('\r\n\r\n').slice(1).join('\r\n\r\n').slice(0, 400));
    process.exit(2);
  }
}

function onWsFrames() {
  while (buf.length >= 2) {
    const op = buf[0] & 0x0f;
    const masked = (buf[1] & 0x80) !== 0;
    let len = buf[1] & 0x7f;
    let off = 2;
    if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
    let maskKey = null;
    if (masked) { if (buf.length < off + 4) return; maskKey = buf.subarray(off, off + 4); off += 4; }
    if (buf.length < off + len) return;
    const payload = Buffer.from(buf.subarray(off, off + len));
    buf = buf.subarray(off + len);
    if (maskKey) for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i % 4];
    if (op === 0x8) { console.log('WS CLOSE fed=' + fed + ' hits=' + hits); process.exit(hits > 0 ? 0 : 3); }
    if (op === 0x9) { sock.write(frame(0xa, payload)); continue; }
    if (op === 0x1 || op === 0x2) {
      const text = payload.toString('utf8');
      console.log('MSG ' + text);
      try { const j = JSON.parse(text); if (Array.isArray(j.hits)) hits += j.hits.length; } catch (e) {}
    }
  }
}

sock.on('connect', () => {
  const key = crypto.randomBytes(16).toString('base64');
  const lines = [
    'GET ' + (u.pathname + u.search) + ' HTTP/1.1',
    'Host: ' + u.host,
    'Upgrade: websocket',
    'Connection: Upgrade',
    'Sec-WebSocket-Key: ' + key,
    'Sec-WebSocket-Version: 13',
  ];
  if (token) lines.push('X-Admin-Token: ' + token);
  sock.write(lines.join('\r\n') + '\r\n\r\n');
});

sock.on('data', (d) => {
  buf = Buffer.concat([buf, d]);
  if (!handshakeDone) {
    const idx = buf.indexOf('\r\n\r\n');
    if (idx < 0) return;
    onHttpHead(buf.subarray(0, idx).toString('utf8'));
    buf = buf.subarray(idx + 4);
    handshakeDone = true;
    if (!wavPath) { console.log('NO_WAV (只验握手)'); setTimeout(() => process.exit(2), 500); return; }
    const { pcm, sr, ch, bits } = pcmOf(fs.readFileSync(wavPath));
    console.log('WAV sr=' + sr + ' ch=' + ch + ' bits=' + bits + ' pcmBytes=' + pcm.length + ' secs=' + (pcm.length / (sr * ch * bits / 8)).toFixed(3));
    sock.write(frame(0x1, Buffer.from(JSON.stringify({ model: '', keywords: '', sample_rate: sr }), 'utf8')));
    const chunk = Math.round(sr * 0.1) * (ch * bits / 8);
    let i = 0;
    const timer = setInterval(() => {
      if (i >= pcm.length) {
        clearInterval(timer);
        setTimeout(() => sock.write(frame(0x1, Buffer.from(JSON.stringify({ finish: true }), 'utf8'))), 300);
        return;
      }
      const slice = pcm.subarray(i, Math.min(i + chunk, pcm.length));
      i += chunk;
      fed += slice.length;
      sock.write(frame(0x2, slice));
    }, 100);
  }
  onWsFrames();
});

sock.on('error', (e) => { console.log('SOCKET ERROR ' + e.message); process.exit(2); });
// ⚠️ **退出码看的是「有没有命中」** —— 服务端收尾后可能只发 FIN 不发 Close 帧
// ⇒ ⇒ 不许因为「没收到 Close 帧」就把**已命中**判成红 ⇒ ⇒ ⇒ 那是尺子坏了。
setTimeout(() => { console.log('TIMEOUT fed=' + fed + ' hits=' + hits); process.exit(hits > 0 ? 0 : 3); }, 60000);
