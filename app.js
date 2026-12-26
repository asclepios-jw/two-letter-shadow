(function () {
  'use strict';
  const $ = q => document.querySelector(q), E = Engine, DEG = Math.PI / 180, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const say = t => { $('#say').textContent = t; }, glyphs = new Map();
  let two = '봄꿈', quiz = null, solo = null, made = null, yaw = 0, pitch = 0, tries = 0, job = 0, hit = false, solved = false;

  /* ---------- 글자 그림 ---------- */
  async function mask(c) {
    if (glyphs.has(c)) return glyphs.get(c);
    await document.fonts.load('300px Glyph', c);
    const v = document.createElement('canvas'); v.width = v.height = 460; const g = v.getContext('2d', { willReadFrequently: true });
    g.font = '300px Glyph'; g.textBaseline = 'alphabetic'; g.fillText(c, 60, 330);
    const d = g.getImageData(0, 0, 460, 460).data, a = new Uint8Array(460 * 460); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
    const m = { w: 460, h: 460, a }; glyphs.set(c, m); return m;
  }

  /* ---------- 무대: 벽 둘, 빛 둘, 덩어리 하나 ---------- */
  let gl = null, scene, cam, lump, walls, lights;
  function stage() {
    const v = document.createElement('canvas');
    try { gl = new THREE.WebGLRenderer({ canvas: v, antialias: true, powerPreference: 'high-performance' }); } catch { gl = null; $('#nogl').hidden = false; $('#wait').hidden = true; for (const b of document.querySelectorAll('.pad button')) b.disabled = true; return; }
    v.setAttribute('aria-hidden', 'true'); v.style.visibility = 'hidden'; $('#stage').prepend(v);   // 첫 장면이 준비될 때까지는 CSS로 그린 벽이 보인다
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(24, 1, .1, 60);
    const wall = new THREE.MeshLambertMaterial({ color: 0xffffff }), mk = (w, h, m) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.receiveShadow = true; scene.add(p); return p; };
    walls = [mk(24, 14, wall), mk(24, 14, wall), mk(60, 60, new THREE.MeshBasicMaterial({ color: 0x1f2f2e }))];
    walls[1].rotation.y = -Math.PI / 2; walls[2].rotation.x = -Math.PI / 2;
    // 빛은 나란하고 수평이다. 앞빛은 왼쪽 벽만, 옆빛은 오른쪽 벽만 밝힌다
    lights = [[0xf7b53a, [0, 0, 4]], [0x58b7ab, [-4, 0, 0]]].map(([c, p]) => {
      const l = new THREE.DirectionalLight(c, 3.1); l.position.set(...p); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -.002; l.shadow.normalBias = .004;
      Object.assign(l.shadow.camera, { left: -.95, right: .95, top: .95, bottom: -.95, near: 1, far: 12 }); scene.add(l); return l;
    });
    scene.add(new THREE.HemisphereLight(0xdfe9e4, 0x4a5a56, .55));
    lump = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ color: 0xffffff })); lump.castShadow = lump.receiveShadow = true; scene.add(lump);
    new ResizeObserver(aim).observe($('#stage'));
    v.addEventListener('webglcontextlost', e => { e.preventDefault(); say('3D 화면이 멈췄습니다. 잠시 기다려도 그대로면 새로고침해 주세요.'); });
    v.addEventListener('webglcontextrestored', () => { hit = null; say('돌려서 글자가 나타나는 각도를 찾아보세요.'); draw(); });
    drag(v);
  }
  function aim() {
    if (ready !== true) return;
    const w = $('#stage').clientWidth, h = $('#stage').clientHeight, k = Math.max(0, Math.min(1, (w / h - .8) / .9)), D = 1.3 + .75 * k, el = (33 - 17 * k) * DEG;
    walls[0].position.set(D - 12, 6, -D); walls[1].position.set(D, 6, 12 - D); walls[2].position.y = -.86; walls[0].position.y = walls[1].position.y = 7 - .86;
    const need = Math.max((D * .72 + .5) * 2 / (w / h), 1.75 + .55 * (1 - k)), dist = need / 2 / Math.tan(12 * DEG) + D * .55, up = .02 + .5 * (1 - k);
    cam.position.set(-Math.cos(el) * dist / Math.SQRT2, Math.sin(el) * dist + up, Math.cos(el) * dist / Math.SQRT2); cam.lookAt(0, up, 0); cam.aspect = w / h; cam.updateProjectionMatrix();
    gl.setPixelRatio(light ? 1 : Math.min(2, devicePixelRatio)); gl.setSize(w, h, false); off(); lump.quaternion.copy(qa); gl.render(scene, cam);   // 크기를 바꾸면 화면이 지워지므로 바로 그린다
  }
  const Y = new THREE.Vector3(0, 1, 0), SIDE = new THREE.Vector3(1, 0, 1).normalize(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const off = () => { qa.setFromAxisAngle(SIDE, pitch).multiply(qb.setFromAxisAngle(Y, yaw)); return 2 * Math.acos(Math.min(1, Math.abs(qa.w))) / DEG; };
  let want = 0;
  // 셰이더는 뒤에서 준비시킨다. 준비되기 전에 그리면 화면이 그동안 멈춘다
  let ready = null;
  function prepare() { if (ready || !gl) return ready; gl.setSize(2, 2, false); return ready = Promise.race([gl.extensions.has('KHR_parallel_shader_compile') ? gl.compileAsync(scene, cam).catch(() => { }) : null, new Promise(r => setTimeout(r, 4000))]).then(() => { ready = true; aim(); gl.domElement.style.visibility = ''; setTimeout(() => { if (!light && slow < .4) { fine(2048); draw(); } }, 3500); }); }
  // 느린 기기에서는 그림자와 화면을 덜 촘촘하게 그린다
  let slow = 0, light = false;
  function pace(ms) { slow = slow * .8 + (ms > 70 ? .2 : 0); if (light || slow < .7) return; light = true; fine(1024); aim(); }
  const fine = n => { for (const l of lights) { l.shadow.mapSize.set(n, n); l.shadow.map?.dispose(); l.shadow.map = null; } };
  function draw() { if (!gl || want || ready !== true) return; want = requestAnimationFrame(() => { want = 0; const d = off(); lump.quaternion.copy(qa); gl.render(scene, cam); told(d); }); }
  function told(d) {
    const now = d < 1.5; if (now === hit || !made || made.word !== (quiz || two)) return; hit = now;   // 앞 덩어리가 마저 움직이는 동안에는 말하지 않는다
    if (quiz) { if (!solved) say(now ? '맞는 각도입니다. 두 벽의 글자를 적어 보세요.' : ask()); }
    else say(now ? `두 그림자가 맞았습니다. ${two[0]}, ${two[1]}` : '돌려서 글자가 나타나는 각도를 찾아보세요.');
  }

  /* ---------- 돌리기 ---------- */
  const wrap = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI, lim = a => Math.max(-1.2, Math.min(1.2, a));
  let run = 0;
  function glide(y, p, ms) {
    cancelAnimationFrame(run); const y0 = wrap(yaw), p0 = pitch, t0 = performance.now(); if (calm.matches || !gl) { yaw = y; pitch = p; draw(); return; }
    let last = 0; const step = t => { if (last) pace(t - last); last = t; const u = Math.min(1, Math.max(0, (t - t0) / ms)), e = 1 - (1 - u) ** 3; yaw = y0 + (y - y0) * e; pitch = p0 + (p - p0) * e; draw(); if (u < 1) run = requestAnimationFrame(step); }; run = requestAnimationFrame(step);
  }
  const settle = () => { if (off() < 7) glide(0, 0, 260); };
  function turn(dx, dy) { cancelAnimationFrame(run); yaw = Math.round((wrap(yaw) / DEG + dx * 5) / 5) * 5 * DEG; pitch = lim(Math.round((pitch / DEG + dy * 5) / 5) * 5 * DEG); draw(); }
  function drag(v) {
    let at = null;
    v.onpointerdown = e => { if (at) return; cancelAnimationFrame(run); at = { id: e.pointerId, x: e.clientX, y: e.clientY }; v.setPointerCapture(e.pointerId); v.classList.add('drag'); };
    v.onpointermove = e => { if (!at || e.pointerId !== at.id) return; yaw += (e.clientX - at.x) * .009; pitch = lim(pitch + (e.clientY - at.y) * .009); at.x = e.clientX; at.y = e.clientY; draw(); };
    v.onpointerup = v.onpointercancel = e => { if (!at || e.pointerId !== at.id) return; at = null; v.classList.remove('drag'); settle(); };
  }
  $('#stage').onkeydown = e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k || !gl) return; e.preventDefault(); turn(...k); };
  for (const b of document.querySelectorAll('[data-turn]')) b.onclick = () => turn(...b.dataset.turn.split(',').map(Number));
  $('#fitit').onclick = () => glide(0, 0, 900);

  /* ---------- 만들기 ---------- */
  // 계산은 뒤에서 돌려 화면이 멈추지 않게 한다. 일꾼을 못 쓰는 곳에서는 그 자리에서 계산한다
  const JOB = `const E=${E.source};onmessage=({data:d})=>{const r=E.build(d.a,d.b,d.opt);r.mesh=E.simplify(r.mesh,E.TOL);r.after=E.measure(r.mesh,r.fine,r.lamp);delete r.fine;r.view=E.shade(r.mesh);postMessage({id:d.id,r},[r.view.pos.buffer,r.view.nor.buffer])}`;
  let hand = null, listen = null;
  try { hand = new Worker(URL.createObjectURL(new Blob([JOB], { type: 'text/javascript' }))); hand.onmessage = e => listen?.(e.data); hand.onerror = e => { e.preventDefault(); hand = null; listen?.({ fail: true }); }; } catch { hand = null; }
  // 일꾼이 없으면 12ms씩 나눠 한다
  function slice(it, id) { return new Promise(ok => { const go = () => { if (id !== job) return; const t = performance.now(); let r; do r = it.next(); while (!r.done && performance.now() - t < 12); r.done ? ok(r.value) : setTimeout(go); }; go(); }); }
  function carve(id, a, b, opt, got) {
    const here = async () => { const r = await slice(E.steps(a, b, opt), id); r.mesh = await slice(E.lighten(r.mesh, E.TOL), id); r.after = E.measure(r.mesh, r.fine, r.lamp); delete r.fine; r.view = E.shade(r.mesh); got({ id, r }); };
    if (!hand) return here(); listen = m => m.fail ? here() : got(m); hand.postMessage({ id, a, b, opt });
  }
  async function build(start) {
    const me = ++job, word = quiz || two, plate = !quiz && $('#plate').checked, cm = quiz ? 0 : +$('#lamp').value, lamp = cm * 10 / +$('#mm').value * E.H, tangle = !!quiz || !cm && !$('#solid').checked; $('#wait').hidden = !gl; $('#stl').disabled = true;
    const got = async ({ id, r }) => {
      if (id !== job) return; await prepare(); if (id !== job) return;
      r.word = word; made = r; hit = null; flash(r.lamp || 0); show(r.view); delete r.view; $('#wait').hidden = true; $('#stl').disabled = false; facts(r); cost(); if (!gl) say('');
      if (start) { cancelAnimationFrame(run); yaw = start[0]; pitch = start[1]; } draw(); if (!quiz) glide(0, 0, start ? 2600 : 500);
    };
    // 처음 보이는 덩어리는 미리 깎아 둔 것을 쓴다
    if (word === FIRST.word && tangle && !plate && !lamp) { const { pos, idx, ...r } = FIRST; r.mesh = E.unpack(FIRST); r.view = E.shade(r.mesh); got({ id: me, r }); return; }
    const m = [await mask(word[0]), await mask(word[1])]; if (me === job) carve(me, m[0], m[1], { plate, tangle, lamp, seed: E.seed(word) }, got);
  }
  // 손전등에 맞춘 덩어리는 화면의 빛도 그 거리의 한 점에서 퍼지게 한다. 그림자 지도를 그릴 때 빛에 가까운 곳일수록 크게 편다
  const beam = { d: { value: 0 } };
  function flash(d) {
    if (!gl) return; beam.d.value = d / E.H; $('#solid').disabled = d > 0; lump.receiveShadow = !d; lump.material.needsUpdate = true;
    if (!lump.customDepthMaterial) { const m = lump.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.onBeforeCompile = s => { s.uniforms.beam = beam.d; s.vertexShader = 'uniform float beam;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\nif (beam > 0.) { vec4 q = mvPosition; q.xy *= (beam + ${(E.FAR / E.H).toFixed(5)}) / (beam - q.z - 4.); gl_Position = projectionMatrix * q; }`); }; }
  }
  function show({ pos, nor }) {
    if (!gl) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos.map(x => x / E.H), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); lump.geometry.dispose(); lump.geometry = g;
  }
  function cost() {
    if (quiz || !made) return; const l = made.lay ||= E.lay(made.mesh), mm = +$('#mm').value, k = (mm / E.H / 10) ** 3, on = $('#lay').checked, d = on ? l.best : l.upright, area = d.touch * (mm / E.H / 10) ** 2, n = x => x < 10 ? x.toFixed(1) : x.toFixed(0);
    made.way = d.i; const thin = 3 * mm / E.H, t = [`속을 꽉 채워 PLA로 뽑으면 ${n(l.volume * k * 1.24)}g입니다.`, on && l.best.i ? `글자를 세우면 받쳐야 할 자리가 ${n(l.upright.support * k)}cm³, ${l.best.i === 1 ? '뒤집으면' : '눕히면'} ${n(l.best.support * k)}cm³입니다.` : `받쳐야 할 자리는 ${n(d.support * k)}cm³입니다.`, `가는 이음은 지름 ${thin.toFixed(1)}mm입니다.`];
    if (!d.stands || area < 1) t.push(`바닥에 닿는 넓이가 ${area.toFixed(1)}cm²라 쓰러지기 쉽습니다. 받침을 붙이거나 프린터 프로그램에서 브림을 켜 주세요.`); $('#cost').textContent = t.join(' ');
  }
  $('#lay').onchange = cost;
  function facts(r) {
    if (quiz) return; const p = r.after.map(x => (x * 100).toFixed(1)), t = [`${r.lamp ? `가운데 높이로 ${$('#lamp').value}cm 떨어진 손전등에 맞췄습니다. ` : ''}그림자가 원래 글자와 겹치는 정도는 왼쪽 ${p[0]}%, 오른쪽 ${p[1]}%입니다.`], add = r.posts + r.bars;
    if (add) t.push(`빠지는 획과 떨어진 조각 때문에 가는 이음을 ${add}개 넣어, 그림자에 가는 선이 보일 수 있습니다.`);
    r.stretch.forEach((s, i) => { if (s > 1.3) t.push(`‘${r.word[i]}’는 높이를 맞추느라 위아래로 ${s.toFixed(1)}배 늘였습니다.`); });
    if (Math.min(...r.after) < .95) t.push('이 조합은 두 글자를 다 살리지 못했습니다.');
    if (r.left > 1) t.push('조각을 하나로 잇지 못해 인쇄에는 맞지 않습니다.');
    $('#fact').textContent = t.join(' ');
  }

  /* ---------- 글자 넣기 ---------- */
  const boxes = [$('#a'), $('#b')]; let later = 0;
  const tidy = i => { const c = [...boxes[i].value.normalize('NFC').replace(/\s/g, '')]; if (c.length === 2 && i === 0 && c.every(x => E.ALLOWED.test(x))) { boxes[0].value = c[0]; boxes[1].value = c[1]; } else boxes[i].value = c.at(-1) || ''; };
  function read() {
    clearTimeout(later); if (quiz) return; const v = boxes.map(b => [...b.value.normalize('NFC').trim()].at(-1) || '');
    if (v.some(c => !c)) { say('두 칸에 한 글자씩 넣어 주세요.'); return; }
    if (v.some(c => !E.ALLOWED.test(c))) { say('한글, 숫자, 로마자만 깎을 수 있습니다.'); return; }
    if (v.join('') === two) return; two = v.join(''); $('#sent').hidden = true; build();
  }
  boxes.forEach((b, i) => {
    b.oninput = e => { if (!e.isComposing) tidy(i); clearTimeout(later); later = setTimeout(read, 500); };
    b.addEventListener('compositionend', () => setTimeout(() => { tidy(i); later = setTimeout(read, 200); }));
    b.onfocus = () => b.select(); b.onblur = () => { tidy(i); read(); };
    b.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { tidy(i); quiz ? guess() : read(); } };
  });
  $('#plate').onchange = $('#solid').onchange = $('#lamp').onchange = () => build(); $('#mm').onchange = () => { +$('#lamp').value ? build() : cost(); };

  /* ---------- 퀴즈 ---------- */
  const art = typeof window.claude?.use === 'function';
  async function copy() { const i = $('#code'); try { await navigator.clipboard.writeText(i.value); $('#copy').textContent = '복사했습니다'; } catch { i.focus(); i.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { } $('#copy').textContent = ok ? '복사했습니다' : '직접 복사해 주세요'; } setTimeout(() => { $('#copy').textContent = '복사'; }, 2500); }
  const HOME = 'https://asclepios-jw.github.io/two-letter-shadow/';   // 파일이나 아티팩트에서 열었을 때 보낼 주소
  $('#send').onclick = () => {
    $('#code').value = `${!art && /^https?:$/.test(location.protocol) ? location.origin + location.pathname : HOME}#q=${E.hide(two)}`; $('#sent').hidden = false;
    $('#sentsay').textContent = '글자를 숨긴 링크입니다. 받은 사람이 열면 바로 풀 수 있고, 이 페이지의 ‘받은 퀴즈 풀기’에 붙여 넣어도 됩니다.'; copy();
  };
  $('#copy').onclick = copy;
  function mode() { const q = !!quiz; $('#maker').hidden = q; $('#quiz').hidden = !q; $('#fitit').textContent = q ? '힌트: 각도 맞추기' : '각도 맞추기'; $('#saved').textContent = ''; $('#tell').hidden = $('#try').hidden = false; $('#next').hidden = true; }
  function play(text, from = null) {
    const w = E.reveal(text); if (!w) { say('퀴즈를 읽지 못했습니다. 받은 글자열을 처음부터 끝까지 붙여 넣어 주세요.'); return false; }
    cancelAnimationFrame(run); quiz = w; solo = from; tries = 0; solved = false; for (const b of boxes) b.value = ''; mode(); say(ask());
    const r = Math.random; build([(r() < .5 ? -1 : 1) * (55 + r() * 100) * DEG, (r() < .5 ? -1 : 1) * (15 + r() * 25) * DEG]); return true;
  }
  // 혼자 풀기: 쉬운 것부터 여섯 문제씩 세 단계. 한 번 나온 문제는 다 돌 때까지 다시 나오지 않는다
  const ask = () => (solo ? `${solo.n}번 문제. 두 글자를 이으면 낱말입니다(${solo.kind}). ` : '') + '돌려서 두 벽에 글자가 나타나는 각도를 찾아보세요.';
  const left = PUZZLES.map(() => []); let count = 0;
  function next() {
    const lv = Math.min(2, Math.floor(count / 6)); if (!left[lv].length) left[lv] = PUZZLES[lv].map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const [code, kind] = left[lv].pop(); count++; play(code, { n: count, kind });
  }
  $('#solo').onclick = $('#next').onclick = next;
  function guess() {
    if (solved) return; const v = boxes.map(b => b.value.trim()); if (v.some(c => !c)) { say('두 칸에 한 글자씩 적어 주세요.'); return; }
    tries++; const ok = v.map((c, i) => E.same(c, quiz[i]));
    if (ok[0] && ok[1]) { end(`맞았습니다. ${tries}번 만에 맞혔습니다.`); return; }
    say(ok[0] ? '왼쪽 벽은 맞았습니다. 오른쪽 벽을 다시 보세요.' : ok[1] ? '오른쪽 벽은 맞았습니다. 왼쪽 벽을 다시 보세요.' : '두 글자 모두 아닙니다. 조금 더 돌려 보세요.');
  }
  function end(t) { solved = true; say(t); boxes.forEach((b, i) => { b.value = quiz[i]; }); $('#try').hidden = $('#tell').hidden = true; $('#next').hidden = false; $('#next').textContent = solo ? '다음 문제' : '다른 문제 풀기'; glide(0, 0, 900); }
  $('#try').onclick = guess; $('#tell').onclick = () => end(`답: 왼쪽 벽 ${quiz[0]}, 오른쪽 벽 ${quiz[1]}`);
  $('#back').onclick = () => { quiz = solo = null; if (location.hash) try { history.replaceState(null, '', location.pathname + location.search); } catch { } boxes.forEach((b, i) => { b.value = two[i]; }); mode(); build(); };
  $('#open').onclick = () => { if (play($('#paste').value)) $('#paste').value = ''; }; $('#paste').onkeydown = e => { if (e.key === 'Enter') $('#open').click(); };
  const hash = () => /^#q=/.test(location.hash) && play(location.hash.slice(1)); addEventListener('hashchange', hash);

  /* ---------- 저장 ---------- */
  const note = t => { $('#saved').textContent = t; }, downloads = art ? window.claude.use('downloads').catch(() => null) : null;
  async function give(blob, name) {
    if (!art) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); note('STL 파일을 내려받았습니다. 프린터 프로그램에서 지지대를 켜 주세요.'); return; }
    const no = '이 화면에서는 저장할 수 없습니다. 컴퓨터의 브라우저에서 claude.ai로 열어 주세요.'; note('');
    try { const d = await Promise.race([downloads, new Promise(r => setTimeout(r, 5000, null))]); if (!d) { note(no); return; } await d.save({ filename: name, data: blob }); note('저장했습니다.'); }
    catch (e) { note(e?.code === 'declined' ? '저장을 취소했습니다.' : e?.code === 'rate_limited' ? '저장 확인 창이 이미 열려 있습니다. 잠시 뒤 다시 눌러 주세요.' : no); }
  }
  $('#stl').onclick = () => { if (made && !quiz) give(new Blob([E.stl(made.mesh, +$('#mm').value, made.way || 0)], { type: 'model/stl' }), `그림자두글자_${made.word}.stl`); };
  $('#lic').onclick = async e => { if (!art) return; e.preventDefault(); const p = $('#box pre'); try { const r = await fetch('LICENSES.txt'); if (!r.ok) throw 0; p.textContent = await r.text(); } catch { p.textContent = '이용 조건을 불러오지 못했습니다.'; } $('#box').showModal(); };
  $('#close').onclick = () => $('#box').close();

  window.__app = { get worker() { return !!hand; }, get quiz() { return !!quiz; }, get made() { return made; }, get angle() { return off(); }, set(y, p) { cancelAnimationFrame(run); yaw = y * DEG; pitch = p * DEG; draw(); } };
  boxes.forEach((b, i) => { b.value = two[i]; });
  // 제목과 벽이 먼저 화면에 나온 뒤에 무거운 일을 시작한다. 뒤에 가려진 탭에서는 그리기 신호가 오지 않으므로 시간으로도 연다
  let begun = false; const begin = () => { if (begun) return; begun = true; stage(); if (!hash()) build([-1.9, .5]); };
  const after = n => requestAnimationFrame(() => n ? after(n - 1) : setTimeout(begin, 30));
  try { new PerformanceObserver((l, o) => { o.disconnect(); after(2); }).observe({ type: 'paint', buffered: true }); } catch { after(3); }
  setTimeout(begin, 2500);
})();
