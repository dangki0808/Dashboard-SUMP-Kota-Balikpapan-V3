/**
 * Layanan API Umpan Balik Pengguna DASHBOARD SUMP Kota Balikpapan
 * Cloudflare Worker yang menyimpan masukan dan tanggapan sebagai file JSON di repositori GitHub.
 *
 * Token GitHub HANYA disimpan sebagai secret di Worker, tidak pernah dikirim ke peramban.
 *
 * Variabel (Settings → Variables):
 *   GITHUB_REPO     akun/nama-repo data, mis. "bappeda-bpn/sump-umpan-balik-data" (disarankan privat)
 *   GITHUB_BRANCH   cabang, bawaan "main"
 *   DATA_PATH       lokasi file, bawaan "data/umpan-balik.json"
 *   ALLOWED_ORIGIN  asal DASHBOARD, mis. "https://bappeda-bpn.github.io" (pisahkan koma bila lebih dari satu)
 *   MODERASI        "1" (bawaan): masukan baru tampil publik setelah disetujui admin; "0": langsung tampil
 * Secret (Settings → Variables → Encrypt):
 *   GITHUB_TOKEN    fine-grained token, akses hanya ke repo data, izin Contents: Read and write
 *   ADMIN_KEYS      daftar "Nama:kunci" dipisah koma, mis. "Rina Dishub:k9F...,Tim Bappeda:Qw7..."
 *   TURNSTILE_SECRET (opsional) kunci rahasia Cloudflare Turnstile untuk anti-bot
 * Binding opsional:
 *   TRAFFIC         KV namespace untuk hitungan kunjungan dan pembatas laju kiriman
 * Cron opsional (Triggers → Cron, mis. "0 16 * * *"): menyalin rekap kunjungan ke data/kunjungan.json di repo.
 */

const KLASTER = ['masyarakat', 'gedsi', 'umkm', 'akademisi', 'pemda'];
const KEC = ['Balikpapan Barat', 'Balikpapan Utara', 'Balikpapan Tengah', 'Balikpapan Kota', 'Balikpapan Selatan', 'Balikpapan Timur', 'Seluruh kota', 'Luar Balikpapan'];
const STATUS = ['baru', 'ditinjau', 'ditanggapi', 'ditindaklanjuti', 'ditutup'];
const KODE_RE = /^UB-\d{6}-[A-Z0-9]{4}$/;
const MAKS_PER_JAM = 6;

let CACHE = null; // {at, doc, sha}

export default {
  async fetch(req, env, ctx) {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    try {
      const r = await route(req, env, ctx, url);
      for (const [k, v] of Object.entries(cors)) r.headers.set(k, v);
      return r;
    } catch (e) {
      const status = e.status || 500;
      return json({ galat: status === 500 ? 'Terjadi kesalahan di server.' : e.message }, status, cors);
    }
  },
  async scheduled(_ev, env, ctx) {
    if (!env.TRAFFIC) return;
    ctx.waitUntil(snapshotTraffic(env));
  }
};

async function route(req, env, ctx, url) {
  const p = url.pathname.replace(/\/+$/, '');
  if (req.method === 'GET' && p === '/api/masukan') {
    const { doc } = await load(env);
    const mod = (env.MODERASI ?? '1') !== '0';
    return json({ masukan: doc.masukan.filter(r => r.boleh_tampil && (mod ? r.tampil : r.tampil !== false)).map(pub) }, 200, {}, 30);
  }
  if (req.method === 'GET' && p === '/api/statistik') {
    const { doc } = await load(env);
    const s = stats(doc.masukan);
    if (env.TRAFFIC) s.kunjungan = await traffic(env);
    return json(s, 200, {}, 30);
  }
  if (req.method === 'GET' && p === '/api/lacak') {
    const kode = String(url.searchParams.get('kode') || '').toUpperCase();
    if (!KODE_RE.test(kode)) throw err(400, 'Format kode tidak sah.');
    const { doc } = await load(env);
    const r = doc.masukan.find(x => x.id === kode);
    if (!r) throw err(404, 'Kode tidak ditemukan.');
    return json(pub(r));
  }
  if (req.method === 'POST' && p === '/api/kunjungan') {
    if (env.TRAFFIC) ctx.waitUntil(hit(env));
    return json({ ok: true });
  }
  if (req.method === 'POST' && p === '/api/masukan') return create(req, env);
  if (p.startsWith('/api/admin/')) {
    const who = admin(req, env);
    if (req.method === 'GET' && p === '/api/admin/masukan') {
      const { doc } = await load(env, true);
      return json({ admin: who, masukan: doc.masukan });
    }
    if (req.method === 'POST' && p === '/api/admin/tanggapan') return respond(req, env, who);
  }
  throw err(404, 'Alamat tidak dikenal.');
}

// ---------- kiriman masukan ----------
async function create(req, env) {
  const b = await body(req);
  if (b.website) return json({ kode: 'UB-000000-0000' }); // honeypot: bot diam-diam diabaikan
  if (env.TURNSTILE_SECRET) await turnstile(env, b.turnstile, req);
  if (env.TRAFFIC) await rateLimit(env, req);
  const str = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, n);
  if (!KLASTER.includes(b.klaster)) throw err(400, 'Klaster tidak sah.');
  const deskripsi = str(b.deskripsi, 3000);
  if (deskripsi.length < 20) throw err(400, 'Deskripsi minimal 20 karakter.');
  if (b.setuju !== true) throw err(400, 'Persetujuan pengolahan data diperlukan.');
  if (!['L', 'P'].includes(b.gender)) throw err(400, 'Pilih jenis kelamin.');
  const now = new Date();
  const rec = {
    id: kode(now),
    dibuat: now.toISOString(),
    klaster: b.klaster,
    subklaster: str(b.subklaster, 80),
    organisasi: str(b.organisasi, 120),
    kecamatan: KEC.includes(b.kecamatan) ? b.kecamatan : 'Seluruh kota',
    gender: b.gender,
    kpi: [...new Set((Array.isArray(b.kpi) ? b.kpi : []).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 16))],
    kata_kunci: [...new Set((Array.isArray(b.kata_kunci) ? b.kata_kunci : []).map(x => str(x, 40)).filter(Boolean))].slice(0, 6),
    deskripsi,
    referensi: str(b.referensi, 500),
    nama: str(b.nama, 80),
    kontak: str(b.kontak, 120),
    boleh_tampil: b.boleh_tampil !== false,
    setuju: true,
    status: 'baru',
    tampil: (env.MODERASI ?? '1') === '0' && b.boleh_tampil !== false,
    tanggapan: [],
    tindak_lanjut: '',
    riwayat: []
  };
  await mutate(env, doc => { doc.masukan.push(rec); }, `Masukan baru ${rec.id} (${rec.klaster})`);
  return json({ kode: rec.id }, 201);
}

// ---------- tanggapan admin ----------
async function respond(req, env, who) {
  const b = await body(req);
  if (!KODE_RE.test(String(b.id || ''))) throw err(400, 'Kode tidak sah.');
  if (!STATUS.includes(b.status)) throw err(400, 'Status tidak sah.');
  const teks = String(b.tanggapan || '').trim().slice(0, 3000);
  let out = null;
  await mutate(env, doc => {
    const r = doc.masukan.find(x => x.id === b.id);
    if (!r) throw err(404, 'Masukan tidak ditemukan.');
    const waktu = new Date().toISOString();
    const lama = { status: r.status, tampil: r.tampil };
    if (teks) r.tanggapan.push({ oleh: who, waktu, teks, status: b.status });
    r.status = b.status;
    r.tampil = !!b.tampil && r.boleh_tampil;
    r.tindak_lanjut = String(b.tindak_lanjut || '').trim().slice(0, 300);
    r.riwayat.push({ oleh: who, waktu, ubah: `status ${lama.status}→${r.status}; tampil ${lama.tampil ? 'ya' : 'tidak'}→${r.tampil ? 'ya' : 'tidak'}${teks ? '; tanggapan ditambahkan' : ''}` });
    out = r;
  }, `Tanggapan ${b.id} oleh ${who}`);
  return json({ masukan: out });
}

// ---------- penyimpanan di GitHub ----------
function gh(env, path, init = {}) {
  return fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'sump-umpan-balik-worker',
      ...(init.body ? { 'Content-Type': 'application/json' } : {})
    }
  });
}
const dataPath = env => env.DATA_PATH || 'data/umpan-balik.json';
const branch = env => env.GITHUB_BRANCH || 'main';

async function load(env, fresh = false) {
  if (!fresh && CACHE && Date.now() - CACHE.at < 20000) return CACHE;
  const r = await gh(env, `contents/${dataPath(env)}?ref=${encodeURIComponent(branch(env))}`);
  if (r.status === 404) return (CACHE = { at: Date.now(), doc: { versi: 1, masukan: [] }, sha: null });
  if (!r.ok) throw new Error('GitHub GET ' + r.status);
  const j = await r.json();
  let b64 = j.content;
  if (!b64) { // file > 1 MB: ambil lewat blob
    const rb = await gh(env, `git/blobs/${j.sha}`);
    if (!rb.ok) throw new Error('GitHub blob ' + rb.status);
    b64 = (await rb.json()).content;
  }
  const doc = JSON.parse(fromB64(b64));
  doc.masukan ||= [];
  return (CACHE = { at: Date.now(), doc, sha: j.sha });
}

async function mutate(env, fn, message) {
  for (let i = 0; i < 5; i++) {
    const { doc, sha } = await load(env, true);
    fn(doc);
    doc.diperbarui = new Date().toISOString();
    const r = await gh(env, `contents/${dataPath(env)}`, {
      method: 'PUT',
      body: JSON.stringify({ message, content: toB64(JSON.stringify(doc, null, 1) + '\n'), branch: branch(env), ...(sha ? { sha } : {}) })
    });
    if (r.ok) { const j = await r.json(); CACHE = { at: Date.now(), doc, sha: j.content.sha }; return; }
    if (r.status !== 409 && r.status !== 422) throw new Error('GitHub PUT ' + r.status);
    await new Promise(s => setTimeout(s, 300 + Math.random() * 700)); // tabrakan tulis: ulangi
  }
  throw err(503, 'Server sibuk. Coba lagi.');
}

// ---------- kunjungan dan pembatas laju (KV opsional) ----------
const hari = () => new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10); // WITA
async function hit(env) {
  for (const k of ['v:total', 'v:' + hari()]) await env.TRAFFIC.put(k, String((+(await env.TRAFFIC.get(k)) || 0) + 1));
}
async function traffic(env) {
  const total = +(await env.TRAFFIC.get('v:total')) || 0, hari_ini = +(await env.TRAFFIC.get('v:' + hari())) || 0;
  return { total, hari_ini };
}
async function snapshotTraffic(env) {
  const list = await env.TRAFFIC.list({ prefix: 'v:20' });
  const per_hari = {};
  for (const k of list.keys) per_hari[k.name.slice(2)] = +(await env.TRAFFIC.get(k.name)) || 0;
  const doc = { diperbarui: new Date().toISOString(), total: +(await env.TRAFFIC.get('v:total')) || 0, per_hari };
  const path = 'data/kunjungan.json';
  const cur = await gh(env, `contents/${path}?ref=${encodeURIComponent(branch(env))}`);
  const sha = cur.ok ? (await cur.json()).sha : undefined;
  await gh(env, `contents/${path}`, { method: 'PUT', body: JSON.stringify({ message: 'Rekap kunjungan ' + hari(), content: toB64(JSON.stringify(doc, null, 1)), branch: branch(env), ...(sha ? { sha } : {}) }) });
}
async function rateLimit(env, req) {
  const ip = req.headers.get('CF-Connecting-IP') || '0';
  const h = await sha256(ip + new Date().toISOString().slice(0, 13));
  const k = 'rl:' + h.slice(0, 24), n = +(await env.TRAFFIC.get(k)) || 0;
  if (n >= MAKS_PER_JAM) throw err(429, 'Terlalu banyak kiriman dari jaringan Anda. Coba lagi dalam satu jam.');
  await env.TRAFFIC.put(k, String(n + 1), { expirationTtl: 3700 });
}
async function turnstile(env, token, req) {
  const f = new FormData();
  f.append('secret', env.TURNSTILE_SECRET); f.append('response', String(token || ''));
  f.append('remoteip', req.headers.get('CF-Connecting-IP') || '');
  const r = await (await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: f })).json();
  if (!r.success) throw err(400, 'Verifikasi anti-bot gagal.');
}

// ---------- autentikasi admin ----------
function admin(req, env) {
  const tok = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!tok) throw err(401, 'Kunci admin diperlukan.');
  for (const pair of String(env.ADMIN_KEYS || '').split(',')) {
    const i = pair.lastIndexOf(':');
    if (i < 1) continue;
    const name = pair.slice(0, i).trim(), key = pair.slice(i + 1).trim();
    if (key.length >= 16 && safeEq(tok, key)) return name;
  }
  throw err(401, 'Kunci admin salah.');
}
function safeEq(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0;
}

// ---------- utilitas ----------
function pub(r) {
  return { id: r.id, dibuat: r.dibuat, klaster: r.klaster, subklaster: r.subklaster, kecamatan: r.kecamatan, kpi: r.kpi, kata_kunci: r.kata_kunci,
    deskripsi: r.deskripsi, referensi: r.referensi, status: r.status, tindak_lanjut: r.tindak_lanjut, simulasi: !!r.simulasi,
    tanggapan: (r.tanggapan || []).map(t => ({ oleh: 'Tim SUMP', waktu: t.waktu, teks: t.teks, status: t.status })) };
}
function stats(all) {
  const s = { total: all.length, klaster: {}, kecamatan: {}, kpi: {}, status: {}, matriks: {}, kata: {}, bulan: {}, gender: {}, gender_klaster: {}, ditanggapi: 0, median_jam: null };
  const jam = [];
  for (const r of all) {
    s.klaster[r.klaster] = (s.klaster[r.klaster] || 0) + 1;
    s.kecamatan[r.kecamatan] = (s.kecamatan[r.kecamatan] || 0) + 1;
    s.status[r.status] = (s.status[r.status] || 0) + 1;
    const m = s.matriks[r.klaster] ||= {}; m[r.kecamatan] = (m[r.kecamatan] || 0) + 1;
    for (const k of r.kpi || []) s.kpi[k] = (s.kpi[k] || 0) + 1;
    const b = String(r.dibuat).slice(0, 7); s.bulan[b] = (s.bulan[b] || 0) + 1;
    if (r.gender) { s.gender[r.gender] = (s.gender[r.gender] || 0) + 1; const g = s.gender_klaster[r.klaster] ||= {}; g[r.gender] = (g[r.gender] || 0) + 1; }
    if (r.tanggapan?.length) { s.ditanggapi++; jam.push((new Date(r.tanggapan[0].waktu) - new Date(r.dibuat)) / 36e5); }
    if (r.tampil) for (const w of r.kata_kunci || []) { const t = w.toLowerCase(); s.kata[t] = (s.kata[t] || 0) + 1; }
  }
  jam.sort((a, b) => a - b); if (jam.length) s.median_jam = jam[Math.floor(jam.length / 2)];
  return s;
}
function kode(d) {
  const A = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', p = n => String(n).padStart(2, '0');
  const w = new Date(d.getTime() + 8 * 36e5);
  let r = ''; for (const x of crypto.getRandomValues(new Uint8Array(4))) r += A[x % A.length];
  return `UB-${String(w.getUTCFullYear()).slice(2)}${p(w.getUTCMonth() + 1)}${p(w.getUTCDate())}-${r}`;
}
async function body(req) {
  const t = await req.text();
  if (t.length > 20000) throw err(413, 'Kiriman terlalu besar.');
  try { return JSON.parse(t || '{}'); } catch { throw err(400, 'Format kiriman tidak sah.'); }
}
function corsHeaders(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin);
  return {
    ...(ok ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}
function json(o, status = 200, extra = {}, maxAge = 0) {
  return new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store', ...extra } });
}
function err(status, message) { const e = new Error(message); e.status = status; return e; }
function toB64(s) { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(o); }
function fromB64(s) { const bin = atob(s.replace(/\s/g, '')); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder().decode(u); }
async function sha256(s) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join(''); }
