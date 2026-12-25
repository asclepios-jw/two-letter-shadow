/* 두 글자의 윤곽을 겹쳐 깎아 입체를 만든다. 화면과 node 시험이 같은 코드를 쓴다.
   축: x = 첫 글자의 가로(앞에서 본 오른쪽), z = 둘째 글자의 가로, y = 높이(격자에서는 아래로 자란다) */
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.Engine = make(); })(this, function () {
  'use strict';
  const H = 88, PAD = 4, WMAX = 97, S = 4;               // 글자 높이(칸), 여백, 가장 넓은 폭, 한 칸을 나누는 수
  const NX = WMAX + PAD * 2, PLATE = 4, R = 1.5;         // 가로 칸 수, 받침 두께, 이음 굵기의 반(칸)
  const ALLOWED = /^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9]$/;

  /* 1차원 거리 변환을 두 번 해서 가장 가까운 칸까지의 거리를 얻는다 (Felzenszwalb) */
  function edt(on, w, h) {
    const n = Math.max(w, h), INF = 1e9, g = new Float32Array(w * h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    const line = m => {
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < m; q++) { let s; do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
      for (let q = 0, j = 0; q < m; q++) { while (z[j + 1] < q) j++; d[q] = (q - v[j]) ** 2 + f[v[j]]; }
    };
    for (let i = 0; i < g.length; i++) g[i] = on[i] ? 0 : 1e7;
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; line(h); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; line(w); for (let x = 0; x < w; x++) g[y * w + x] = Math.sqrt(d[x]); }
    return g;
  }

  /* 글자 그림(알파)을 위아래가 꽉 차게 늘여 놓고, 칸마다 윤곽까지의 거리(안쪽이 +)를 잰다 */
  function fit(m, NY) {
    let x0 = m.w, x1 = -1, y0 = m.h, y1 = -1;
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x] > 127) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) throw Error('빈 글자');
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, W = Math.min(WMAX, bw * H / bh), stretch = (H / bh) / (W / bw);
    const w = NX * S, h = NY * S, on = new Uint8Array(w * h), off = new Uint8Array(w * h), left = (NX - W) / 2 * S;
    const at = (x, y) => x < 0 || y < 0 || x >= m.w || y >= m.h ? 0 : m.a[y * m.w + x];
    for (let y = 0; y < h; y++) {
      const v = (y + .5 - PAD * S) / (H * S); if (v < 0 || v > 1) continue;
      const sy = y0 + v * bh - .5, iy = Math.floor(sy), fy = sy - iy;
      for (let x = 0; x < w; x++) {
        const u = (x + .5 - left) / (W * S); if (u < 0 || u > 1) continue;
        const sx = x0 + u * bw - .5, ix = Math.floor(sx), fx = sx - ix;
        if ((at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy > 127) on[y * w + x] = 1;
      }
    }
    for (let i = 0; i < on.length; i++) off[i] = 1 - on[i];
    const o = edt(on, w, h), n = edt(off, w, h), d = new Float32Array(NX * NY), sd = i => on[i] ? n[i] - .5 : .5 - o[i];
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const i = (y * S + 1) * w + x * S + 1; d[y * NX + x] = (sd(i) + sd(i + 1) + sd(i + w) + sd(i + w + 1)) / 4 / S; }
    return { d, W, stretch, fine: on, fw: w, fh: h };
  }

  const segDist = (px, py, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(px - ax - t * vx, py - ay - t * vy); };

  /* 한 글자에만 획이 있는 높이에서는 다른 글자의 그림자까지 사라진다. 빈 줄에 가는 기둥을 세워 막는다 */
  function posts(d, other, NY) {
    const ink = (f, y) => { for (let x = 0; x < NX; x++) if (f[y * NX + x] > .3) return true; return false; };
    let n = 0;
    for (let y = PAD; y < PAD + H; y++) {
      if (ink(d, y)) continue;
      const a = y; while (y < PAD + H && !ink(d, y)) y++;
      const b = y - 1; let need = false; for (let k = a; k <= b; k++) if (ink(other, k)) need = true;
      if (!need) continue;
      const up = a - 1, down = b + 1; if (up < PAD || down >= PAD + H) continue;   // 위아래 끝은 높이를 맞췄으므로 비지 않는다
      let best = 1e9, p = 0, q = 0;
      for (let i = 0; i < NX; i++) if (d[up * NX + i] > 0) for (let j = 0; j < NX; j++) if (d[down * NX + j] > 0) { const c = Math.abs(i - j) * 10 + Math.abs(i + j - NX) / 2; if (c < best) { best = c; p = i; q = j; } }
      for (let k = Math.max(0, up - 3); k <= down + 3; k++) for (let x = 0; x < NX; x++) { const i = k * NX + x, v = R - segDist(x, k, p, up - 1, q, down + 1); if (v > d[i]) d[i] = v; }
      n++;
    }
    return n;
  }

  /* 여섯 방향으로 이어진 덩어리에 번호를 붙인다 */
  function label(f, NY) {
    const N = f.length, L = NX * NX, id = new Int32Array(N), size = [0], st = [];
    for (let s = 0; s < N; s++) {
      if (f[s] <= 0 || id[s]) continue;
      const c = size.length; let n = 0; id[s] = c; st.push(s);
      while (st.length) { const i = st.pop(); n++; for (const j of [i - 1, i + 1, i - NX, i + NX, i - L, i + L]) if (f[j] > 0 && !id[j]) { id[j] = c; st.push(j); } }
      size.push(n);
    }
    return { id, size };
  }
  // 배열 순서: f[y*NX*NX + z*NX + x]
  function shadows(f, NY) {
    const a = new Uint8Array(NX * NY), b = new Uint8Array(NX * NY); let i = 0;
    for (let y = 0; y < NY; y++) for (let z = 0; z < NX; z++) for (let x = 0; x < NX; x++, i++) if (f[i] > 0) { a[y * NX + x] = 1; b[y * NX + z] = 1; }
    return [a, b];
  }
  function iou(s, d) { let u = 0, n = 0; for (let i = PAD * NX; i < (PAD + H) * NX; i++) { const t = d[i] > 0; if (t || s[i]) u++; if (t && s[i]) n++; } return u ? n / u : 1; }

  /* 다른 조각이 이미 같은 그림자를 내는 조각은 버린다. 그림자는 그대로다 */
  function prune(f, NY) {
    const { id, size } = label(f, NY), n = size.length, L = NX * NX, per = Array.from({ length: n }, () => new Set()), cnt = new Uint16Array(NX * NY * 2), kill = new Uint8Array(n);
    if (n <= 2) return 0;
    for (let y = 0, i = 0; y < NY; y++) for (let z = 0; z < NX; z++) for (let x = 0; x < NX; x++, i++) if (id[i]) { per[id[i]].add(y * NX + x); per[id[i]].add(NX * NY + y * NX + z); }
    for (const s of per) for (const p of s) cnt[p]++;
    let gone = 0;
    for (const c of size.map((_, i) => i).slice(1).sort((a, b) => size[a] - size[b])) {
      let need = false; if (size[c] > 12) for (const p of per[c]) if (cnt[p] < 2) { need = true; break; }
      if (need) continue; kill[c] = 1; gone++; for (const p of per[c]) cnt[p]--;
    }
    if (gone) for (let i = 0; i < f.length; i++) if (kill[id[i]]) f[i] = -.5;
    return gone;
  }

  /* 떨어진 조각을 가는 막대로 잇는다. 두 그림자에 덜 드러나는 길을 찾는다(다익스트라) */
  function join(f, da, db, NY, seed) {
    const L = NX * NX, N = f.length, dist = new Int32Array(N), from = new Int32Array(N); let bars = 0;
    for (; bars < 60; bars++) {
      const { id, size } = label(f, NY); if (size.length <= 2) break;
      let main = seed >= 0 ? id[seed] : 0; if (!main) for (let c = 1; c < size.length; c++) if (!main || size[c] > size[main]) main = c;
      const [sa, sb] = shadows(f, NY), costA = new Uint8Array(NX * NY), costB = new Uint8Array(NX * NY);
      for (let i = 0; i < costA.length; i++) { costA[i] = !sa[i] ? 14 : da[i] < R ? 3 : 0; costB[i] = !sb[i] ? 14 : db[i] < R ? 3 : 0; }
      dist.fill(1e9); const B = 32, q = Array.from({ length: B }, () => []); let left = 0;
      for (let i = 0; i < N; i++) if (id[i] === main) { dist[i] = 0; from[i] = -1; let edge = false; for (const j of [i - 1, i + 1, i - NX, i + NX, i - L, i + L]) if (id[j] !== main) edge = true; if (edge) { q[0].push(i); left++; } }
      let hit = -1;
      for (let c = 0; left && hit < 0; c++) {
        const b = q[c % B];
        while (b.length) {
          const i = b.pop(); left--; if (dist[i] !== c) continue; if (id[i] && id[i] !== main) { hit = i; break; }
          const y = Math.floor(i / L), z = Math.floor(i / NX) % NX, x = i % NX;
          for (const [j, yy, zz, xx] of [[i - 1, y, z, x - 1], [i + 1, y, z, x + 1], [i - NX, y, z - 1, x], [i + NX, y, z + 1, x], [i - L, y - 1, z, x], [i + L, y + 1, z, x]]) {
            if (xx < 2 || zz < 2 || yy < 2 || xx >= NX - 2 || zz >= NX - 2 || yy >= NY - 2) continue;
            const k = c + 1 + costA[yy * NX + xx] + costB[yy * NX + zz]; if (k < dist[j]) { dist[j] = k; from[j] = i; q[k % B].push(j); left++; }
          }
        }
      }
      if (hit < 0) break;
      for (let i = hit; i >= 0; i = from[i]) {
        const y = Math.floor(i / L), z = Math.floor(i / NX) % NX, x = i % NX;
        for (let dy = -3; dy <= 3; dy++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
          const yy = y + dy, zz = z + dz, xx = x + dx; if (yy < 1 || zz < 1 || xx < 1 || yy >= NY - 1 || zz >= NX - 1 || xx >= NX - 1) continue;
          const v = R - Math.hypot(dx, dy, dz), j = yy * L + zz * NX + xx; if (v > f[j]) f[j] = v;
        }
      }
    }
    return bars;
  }

  /* 사면체로 나눠 겉면을 뽑는다. 이웃 칸이 같은 점을 함께 쓰므로 틈이 생기지 않는다 */
  const TETS = [[0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7]];
  function surface(f, NY, cy) {
    const L = NX * NX, step = [0, 1, NX, NX + 1, L, L + 1, L + NX, L + NX + 1], made = new Map(), pos = [], idx = [];
    for (let i = 0; i < f.length; i++) if (Math.abs(f[i]) < 1e-3) f[i] = -1e-3;
    const P = i => [i % NX, Math.floor(i / L), Math.floor(i / NX) % NX];
    const edge = (p, q) => {
      if (p > q) { const t = p; p = q; q = t; }
      const key = p * 8 + step.indexOf(q - p), old = made.get(key); if (old !== undefined) return old;
      const t = Math.max(.03, Math.min(.97, f[p] / (f[p] - f[q]))), a = P(p), b = P(q), n = pos.length / 3;
      pos.push(a[0] + (b[0] - a[0]) * t - (NX - 1) / 2, cy - a[1] - (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - (NX - 1) / 2); made.set(key, n); return n;
    };
    const tri = (a, b, c, inn, out) => {   // 바깥(값이 음수인 쪽)을 보게 감는다
      const [ax, ay, az, bx, by, bz, cx, cY, cz] = [a, b, c].flatMap(k => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]]);
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cY - ay, vz = cz - az, i = P(inn), o = P(out);
      const s = (uy * vz - uz * vy) * (o[0] - i[0]) - (uz * vx - ux * vz) * (o[1] - i[1]) + (ux * vy - uy * vx) * (o[2] - i[2]);
      s > 0 ? idx.push(a, b, c) : idx.push(a, c, b);
    };
    for (let y = 0; y < NY - 1; y++) for (let z = 0; z < NX - 1; z++) for (let x = 0; x < NX - 1; x++) {
      const i = y * L + z * NX + x; let n = 0; for (let k = 0; k < 8; k++) if (f[i + step[k]] > 0) n++;
      if (!n || n === 8) continue;
      for (const t of TETS) {
        const a = [], b = []; for (const k of t) (f[i + step[k]] > 0 ? a : b).push(i + step[k]);
        if (!a.length || !b.length) continue;
        if (a.length === 1) tri(edge(a[0], b[0]), edge(a[0], b[1]), edge(a[0], b[2]), a[0], b[0]);
        else if (b.length === 1) tri(edge(a[0], b[0]), edge(a[1], b[0]), edge(a[2], b[0]), a[0], b[0]);
        else { const p = edge(a[0], b[0]), q = edge(a[0], b[1]), r = edge(a[1], b[1]), s = edge(a[1], b[0]); tri(p, q, r, a[0], b[1]); tri(p, r, s, a[0], b[0]); }
      }
    }
    return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
  }

  /* 글자 그림 둘 → 입체와 잰 값. plate: 인쇄용 받침 */
  function build(ma, mb, opt = {}) {
    const NY = H + PAD * 2 + (opt.plate ? PLATE : 0), L = NX * NX, A = fit(ma, NY), B = fit(mb, NY), da = A.d.slice(), db = B.d.slice();
    const make = (a, b) => { const f = new Float32Array(L * NY); let i = 0; for (let y = 0; y < NY; y++) for (let z = 0; z < NX; z++) { const v = b[y * NX + z]; for (let x = 0; x < NX; x++, i++) { const u = a[y * NX + x]; f[i] = u < v ? u : v; } } return f; };
    const score = f => { const [s, t] = shadows(f, NY); return [iou(s, A.d), iou(t, B.d)]; };
    const raw = score(make(A.d, B.d)), n = posts(db, A.d, NY) + posts(da, B.d, NY), f = make(da, db);
    let seed = -1;
    if (opt.plate) {
      const hx = A.W / 2 + 2, hz = B.W / 2 + 2, c = (NX - 1) / 2, top = PAD + H - .8, bot = PAD + H + PLATE - .5;
      for (let y = PAD + H - 2; y < NY; y++) for (let z = 0; z < NX; z++) for (let x = 0; x < NX; x++) { const v = Math.min(hx - Math.abs(x - c), hz - Math.abs(z - c), y - top, bot - y), i = y * L + z * NX + x; if (v > f[i]) f[i] = v; }
      seed = (PAD + H + 1) * L + Math.floor(c) * NX + Math.floor(c);
    }
    const pieces = label(f, NY).size.length - 1, before = score(f), pruned = prune(f, NY), bars = join(f, da, db, NY, seed), after = score(f);
    const mesh = surface(f, NY, PAD + (H - 1) / 2), left = label(f, NY).size.length - 1;
    return { mesh, raw, before, after, posts: n, pieces, pruned, bars, left, stretch: [A.stretch, B.stretch], width: [A.W, B.W], fine: [A, B], plate: !!opt.plate };
  }

  /* 이진 STL. 높이 mm, z가 위 */
  function stl(mesh, mm) {
    const n = mesh.idx.length / 3, b = new ArrayBuffer(84 + n * 50), v = new DataView(b), k = mm / H, p = mesh.pos; v.setUint32(80, n, true);
    for (let t = 0, o = 84; t < n; t++, o += 50) {
      const c = [0, 1, 2].map(j => { const i = mesh.idx[t * 3 + j] * 3; return [p[i] * k, -p[i + 2] * k, p[i + 1] * k]; }), [a, d, e] = c;
      const u = d.map((x, i) => x - a[i]), w = e.map((x, i) => x - a[i]), nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...nn) || 1;
      [...nn.map(x => x / l), ...c.flat()].forEach((x, i) => v.setFloat32(o + i * 4, x, true));
    }
    return b;
  }

  /* 퀴즈 글자열. 바로 읽히지 않게만 가린다. 암호가 아니다 */
  const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const sum = a => a.reduce((s, x) => (s * 31 + x) & 0xffff, 7);
  function hide(two, salt = Math.floor(Math.random() * 4096)) {
    const c = [...two].map(x => x.charCodeAt(0)), k = sum(c) & 0xfff; let x = salt * 40503 + 977, o = [salt];
    for (const v of [c[0] >> 12 << 8 | c[1] >> 12, c[0] & 0xfff, c[1] & 0xfff, k]) { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; o.push(v ^ (x >> 12 & 0xfff)); }
    return o.map(v => ABC[v >> 6] + ABC[v & 63]).join('');
  }
  function reveal(s) {
    const m = /(?:^|q=|\s)([A-Za-z0-9_-]{10})(?:\s|$)/.exec(String(s).trim()); if (!m) return null;
    const v = [0, 2, 4, 6, 8].map(i => ABC.indexOf(m[1][i]) << 6 | ABC.indexOf(m[1][i + 1])); let x = v[0] * 40503 + 977;
    const [h, a, b, k] = v.slice(1).map(w => { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; return w ^ (x >> 12 & 0xfff); });
    const c = [(h >> 8) << 12 | a, (h & 15) << 12 | b], t = String.fromCharCode(...c);
    return (sum(c) & 0xfff) === k && [...t].every(ch => ALLOWED.test(ch)) ? t : null;
  }
  // 그림자로는 가릴 수 없는 것(O와 0, l과 I)은 같은 답으로 친다
  const same = (a, b) => { const n = c => { c = String(c).normalize('NFC').toUpperCase(); return c === '0' ? 'O' : c === '1' || c === 'L' || c === 'ㅣ' ? 'I' : c; }; return n(a) === n(b); };
  return { H, S, PAD, NX, WMAX, ALLOWED, build, stl, hide, reveal, same };
});
