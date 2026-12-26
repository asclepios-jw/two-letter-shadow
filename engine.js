/* 두 글자의 윤곽을 겹쳐 깎아 입체를 만든다. 화면과 node 시험이 같은 코드를 쓴다.
   축: x = 첫 글자의 가로(앞에서 본 오른쪽), z = 둘째 글자의 가로, y = 높이(격자에서는 아래로 자란다) */
(function (root, make) { const e = make(); e.source = `(${make})()`; if (typeof module === 'object') module.exports = e; else root.Engine = e; })(this, function () {
  'use strict';
  const H = 88, PAD = 4, WMAX = 97, S = 4;               // 글자 높이(칸), 여백, 가장 넓은 폭, 한 칸을 나누는 수
  const NX = WMAX + PAD * 2, PLATE = 4, R = 1.5;         // 가로 칸 수, 받침 두께, 이음 굵기의 반(칸)
  const FAR = 48;                                         // 가운데에서 빛 반대쪽 끝까지(칸)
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
      // 되도록 가장자리에 세운다. 한가운데 세우면 ㅡ가 ㅜ나 ㅗ로 읽힌다
      let best = 1e9, p = 0, q = 0;
      for (let i = 0; i < NX; i++) if (d[up * NX + i] > 0) for (let j = 0; j < NX; j++) if (d[down * NX + j] > 0) { const c = Math.abs(i - j) * 10 - Math.min(Math.abs(i + j - NX + 1) / 2, 40) + (d[up * NX + i - 2] > 0 && d[up * NX + i + 2] > 0 && d[down * NX + j - 2] > 0 && d[down * NX + j + 2] > 0 ? 0 : 25); if (c < best) { best = c; p = i; q = j; } }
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
  /* 칸마다 두 벽의 어느 칸에 그림자가 지는가. lamp가 있으면 그 거리(칸)에 놓인 점에서 빛이 퍼진다. 벽의 눈금은 빛에서 가장 먼 면에 맞춰, 덩어리가 글자보다 커지지 않게 한다 */
  function rays(NY, lamp) {
    const a = new Int32Array(NX * NX * NY), b = new Int32Array(NX * NX * NY), c = (NX - 1) / 2, m = PAD + (H - 1) / 2, q = (u, y) => { u = Math.round(u); y = Math.round(y); return u < 0 || y < 0 || u >= NX || y >= NY ? 0 : y * NX + u; }; let i = 0;
    for (let y = 0; y < NY; y++) for (let z = 0; z < NX; z++) for (let x = 0; x < NX; x++, i++) if (lamp) { const s = (lamp + FAR) / (lamp - z + c), t = (lamp + FAR) / (lamp + x - c); a[i] = q(c + (x - c) * s, m + (y - m) * s); b[i] = q(c + (z - c) * t, m + (y - m) * t); } else { a[i] = y * NX + x; b[i] = y * NX + z; }
    return [a, b];
  }
  function shadows(f, NY, [pa, pb], lamp) {
    const a = new Uint8Array(NX * NY), b = new Uint8Array(NX * NY); for (let i = 0; i < f.length; i++) if (f[i] > 0) { a[pa[i]] = 1; b[pb[i]] = 1; }
    if (lamp) for (const s of [a, b]) for (let k = 0; k < 2; k++) for (let i = NX; i < s.length - NX; i++) if (!s[i] && (s[i - 1] && s[i + 1] || s[i - NX] && s[i + NX])) s[i] = 1;   // 벌어진 눈금 사이를 메운다
    return [a, b];
  }
  function iou(s, d) { let u = 0, n = 0; for (let i = PAD * NX; i < (PAD + H) * NX; i++) { const t = d[i] > 0; if (t || s[i]) u++; if (t && s[i]) n++; } return u ? n / u : 1; }

  /* 그림자에 필요한 살만 비스듬한 띠로 남긴다. 줄마다 첫 글자의 모든 x와 둘째 글자의 모든 z가 적어도 한 번은 채워지므로 그림자는 그대로다 */
  function tangle(f, da, db, NY, A, B, seed, w) {
    const L = NX * NX, c = (NX - 1) / 2, p = seed * 2.399, za = new Float32Array(NX), xb = new Float32Array(NX), flip = seed % 2 ? -1 : 1;
    const near = (d, y, v) => { let best = -99, m = 1e9; for (let i = 0; i < NX; i++) if (d[y * NX + i] > 0 && Math.abs(i - v) < m) { m = Math.abs(i - v); best = i; } return best; };
    for (let y = 0; y < NY; y++) {
      const t = (y - PAD) / H * 2 * Math.PI, sway = .2 * Math.sin(t * .9 + p) + .09 * Math.sin(t * 2.1 + p * 2), at = v => Math.max(-.5, Math.min(.5, v));
      for (let i = 0; i < NX; i++) { const u = (i - c) / A.W, v = (i - c) / B.W; za[i] = near(db, y, c + B.W * at(flip * (u + sway))); xb[i] = near(da, y, c + A.W * at(flip * v - sway)); }
      for (let z = 0; z < NX; z++) for (let x = 0; x < NX; x++) { const i = y * L + z * NX + x, k = Math.max(w - Math.abs(z - za[x]), w - Math.abs(x - xb[z])); if (k < f[i]) f[i] = k; }
    }
  }

  /* 이웃한 칸을 서로 다른 깊이의 살이 가리면 그 사이로 빛이 샌다. 이웃한 네 칸을 한 깊이에서 함께 막는 살이 없으면 되돌려 놓는다 */
  function seal(f, full, NY, w) {
    const L = NX * NX; let fixed = 0;
    for (const [du, dv] of [[1, NX], [NX, 1]]) for (let y = PAD - 1; y < NY - 1; y++) for (let u = 0; u < NX - 1; u++) {
      const o = y * L + u * du, four = (g, k) => { const i = o + k * dv; return g[i] > 0 && g[i + du] > 0 && g[i + L] > 0 && g[i + L + du] > 0; };
      let any = false, done = false, sum = 0, n = 0; const can = [];
      for (let k = 0; k < NX && !done; k++) { if (four(f, k)) done = true; else if (four(full, k)) { any = true; can.push(k); } const i = o + k * dv; for (const j of [i, i + du, i + L, i + L + du]) if (f[j] > 0) { sum += k; n++; } }
      if (done || !any) continue; const mid = n ? sum / n : NX / 2, best = can.reduce((a, b) => Math.abs(b - mid) < Math.abs(a - mid) ? b : a); fixed++;
      for (let k = Math.ceil(best - w); k <= best + w; k++) for (let e = -1; e <= 2; e++) for (let r = -1; r <= 2; r++) { const i = o + k * dv + e * du + r * L; if (k < 0 || k >= NX || i < 0 || i >= f.length) continue; const v = Math.min(full[i], w + .5 - Math.abs(k - best), 2 - Math.max(Math.abs(e - .5), Math.abs(r - .5))); if (v > f[i]) f[i] = v; }
    }
    return fixed;
  }

  /* 한 평면에 글자가 얼마나 통째로 드러나는가: 깊이가 같은 칸만 모았을 때 글자를 가장 많이 채우는 비율 */
  function bare(f, da, db, NY) {
    const c = [new Int32Array(NX), new Int32Array(NX)], all = d => { let n = 0; for (let i = PAD * NX; i < (PAD + H) * NX; i++) if (d[i] > 0) n++; return n; };
    for (let y = PAD, i = PAD * NX * NX; y < PAD + H; y++) for (let z = 0; z < NX; z++) for (let x = 0; x < NX; x++, i++) if (f[i] > 0) { c[0][z]++; c[1][x]++; }
    return [Math.max(...c[0]) / all(da), Math.max(...c[1]) / all(db)];
  }

  /* 다른 조각이 이미 같은 그림자를 내는 조각은 버린다. 그림자는 그대로다 */
  function prune(f, NY, [pa, pb]) {
    const { id, size } = label(f, NY), n = size.length, L = NX * NX, per = Array.from({ length: n }, () => new Set()), cnt = new Uint16Array(NX * NY * 2), kill = new Uint8Array(n);
    if (n <= 2) return 0;
    for (let i = 0; i < f.length; i++) if (id[i]) { per[id[i]].add(pa[i]); per[id[i]].add(NX * NY + pb[i]); }
    for (const s of per) for (const p of s) cnt[p]++;
    let gone = 0;
    for (const c of size.map((_, i) => i).slice(1).sort((a, b) => size[a] - size[b])) {
      let need = false; if (size[c] > 12) for (const p of per[c]) if (cnt[p] < 2) { need = true; break; }
      if (need) continue; kill[c] = 1; gone++; for (const p of per[c]) cnt[p]--;
    }
    if (gone) for (let i = 0; i < f.length; i++) if (kill[id[i]]) f[i] = -.5;
    return gone;
  }

  /* 퍼지는 빛에서는 두 글자의 높이가 자리마다 조금씩 어긋나 획의 끝이 빠진다. 빠진 칸마다 다른 쪽 글자를 가장 덜 벗어나는 자리(reach칸 이내)에 살을 붙인다 */
  function refill(f, da, db, NY, [pa, pb], reach) {
    const L = NX * NX, [sa, sb] = shadows(f, NY, [pa, pb], 1); let n = 0;
    for (const [s, mine, pm, other, po] of [[sb, db, pb, da, pa], [sa, da, pa, db, pb]]) {
      const val = new Float32Array(NX * NY).fill(-reach), at = new Int32Array(NX * NY).fill(-1);
      for (let i = 0; i < f.length; i++) { const p = pm[i]; if (p && !s[p] && mine[p] > 0 && po[i] && other[po[i]] > val[p]) { val[p] = other[po[i]]; at[p] = i; } }
      for (const i of at) if (i >= 0) { n++; const y = Math.floor(i / L), z = Math.floor(i / NX) % NX, x = i % NX; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const X = x + c, Y = y + a, Z = z + b; if (X < 1 || Y < 1 || Z < 1 || X >= NX - 1 || Y >= NY - 1 || Z >= NX - 1) continue; const j = Y * L + Z * NX + X, v = 1.1 - Math.hypot(a, b, c); if (v > f[j]) f[j] = v; } }
    }
    return n;
  }

  /* 떨어진 조각을 가는 막대로 잇는다. 두 그림자에 덜 드러나는 길을 찾는다(다익스트라) */
  function* join(f, da, db, NY, seed, P, lamp) {
    const L = NX * NX, N = f.length, dist = new Int32Array(N), from = new Int32Array(N); let bars = 0;
    for (; bars < 60; bars++) {
      yield;
      const { id, size } = label(f, NY); if (size.length <= 2) break;
      let main = seed >= 0 ? id[seed] : 0; if (!main) for (let c = 1; c < size.length; c++) if (!main || size[c] > size[main]) main = c;
      const [sa, sb] = shadows(f, NY, P, lamp), costA = new Uint8Array(NX * NY), costB = new Uint8Array(NX * NY);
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
            const k = c + 1 + costA[P[0][j]] + costB[P[1][j]]; if (k < dist[j]) { dist[j] = k; from[j] = i; q[k % B].push(j); left++; }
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

  /* 살 속에 갇힌 빈 방을 메운다. 남겨 두면 모형 안에 또 하나의 겉면이 생긴다 */
  function voids(f) {
    const L = NX * NX, N = f.length, open = new Uint8Array(N), st = [0]; open[0] = 1; let n = 0;
    while (st.length) { const i = st.pop(); for (const j of [i - 1, i + 1, i - NX, i + NX, i - L, i + L]) if (j >= 0 && j < N && !open[j] && f[j] <= 0) { open[j] = 1; st.push(j); } }
    for (let i = 0; i < N; i++) if (f[i] <= 0 && !open[i]) { f[i] = .5; n++; }
    return n;
  }

  /* 사면체로 나눠 겉면을 뽑는다. 이웃 칸이 같은 점을 함께 쓰므로 틈이 생기지 않는다 */
  const TETS = [[0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7]];
  function* surface(f, NY, cy) {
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
    for (let y = 0; y < NY - 1; y++) { if (y % 4 === 0) yield; for (let z = 0; z < NX - 1; z++) for (let x = 0; x < NX - 1; x++) {
      const i = y * L + z * NX + x; let n = 0; for (let k = 0; k < 8; k++) if (f[i + step[k]] > 0) n++;
      if (!n || n === 8) continue;
      for (const t of TETS) {
        const a = [], b = []; for (const k of t) (f[i + step[k]] > 0 ? a : b).push(i + step[k]);
        if (!a.length || !b.length) continue;
        if (a.length === 1) tri(edge(a[0], b[0]), edge(a[0], b[1]), edge(a[0], b[2]), a[0], b[0]);
        else if (b.length === 1) tri(edge(a[0], b[0]), edge(a[1], b[0]), edge(a[2], b[0]), a[0], b[0]);
        else { const p = edge(a[0], b[0]), q = edge(a[0], b[1]), r = edge(a[1], b[1]), s = edge(a[1], b[0]); tri(p, q, r, a[0], b[1]); tri(p, r, s, a[0], b[0]); }
      }
    } }
    return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
  }

  /* 평평한 곳의 삼각형을 합친다. 꼭짓점을 이웃 꼭짓점으로 옮겨 없애되, 구멍이나 겹침이 생기는 자리는 건너뛴다 */
  function* lighten(mesh, tol) {
    const pos = mesh.pos, T = mesh.idx.slice(), nv = pos.length / 3, nt = T.length / 3, Q = new Float64Array(nv * 10), at = Array.from({ length: nv }, () => []), dead = new Uint8Array(nt), gone = new Uint8Array(nv);
    const nor = (a, b, c) => { const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2], ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az, vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az; N[0] = uy * vz - uz * vy; N[1] = uz * vx - ux * vz; N[2] = ux * vy - uy * vx; return Math.hypot(N[0], N[1], N[2]); }, N = [0, 0, 0];
    for (let t = 0; t < nt; t++) {
      const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2], l = nor(a, b, c); at[a].push(t); at[b].push(t); at[c].push(t); if (l < 1e-7) continue;
      const x = N[0] / l, y = N[1] / l, z = N[2] / l, d = -(x * pos[a * 3] + y * pos[a * 3 + 1] + z * pos[a * 3 + 2]), w = l;
      for (const v of [a, b, c]) { const q = v * 10; Q[q] += w * x * x; Q[q + 1] += w * x * y; Q[q + 2] += w * x * z; Q[q + 3] += w * x * d; Q[q + 4] += w * y * y; Q[q + 5] += w * y * z; Q[q + 6] += w * y * d; Q[q + 7] += w * z * z; Q[q + 8] += w * z * d; Q[q + 9] += w * d * d; }
    }
    const cost = (u, v) => { const q = u * 10, x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]; return Q[q] * x * x + 2 * Q[q + 1] * x * y + 2 * Q[q + 2] * x * z + 2 * Q[q + 3] * x + Q[q + 4] * y * y + 2 * Q[q + 5] * y * z + 2 * Q[q + 6] * y + Q[q + 7] * z * z + 2 * Q[q + 8] * z + Q[q + 9]; };
    const ring = new Int32Array(nv).fill(-1); let mark = 0;
    const near = u => { const r = [], m = ++mark; ring[u] = m; for (const t of at[u]) for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (ring[v] !== m) { ring[v] = m; r.push(v); } } return r; };
    for (let pass = 0; pass < 40; pass++) {
      const lim = tol * Math.min(1, (pass + 1) / 6); let n = 0;
      for (let u = 0; u < nv; u++) {
        if (u % 8192 === 0) yield;
        if (gone[u] || !at[u].length) continue;
        const ns = near(u), c = ns.map(v => [cost(u, v), v]).filter(x => x[0] < lim).sort((a, b) => a[0] - b[0]);
        next: for (const [, v] of c) {
          near(u); const m = mark; let common = 0; const seen = new Set(); for (const t of at[v]) for (let k = 0; k < 3; k++) { const w = T[t * 3 + k]; if (w !== v && w !== u && ring[w] === m && !seen.has(w)) { seen.add(w); common++; } }
          if (common !== 2) continue;
          for (const t of at[u]) {
            const a = T[t * 3], b = T[t * 3 + 1], d = T[t * 3 + 2]; if (a === v || b === v || d === v) continue;
            const l = nor(a, b, d), x = N[0], y = N[1], z = N[2], l2 = nor(a === u ? v : a, b === u ? v : b, d === u ? v : d);
            if (l2 < 1e-4 || (x * N[0] + y * N[1] + z * N[2]) < .5 * l * l2) continue next;
          }
          for (const t of at[u]) { const i = t * 3; if (T[i] === v || T[i + 1] === v || T[i + 2] === v) { dead[t] = 1; for (let k = 0; k < 3; k++) { const w = T[i + k]; if (w !== u) at[w].splice(at[w].indexOf(t), 1); } } else { for (let k = 0; k < 3; k++) if (T[i + k] === u) T[i + k] = v; at[v].push(t); } }
          for (let k = 0; k < 10; k++) Q[v * 10 + k] += Q[u * 10 + k]; gone[u] = 1; at[u] = []; n++; break;
        }
      }
      if (pass > 6 && n < nv * .001) break;
    }
    const id = new Int32Array(nv).fill(-1), p = [], ix = [];
    for (let t = 0; t < nt; t++) if (!dead[t]) for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (id[v] < 0) { id[v] = p.length / 3; p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); } ix.push(id[v]); }
    return { pos: new Float32Array(p), idx: new Uint32Array(ix) };
  }

  /* 꺾인 모서리는 또렷하게, 굽은 면은 매끈하게 보이도록 삼각형 꼭짓점마다 방향을 정한다 */
  function shade({ pos, idx }) {
    const nt = idx.length / 3, nv = pos.length / 3, F = new Float32Array(nt * 3), W = new Float32Array(nt), P = new Float32Array(nt * 9), N = new Float32Array(nt * 9), first = new Uint32Array(nv + 1), at = new Uint32Array(nt * 3);
    for (let i = 0; i < idx.length; i++) first[idx[i] + 1]++; for (let v = 0; v < nv; v++) first[v + 1] += first[v]; const fill = first.slice();
    for (let t = 0, o = 0; t < nt; t++, o += 9) {
      for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k]; at[fill[v]++] = t; for (let j = 0; j < 3; j++) P[o + k * 3 + j] = pos[v * 3 + j]; }
      const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], wx = P[o + 6] - P[o], wy = P[o + 7] - P[o + 1], wz = P[o + 8] - P[o + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1;
      W[t] = l; F[t * 3] = x / l; F[t * 3 + 1] = y / l; F[t * 3 + 2] = z / l;
    }
    for (let i = 0; i < idx.length; i++) {
      const t = Math.floor(i / 3) * 3, v = idx[i]; let x = 0, y = 0, z = 0;
      for (let q = first[v]; q < first[v + 1]; q++) { const o = at[q], a = F[o * 3], b = F[o * 3 + 1], c = F[o * 3 + 2]; if (a * F[t] + b * F[t + 1] + c * F[t + 2] > .8) { x += a * W[o]; y += b * W[o]; z += c * W[o]; } }
      const l = Math.hypot(x, y, z) || 1; N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l;
    }
    return { pos: P, nor: N };
  }

  /* 글자 그림 둘 → 입체와 잰 값. plate: 인쇄용 받침, tangle: 그림자에 필요 없는 살을 비운다(나란한 빛에서만), lamp: 가운데에서 두 빛까지의 거리(칸). 없으면 나란한 빛 */
  function* steps(ma, mb, opt = {}) {
    const NY = H + PAD * 2 + (opt.plate ? PLATE : 0), L = NX * NX, A = fit(ma, NY), B = (yield, fit(mb, NY)), da = A.d.slice(), db = B.d.slice();
    const lamp = opt.lamp || 0, P = rays(NY, lamp), mid = (NX - 1) / 2, my = PAD + (H - 1) / 2;
    const pick = (d, u, y) => { if (u < 0 || y < 0 || u >= NX - 1 || y >= NY - 1) return -2; const i = Math.floor(u), j = Math.floor(y), p = u - i, q = y - j, o = j * NX + i; return (d[o] * (1 - p) + d[o + 1] * p) * (1 - q) + (d[o + NX] * (1 - p) + d[o + NX + 1] * p) * q; };
    const cone = (a, b) => { const f = new Float32Array(L * NY); let i = 0; for (let y = 0; y < NY; y++) for (let z = 0; z < NX; z++) for (let x = 0; x < NX; x++, i++) { const s = (lamp + FAR) / (lamp - z + mid), t = (lamp + FAR) / (lamp + x - mid); f[i] = Math.min(pick(a, mid + (x - mid) * s, my + (y - my) * s), pick(b, mid + (z - mid) * t, my + (y - my) * t)); } return f; };
    const make = lamp ? cone : (a, b) => { const f = new Float32Array(L * NY); let i = 0; for (let y = 0; y < NY; y++) for (let z = 0; z < NX; z++) { const v = b[y * NX + z]; for (let x = 0; x < NX; x++, i++) { const u = a[y * NX + x]; f[i] = u < v ? u : v; } } return f; };
    const score = f => { const [s, t] = shadows(f, NY, P, lamp); return [iou(s, A.d), iou(t, B.d)]; };
    yield; const raw = score(make(A.d, B.d)); yield; const n = posts(db, A.d, NY) + posts(da, B.d, NY), f = make(da, db); yield;
    if (opt.tangle && !lamp) { const full = f.slice(); tangle(f, da, db, NY, A, B, opt.seed || 0, 6); yield; seal(f, full, NY, 3); yield; }
    if (lamp) { refill(f, A.d, B.d, NY, P, opt.reach ?? 4); yield; }
    let seed = -1;
    if (opt.plate) {
      const hx = A.W / 2 + 2, hz = B.W / 2 + 2, c = (NX - 1) / 2, top = PAD + H - .8, bot = PAD + H + PLATE - .5;
      for (let y = PAD + H - 2; y < NY; y++) for (let z = 0; z < NX; z++) for (let x = 0; x < NX; x++) { const v = Math.min(hx - Math.abs(x - c), hz - Math.abs(z - c), y - top, bot - y), i = y * L + z * NX + x; if (v > f[i]) f[i] = v; }
      seed = (PAD + H + 1) * L + Math.floor(c) * NX + Math.floor(c);
    }
    const pieces = label(f, NY).size.length - 1, before = (yield, score(f)), pruned = (yield, prune(f, NY, P)), bars = yield* join(f, da, db, NY, seed, P, lamp), after = score(f);
    voids(f); yield; const mesh = yield* surface(f, NY, PAD + (H - 1) / 2), left = label(f, NY).size.length - 1;
    return { mesh, raw, before, after, posts: n, pieces, pruned, bars, bare: bare(f, A.d, B.d, NY), left, stretch: [A.stretch, B.stretch], width: [A.W, B.W], fine: [A, B], lamp, plate: !!opt.plate };
  }

  /* 겉면의 삼각형을 두 벽에 눌러 칠하고 원래 글자와 견준다. 저장하는 모양 그대로를 재는 값이다 */
  function cast({ pos, idx }, fine, lamp, zoom = 1) {
    return fine.map((G, side) => {
      const w = G.fw, h = PAD * S * 2 + H * S, img = new Uint8Array(w * h), nv = pos.length / 3, X = new Float32Array(nv), Y = new Float32Array(nv);
      for (let i = 0; i < nv; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], s = lamp ? (lamp + FAR) / (side ? lamp + x : lamp - z) * zoom : zoom; X[i] = w / 2 + (side ? z : x) * s * S; Y[i] = h / 2 - y * s * S; }
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t], b = idx[t + 1], c = idx[t + 2], ax = X[a], ay = Y[a], bx = X[b] - ax, by = Y[b] - ay, cx = X[c] - ax, cy = Y[c] - ay, D = bx * cy - by * cx; if (Math.abs(D) < 1e-9) continue;
        const y0 = Math.max(0, Math.floor(ay + Math.min(0, by, cy) - .5)), y1 = Math.min(h - 1, Math.ceil(ay + Math.max(0, by, cy))), x0 = Math.max(0, Math.floor(ax + Math.min(0, bx, cx) - .5)), x1 = Math.min(w - 1, Math.ceil(ax + Math.max(0, bx, cx)));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = x + .5 - ax, v = y + .5 - ay, p = (bx * v - by * u) / D, q = (cy * u - cx * v) / D; if (p >= -1e-6 && q >= -1e-6 && p + q <= 1 + 1e-6) img[y * w + x] = 1; }
      }
      return img;
    });
  }
  const measure = (mesh, fine, lamp, zoom) => cast(mesh, fine, lamp, zoom).map((img, k) => { const { fine: g, fw } = fine[k]; let n = 0, u = 0; for (let i = PAD * S * fw; i < (PAD + H) * S * fw; i++) { n += img[i] & g[i]; u += img[i] | g[i]; } return n / u; });

  const all = it => { let r; while (!(r = it.next()).done); return r.value; }, build = (a, b, o) => all(steps(a, b, o)), simplify = (m, t) => all(lighten(m, t));

  const seed = w => w.charCodeAt(0) * 7 + w.charCodeAt(1);   // 같은 글자는 늘 같은 덩어리가 된다
  function unpack(o) { const raw = (t, A) => { const s = atob(t), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return new A(b.buffer); }; return { pos: Float32Array.from(raw(o.pos, Int16Array), x => x / 512), idx: Uint32Array.from(raw(o.idx, Uint16Array)) }; }

  /* 여섯 방향으로 놓아 보고 지지대가 가장 적게 들 방향을 고른다. 단위는 칸.
     support: 45도보다 누운 아랫면마다 (넓이 x 바닥까지의 높이)를 더한 것. 사이에 낀 살은 빼지 않은 어림값이다 */
  const UPS = [[1, 1], [1, -1], [0, 1], [0, -1], [2, 1], [2, -1]];   // 위로 삼을 축과 방향
  function lay({ pos, idx }) {
    const nt = idx.length / 3, n = new Float32Array(nt * 3), ar = new Float32Array(nt), cen = [0, 0, 0]; let vol = 0;
    for (let t = 0; t < nt; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1, w = (x * pos[a] + y * pos[a + 1] + z * pos[a + 2]) / 6; n.set([x / l, y / l, z / l], t * 3); ar[t] = l / 2; vol += w; for (let k = 0; k < 3; k++) cen[k] += w * (pos[a + k] + pos[b + k] + pos[c + k]) / 4;
    }
    for (let k = 0; k < 3; k++) cen[k] /= vol;
    const all = UPS.map(([ax, dir], i) => {
      let low = 1e9; for (let v = ax; v < pos.length; v += 3) low = Math.min(low, pos[v] * dir);
      let support = 0, touch = 0; const feet = [], o = [0, 1, 2].filter(k => k !== ax);
      for (let t = 0; t < nt; t++) { const up = n[t * 3 + ax] * dir; if (up > -.7072) continue; const h = [0, 1, 2].map(k => pos[idx[t * 3 + k] * 3 + ax] * dir - low); if (Math.max(...h) < .6) { touch += ar[t]; for (let k = 0; k < 3; k++) feet.push(o.map(q => pos[idx[t * 3 + k] * 3 + q])); } else support += ar[t] * -up * (h[0] + h[1] + h[2]) / 3; }
      return { i, support, touch, stands: inside(feet, o.map(q => cen[q])) };
    });
    const ok = all.filter(d => d.stands && d.touch > 60), best = (ok.length ? ok : all).reduce((a, b) => b.support < a.support ? b : a);
    return { volume: vol, upright: all[0], best };
  }
  /* 무게중심이 바닥에 닿은 점들을 두른 볼록한 테두리 안에 있는가 */
  function inside(p, c) {
    if (p.length < 3) return false; p.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = q => { const r = []; for (const x of q) { while (r.length > 1 && cr(r.at(-2), r.at(-1), x) <= 0) r.pop(); r.push(x); } r.pop(); return r; }, hull = [...half(p), ...half([...p].reverse())];
    return hull.length > 2 && hull.every((a, i) => cr(a, hull[(i + 1) % hull.length], c) > 0);
  }

  /* 이진 STL. 높이 mm, z가 위. way는 lay가 고른 방향 번호 */
  function stl(mesh, mm, way = 0) {
    if (way) { const [ax, dir] = UPS[way], p = mesh.pos, q = new Float32Array(p.length); let low = 1e9; for (let i = 0; i < p.length; i += 3) { const [x, y, z] = [p[i], p[i + 1], p[i + 2]], r = ax === 1 ? [x, -y, -z] : ax === 0 ? [-y * dir, x * dir, z] : [x, z * dir, -y * dir]; q.set(r, i); low = Math.min(low, r[1]); } for (let i = 1; i < q.length; i += 3) q[i] -= low; mesh = { pos: q, idx: mesh.idx }; }
    const n = mesh.idx.length / 3, b = new ArrayBuffer(84 + n * 50), v = new DataView(b), k = mm / H, p = mesh.pos; v.setUint32(80, n, true);
    for (let t = 0, o = 84; t < n; t++, o += 50) {
      const i = mesh.idx[t * 3] * 3, j = mesh.idx[t * 3 + 1] * 3, h = mesh.idx[t * 3 + 2] * 3, ux = p[j] - p[i], uy = p[i + 2] - p[j + 2], uz = p[j + 1] - p[i + 1], wx = p[h] - p[i], wy = p[i + 2] - p[h + 2], wz = p[h + 1] - p[i + 1];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1; v.setFloat32(o, nx / l, true); v.setFloat32(o + 4, ny / l, true); v.setFloat32(o + 8, nz / l, true);
      let q = o + 12; for (const e of [i, j, h]) { v.setFloat32(q, p[e] * k, true); v.setFloat32(q + 4, -p[e + 2] * k, true); v.setFloat32(q + 8, p[e + 1] * k, true); q += 12; }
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
  return { H, S, PAD, NX, WMAX, ALLOWED, build, steps, simplify, lighten, shade, lay, cast, measure, seed, FAR, unpack, TOL: .02, stl, hide, reveal, same };
});
