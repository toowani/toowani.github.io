/* ============================================================
   WANI.SYS — PROJECT HUB CONTROLLER
   projects.json을 읽어 카드 그리드를 그리고, 로그인 상태를 표시합니다.
   ============================================================ */
(function () {
  "use strict";

  var $ = function (s) { return document.querySelector(s); };

  /* ---------- 프로젝트 카드 렌더 ---------- */
  // status(live/dev)와 access(public/private)는 서로 다른 축이라 분리한다
  // (auth-design.md 10절) — 예: STATUS는 dev이면서 동시에 access:private.
  var STATUS_LABEL = { dev: "개발중" };
  var ACCESS_LABEL = { private: "비공개" };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function cardEl(p, i) {
    var locked = p.access === "private";
    // private이어도 링크는 살려둔다 — 차단 여부는 목적지 사이트가
    // auth.toowani.com/authorize로 직접 판단한다(허브는 판단하지 않음).
    // 배지는 안내일 뿐이다.
    var a = el("a", "card");
    a.href = p.url;
    if (!/^https?:\/\/toowani\.com\//.test(p.url)) { a.target = "_blank"; a.rel = "noopener"; }

    var badges = el("div", "badges");
    if (p.status === "dev") badges.appendChild(el("span", "tag etc", STATUS_LABEL.dev));
    if (locked) badges.appendChild(el("span", "tag dev", "🔒 " + ACCESS_LABEL.private));
    a.appendChild(badges);
    a.appendChild(el("h3", null, p.name || "?"));
    a.appendChild(el("p", null, p.description || ""));
    a.appendChild(el("span", "more", "바로가기 →"));
    return a;
  }

  /* ---------- 경력 사진 팝업 (<dialog>: Esc·포커스 관리는 브라우저가 처리) ---------- */
  var viewer = $("#viewer"), vImg = $("#viewer-img"), vCount = $("#viewer-count");
  var shots = [], at = 0;
  function show(i) {
    at = (i + shots.length) % shots.length;
    vImg.src = "assets/proof/" + shots[at];
    vCount.textContent = (at + 1) + " / " + shots.length;
  }
  document.querySelectorAll("[data-proof]").forEach(function (b) {
    b.addEventListener("click", function () {
      shots = b.dataset.proof.split("|");
      $("#viewer-title").textContent = b.dataset.title;
      vImg.alt = b.dataset.title;
      $(".viewer-nav").hidden = shots.length < 2;
      show(0);
      viewer.showModal();
    });
  });
  $("#viewer-prev").addEventListener("click", function () { show(at - 1); });
  $("#viewer-next").addEventListener("click", function () { show(at + 1); });
  $("#viewer-close").addEventListener("click", function () { viewer.close(); });
  viewer.addEventListener("click", function (e) { // 바깥(배경) 클릭 시 닫기 — 패딩 클릭은 무시
    var r = viewer.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) viewer.close();
  });
  viewer.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft") show(at - 1);
    if (e.key === "ArrowRight") show(at + 1);
  });

  /* ---------- 로그인 상태 (C 패턴, auth-design.md 9절) ---------- */
  var authWidget = $("#auth-widget");
  function renderAuth(session) {
    authWidget.textContent = "";
    if (session && session.email) {
      // textContent -- never innerHTML -- so name(Google 계정 표시 이름,
      // 임의 문자열)이 그대로 들어와도 HTML로 해석되지 않는다.
      var name = el("span", "auth-name", session.name || session.email.split("@")[0]);
      name.title = session.email;
      authWidget.appendChild(name);
      var out = el("a", null, "로그아웃");
      out.href = "https://auth.toowani.com/logout?redirect=" + encodeURIComponent(location.href);
      authWidget.appendChild(out);
    } else {
      var login = el("a", null, "로그인");
      login.href = "https://auth.toowani.com/login?redirect=" + encodeURIComponent(location.href);
      authWidget.appendChild(login);
    }
  }
  fetch("https://auth.toowani.com/me", { credentials: "include" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(renderAuth)
    .catch(function () { renderAuth(null); });

  fetch("projects.json", { cache: "no-cache" }) // 목록 변경이 바로 보이도록 매번 재검증
    .then(function (r) { return r.json(); })
    .then(function (list) {
      var grid = $("#project-grid");
      grid.textContent = "";
      var visible = list.filter(function (p) { return p.public !== false; });
      if (!visible.length) { grid.appendChild(el("p", "empty-note", "준비 중입니다.")); return; }
      visible.forEach(function (p, i) { grid.appendChild(cardEl(p, i)); });
    })
    .catch(function () {
      $("#project-grid").textContent = "";
      $("#project-grid").appendChild(el("p", "empty-note", "프로젝트 목록을 불러오지 못했습니다."));
    });
})();

// 이름 위 터미널 한 줄: 단어를 지웠다 다시 쓴다 (움직임 줄이기 설정이면 첫 단어 고정)
(() => {
  const el = document.getElementById('term-word');
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const words = [ // 29~35자로 길이를 비슷하게 맞춤
    'my handle is @toowani everywhere', 'building llm agents & ai products', 'making hip-hop & electronic music',
    'into forward-deployed engineering', 'studying EECS at GIST in gwangju', 'rapper & producer in party-for-life',
    'research intern at IRR lab in 2026', 'three-time hackathon award winner', 'half on land, half in water 🐊'];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  (async () => {
    for (let i = 0; ; i = (i + 1) % words.length) {
      const w = [...words[i]];
      for (let n = 0; n <= w.length; n++) { el.textContent = w.slice(0, n).join(''); await sleep(70); }
      await sleep(1400);
      for (let n = w.length; n >= 0; n--) { el.textContent = w.slice(0, n).join(''); await sleep(35); }
      await sleep(200);
    }
  })();
})();

// 대표곡 한 줄 플레이어: 사이트에 올린 최종 믹스(assets/pseudonecrosis.mp3)를 <audio>로 재생, 화면은 자체 UI
(() => {
  const box = document.querySelector('.track[data-src]');
  if (!box) return;
  const btn = box.querySelector('.track-play'), bar = box.querySelector('.track-bar'), vol = box.querySelector('.track-volbar');
  const cur = box.querySelector('.track-cur'), dur = box.querySelector('.track-dur');
  const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const au = new Audio();
  au.preload = 'metadata'; au.src = box.dataset.src;
  let seeking = false;
  let peekT = 0;
  const set = (on) => { box.classList.toggle('playing', on); if (on) { box.classList.add('peek'); clearTimeout(peekT); peekT = setTimeout(() => box.classList.remove('peek'), 3000); } // 재생 시작 후 3초간 일시정지 버튼을 커버 위에 보여 줌
    btn.setAttribute('aria-label', on ? '대표곡 일시정지' : '대표곡 재생'); };
  au.addEventListener('loadedmetadata', () => { dur.textContent = fmt(au.duration); });
  au.addEventListener('play', () => set(true));
  au.addEventListener('pause', () => set(false));
  au.addEventListener('ended', () => { bar.value = '0'; cur.textContent = '0:00'; });
  au.addEventListener('timeupdate', () => {
    cur.textContent = fmt(au.currentTime);
    if (!seeking && au.duration) bar.value = String(Math.round((au.currentTime / au.duration) * 1000));
  });
  const play = () => au.play().then(() => true, () => false); // 재생이 실제로 시작되면 true
  const tl = box.querySelector('.track-title');
  au.addEventListener('waiting', () => tl?.classList.add('loading')); // 재생 중 버퍼가 비면 제목이 깜빡임
  au.addEventListener('playing', () => tl?.classList.remove('loading'));
  tl?.addEventListener('pointerenter', () => { au.preload = 'auto'; }, { once: true }); // 가사 화면을 누르기 전에 미리 받아 둠
  btn.addEventListener('click', () => (au.paused ? play() : au.pause()));
  bar.addEventListener('input', () => { seeking = true; if (au.duration) cur.textContent = fmt((bar.value / 1000) * au.duration); });
  bar.addEventListener('change', () => { seeking = false; if (au.duration) au.currentTime = (bar.value / 1000) * au.duration; });
  vol.addEventListener('input', () => { au.volume = vol.value / 100; });
  stage(box, () => au.currentTime * 1000, play);
})();

// 이스터에그: 대표곡 제목을 누르면 주변 요소가 화면 가장자리로 밀려나고, 가운데에 가사 타이포그래피가 뜬다.
//  - 가사: archive의 rtf. 줄 시작 시각은 보컬 스템을 whisper로 받아쓴 단어 타이밍.
//    한 줄이 평균 1초라 읽기 어려워서, 뜻이 이어지는 줄을 2~3줄씩 묶어 한 화면에 2~4초 머물게 함.
//  - 글자는 줄 시작에 맞춰 3D로 날아와 박히고, 묶음이 바뀌면 흩어지며 사라진다. 이모지·악어·앨범 커버가 둘레를 떠다닌다.
//  - 소리 데이터(assets/pseudo-env.json)는 음원에서 0.05초 단위로 미리 뽑아 둔 것 — 위젯 오디오는 교차 출처라 직접 분석 불가.
function stage(box, nowMs, play) {
  const title = box.querySelector('.track-title');
  if (!title) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CROC = 'img:assets/favicon.svg', COVER = 'img:assets/cover-pseudonecrosis.jpg?v=3';
  // [[단어별 발음 시각(초)…] 또는 줄 시작, 글, 클래스]. 시각은 보컬 트랙(whisper 단어 시각 + 소리 시작점)에서 잰 값
  const L = [
    [[[0.00, 0.24, 0.36], 'back to basic'], [[0.63, 0.79, 0.95], 'do my race'], [[1.20, 1.48, 1.76], '여긴 아냐 어드벤쳐'], [[2.34, 2.68], '되겠지 미로']], ['🔙', '🏁', '🗺️', '🌀'],
    [[[3.68, 4.21, 4.40], '챙겨봐 두 눈'], [[4.58, 4.78, 4.94, 5.12, 5.25], '2 packs on my back'], [[5.39, 5.50, 5.76], 'you kick off']], ['👀', '🎒', '⚽'],
    [[[6.90, 7.13, 7.51], '난 느꼈어 내리막길'], [[8.12, 8.42, 8.72], '여긴 가속이 붙거든']], ['🎢', '🚀'],
    [[[9.06], 'P4L'], [[10.16, 10.48, 10.79], '아님 못해요 brother']], [CROC, '🤝', CROC],
    [[[11.12, 11.60], 'vision은 canon'], [[11.94, 12.32, 12.64, 12.82], '동급 혹은 그 이상이'], [[13.28, 13.60, 13.78, 13.96], '되지 난 다 걸어']], ['📸', '⚖️', '🎲'],
    [[[14.42, 14.58, 14.75], 'do my things'], [[15.14, 15.64, 15.95], '그리지 꿈을 선명하게']], ['🛠️', '🌈'],
    [[[16.61, 16.82, 17.20], '왜 상대하려 해'], [[17.82, 18.02, 18.20, 18.34, 18.52], '넌 내 상대가 안 되는데']], ['🥊', '🙅'],
    [[[19.64, 19.80, 19.96, 20.12], '꿈만 좇는 개가 됐네'], [[20.72, 21.06, 21.50], '미친 개처럼 짖어볼게']], ['🐕', '🐺', '💭'],
    [[[22.84, 23.07, 23.37], 'RIP your thing'], [[23.72, 23.92, 24.40, 24.59], '난 챙겨볼게 내 인생']], ['🪦', '🔥'],
    [[[26.4], 'PSEUDONECROSIS'], [[27.2, 27.35, 27.5], 'SEMIDIGITAL (feat. wani)', 'credit'], [[27.8, 27.95], 'prod. semidigital', 'credit']], [COVER, '🎧', CROC],
  ];
  const LEAD = 0.2; // 글자가 발음 직전에 자리 잡도록 앞당기는 시간
  // 마디 사이 보컬 차핑(보컬 트랙 소리 시작점에서 잰 시각)
  // [시각, 글, 세기 0~1, 'delay'면 메아리처럼 한쪽으로 늘어지며 옅어짐]. 시각·세기는 보컬 트랙 줄 사이 빈틈의 소리 시작점에서 잼
  const CH = [
    [3.12, '미', 0.6], [3.28, '미', 0.7], [3.40, '미', 0.8], [3.53, '미', 0.9],
    [6.44, 'you', 0.85], [6.70, 'you', 0.9], // 보컬 트랙에서 6.44~6.52, 6.70~6.82에 짧게 끊어 나는 두 번
    [9.40, 'P4L', 1, 'delay'], [9.66, 'P4L', 0.75, 'delay'], [9.81, 'P4L', 0.55, 'delay'], [10.04, 'P4L', 0.35, 'delay'],
    [14.12, '걸어', 0.9],
    [17.42, '해', 0.8], [17.62, '해', 0.9],
    [19.04, '데', 0.7], [19.22, '데', 0.8], [19.40, '데', 0.9],
    [20.44, '네', 0.8],
    [22.40, '🐕', 0.8], [22.62, '🐕', 0.9], [22.75, '🐕', 1],
    [24.99, '', 1, 'ring'], [25.19, '', 0.7, 'ring'], [25.42, '', 0.45, 'ring'], // 인생 뒤 woah 딜레이: 글자 없이 퍼지는 고리
  ];
  // 0:25.6부터 앞 부분을 피치 낮춰 반복 → 배경에 크게 다시 흘림(보컬 엔벨로프 상관 0.69, 같은 속도)
  const REP = 25.6, REP_END = 48, BREAK = 50.9, BREAK_END = 90; // 브레이크 비트: 킥이 빠지는 0:51 ~ 소리가 줄어드는 1:30
  const RISE = 46.5, RISE_TOP = 50.4; // riser: 음이 786Hz→1.8kHz로 올라가는 구간(스펙트럼 피크 추적), 50.4~50.9는 서브만 남는 틈
  const BGW = [];
  for (let k = 0; k < L.length - 2; k += 2) for (const [times, text] of L[k]) text.split(' ').forEach((w, wi) => BGW.push([times[wi] ?? times[0], w]));
  // 한 화면에 한 줄. 다음 줄까지 0.75초도 안 남는 짧은 줄만 다음 줄과 묶어 최대 두 줄
  const G = [];
  for (let k = 0; k < L.length; k += 2) {
    const lines = L[k], emos = L[k + 1], packs = [];
    for (let j = 0; j < lines.length; j++) {
      const pk = [lines[j]];
      if (j + 1 < lines.length && lines[j + 1][0][0] - lines[j][0][0] < 0.75) pk.push(lines[++j]);
      packs.push(pk);
    }
    const credits = k === L.length - 2;
    if (credits) packs.splice(0, packs.length, lines); // 제목+크레딧은 한 화면
    packs.forEach((pk, j) => {
      const mine = emos.filter((_, e) => e % packs.length === j);
      G.push([Math.max(0, pk[0][0][0] - LEAD), pk, mine.length ? mine : [emos[j % emos.length]]]);
    });
  }
  const SEL = '.photo-box, .term, .hero h1, .lede, .mail, .socials .btn, .fact, .sec-head, .tl-head, .tl-year, .award-grid > *, .project-grid > *';
  const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);
  const ease = (dt, r) => 1 - Math.exp(-dt * r);
  const back = (x) => { const c = 1.7; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; }; // 살짝 넘쳤다 돌아오는 등장 곡선
  const clamp = (x) => Math.max(0, Math.min(1, x));
  let chI = 0, bgI = 0, lastT = 0, crowd = [], crI = 0;
  const mkCrowd = (e) => { // 반복 구간에 쌓이는 이모지
    const el = document.createElement('span'); el.className = 'stage-emo';
    if (e.startsWith('img:')) { const im = new Image(); im.src = e.slice(4); im.alt = ''; el.append(im); el.classList.add('img'); } else el.textContent = e;
    view.append(el);
    const a = rnd(0, TAU), rx = rnd(0.26, 0.44), ry = rnd(0.22, 0.4);
    return { e, el, born: performance.now() / 1000, a, rx, ry, ph: rnd(0, TAU), spin: rnd(-40, 40), x: Math.cos(a) * innerWidth * rx, y: Math.sin(a) * innerHeight * ry, vx: 0, vy: 0, rot: 0, w: 0, rad: 0, swim: e === CROC };
  };
  let dly = 0, mouse = null, boomed = false;
  // 커서(터치) 위치, 화면 가운데 기준
  const aim = (ev) => { mouse = on ? { x: ev.clientX - innerWidth / 2, y: ev.clientY - innerHeight / 2 } : null; };
  addEventListener('pointermove', aim, { passive: true }); addEventListener('pointerdown', aim, { passive: true });
  addEventListener('pointerup', (ev) => { if (ev.pointerType !== 'mouse') mouse = null; });
  document.addEventListener('pointerleave', () => { mouse = null; });
  const pop = (x, y, a) => { // 커서 충돌: 퍼지는 고리 + 튕겨 나가는 방향으로 불꽃 몇 개
    if (view.querySelectorAll('.stage-pop').length > 12) return;
    const el = document.createElement('span'); el.className = 'stage-pop';
    el.style.cssText = `--x:${x.toFixed(0)}px;--y:${y.toFixed(0)}px`;
    for (let k = 0; k < 6; k++) {
      const sp = document.createElement('i'), d = a + rnd(-0.9, 0.9), r = rnd(40, 90);
      sp.style.cssText = `--dx:${(Math.cos(d) * r).toFixed(0)}px;--dy:${(Math.sin(d) * r).toFixed(0)}px`; el.append(sp);
    }
    view.append(el); setTimeout(() => el.remove(), 600);
  };
  // 원(이모지) ↔ 상자(글자 줄·플레이어) 충돌: 밀어내고 법선 방향 속도를 반사
  const hitBox = (c, b, e) => {
    const qx = Math.max(b.l, Math.min(c.x, b.r)), qy = Math.max(b.t, Math.min(c.y, b.b));
    let nx = c.x - qx, ny = c.y - qy, d = Math.hypot(nx, ny);
    if (d >= c.rad) return;
    if (d === 0) { // 중심이 상자 안: 가장 가까운 변 밖으로
      const m = [c.x - b.l, b.r - c.x, c.y - b.t, b.b - c.y], i = m.indexOf(Math.min(...m));
      nx = [-1, 1, 0, 0][i]; ny = [0, 0, -1, 1][i]; c.x += nx * (m[i] + c.rad); c.y += ny * (m[i] + c.rad);
    } else { nx /= d; ny /= d; c.x += nx * (c.rad - d); c.y += ny * (c.rad - d); }
    const vn = c.vx * nx + c.vy * ny;
    if (vn < 0) { c.vx -= (1 + e) * vn * nx; c.vy -= (1 + e) * vn * ny; }
  };
  const burst = ([, txt, lv, kind], k) => { // 차핑: 근처 글자를 잘라 반복 / delay: 한쪽으로 밀리며 옅어지는 메아리
    const el = document.createElement('span'); el.className = 'stage-chop' + (kind ? ' ' + kind : ''); el.textContent = txt;
    let x, y;
    if (kind === 'ring') { x = 0; y = 0; }
    else if (kind === 'delay') { dly = lv >= 1 ? 1 : dly + 1; x = dly * innerWidth * 0.09; y = dly * innerHeight * 0.07; }
    else { const a = k * 2.4 + rnd(-0.4, 0.4), r = rnd(0.18, 0.3); x = Math.cos(a) * r * innerWidth; y = Math.sin(a) * r * innerHeight; }
    el.style.cssText = `--x:${x.toFixed(0)}px;--y:${y.toFixed(0)}px;--r:${kind ? 0 : rnd(-14, 14).toFixed(0)}deg;--lv:${lv}`;
    view.append(el); el.addEventListener('animationend', () => el.remove());
  };
  const echo = (w, k) => {
    if (view.querySelectorAll('.stage-echo').length >= 9) return; // 너무 빽빽하면 건너뜀 // 피치 낮춘 반복: 배경에 늘어진 큰 글자가 천천히 흐름
    const el = document.createElement('span'); el.className = 'stage-echo' + (k % 3 === 0 ? ' fill' : ''); el.textContent = w;
    el.style.cssText = `--y:${rnd(-42, 42).toFixed(0)}vh;--d:${rnd(4, 6).toFixed(1)}s;--dir:${k % 2 ? 1 : -1}`;
    view.prepend(el); el.addEventListener('animationend', () => el.remove());
  };
  let env = null, on = false, raf = 0, last = 0, pieces = [], view, groups = [], cur = -1, hint, eS = 0, bS = 0, hS = 0, kick = 0, kS = 0, lastI = -1;
  let bg, bgOn = 0, pb = 0, hitB = 0, bH = 0, dropHit = false;
  const wave = () => { // 저음 타격: 가운데서 퍼지는 충격파
    if (bg.childElementCount > 5) return;
    const w = document.createElement('i'); bg.append(w); w.addEventListener('animationend', () => w.remove());
  };
  const level = (arr, f) => { const i = Math.floor(f), t = f - i; return ((arr[i] ?? 0) * (1 - t) + (arr[i + 1] ?? 0) * t) / 99; };

  const makeGroup = (gi) => {
    const [, lines, emos] = G[gi], el = document.createElement('div');
    el.className = `stage-group v${gi % 4}`;
    const chars = [], sprites = [];
    lines.forEach(([times, text, cls]) => {
      const line = document.createElement('div');
      line.className = 'stage-line' + (cls ? ' ' + cls : '');
      const words = text.split(' ');
      console.assert(times.length === words.length || times.length === 1, 'lyric timing', text);
      words.forEach((w, wi) => {
        const ws = document.createElement('span'); ws.className = 'stage-word';
        const at = (times[wi] ?? times[times.length - 1] + 0.15 * (wi - times.length + 1)) - LEAD;
        [...w].forEach((ch, ci) => {
          const c = document.createElement('span'); c.className = 'stage-ch'; c.textContent = ch; ws.append(c);
          chars.push({ el: c, at: at + ci * 0.01, dx: rnd(-1, 1) * 240, dy: rnd(-1, 1) * 180, dz: rnd(300, 800), r: rnd(-100, 100), ox: rnd(-1, 1), oy: rnd(-1, 1), ph: rnd(0, TAU) });
        });
        line.append(ws, ' ');
      });
      el.append(line);
    });
    emos.forEach((e, k) => {
      const sp = document.createElement('span'); sp.className = 'stage-emo';
      if (e.startsWith('img:')) { const im = new Image(); im.src = e.slice(4); im.alt = ''; sp.append(im); sp.classList.add('img'); }
      else sp.textContent = e;
      const a = (k / emos.length) * TAU + rnd(-0.5, 0.5) + gi;
      sprites.push({ el: sp, at: G[gi][0] + 0.2 + k * 0.35, a, rx: rnd(0.32, 0.42), ry: rnd(0.28, 0.36), spin: rnd(-40, 40), ph: rnd(0, TAU), swim: e === CROC });
      view.append(sp);
    });
    view.append(el);
    if (gi === G.length - 1) el.classList.add('calm');
    return { el, chars, sprites, emos, out: -1, calm: gi === G.length - 1 };
  };
  const frame = (now) => {
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    const t = nowMs() / 1000, f = t * 20, T = now / 1000;
    if (env) {
      bS += (level(env.bass, f) - bS) * ease(dt, 7); hS += (level(env.high, f) - hS) * ease(dt, 7);
      const i = Math.floor(f); if (i !== lastI) { if (env.kickSet.has(i)) kick = 1; lastI = i; }
    }
    kick *= Math.exp(-dt * 6); kS += (kick - kS) * ease(dt, 20);
    // 드랍(0:50.9) 이후 배경: 브레이크 비트의 저음 타격마다 충격파+빛 펌프. 킥 목록은 브레이크에서 거의 비어서 엔벨로프 튐으로 잡음
    if (bg && env) {
      const drop = on && t >= BREAK - 0.05 && t < BREAK_END;
      bgOn += ((drop ? 1 : 0) - bgOn) * ease(dt, drop ? 10 : 2);
      const rb = level(env.bass, f);
      // 드랍 직전 0.5초는 서브 베이스만 길게 깔려 기준선이 높음 → 첫 타격(0:50.9)이 '튐'으로 안 잡혀서 드랍 순간에 직접 터뜨림
      if (drop && !dropHit) { dropHit = true; hitB = T; bH = 1; wave(); pb = 0; }
      if (t < BREAK - 0.05) dropHit = false;
      if (drop && rb > 0.55 && rb - pb > 0.1 && T - hitB > 0.18) { hitB = T; bH = 1; wave(); }
      pb += (rb - pb) * ease(dt, 6); // 느리게 따라가는 기준선보다 확 튀면 타격 bH *= Math.exp(-dt * 7);
      const st = bg.style;
      st.opacity = bgOn.toFixed(3);
      st.setProperty('--s', (1 + 0.18 * bS + 0.22 * bH).toFixed(3));
      st.setProperty('--g', (0.06 + 0.22 * bH).toFixed(3));
    }
    eS += ((on ? 1 : 0) - eS) * ease(dt, on ? 2.4 : 3.5);
    // 1) 주변 요소를 가장자리로
    const W = innerWidth, H = innerHeight, R0 = Math.hypot(W, H) * 0.42;
    let moving = eS * 100;
    for (const p of pieces) {
      let tx = 0, ty = 0, rz = 0, sc = 1, op = 1;
      if (on) {
        if (p.track) { tx = W / 2 - p.cx; ty = H - 64 - p.cy; }
        else {
          const vx = p.cx - W / 2, vy = p.cy - H / 2, d = Math.hypot(vx, vy) || 1, push = Math.max(0, R0 - d) + 40;
          tx = (vx / d) * push * (1 + 0.15 * kS); ty = (vy / d) * push * (1 + 0.15 * kS); rz = (vx / d) * 6; sc = 0.85; op = 0.35;
        }
      }
      const st = p.st, a = ease(dt, on ? 3 : 4);
      st.x += (tx - st.x) * a; st.y += (ty - st.y) * a; st.r += (rz - st.r) * a; st.s += (sc - st.s) * a; st.o += (op - st.o) * a;
      moving = Math.max(moving, Math.abs(st.x), Math.abs(st.y), Math.abs(st.s - 1) * 400, Math.abs(st.r) * 10, Math.abs(1 - st.o) * 100);
      p.el.style.transform = `translate(${st.x.toFixed(1)}px,${st.y.toFixed(1)}px) rotate(${st.r.toFixed(2)}deg) scale(${st.s.toFixed(3)})`;
      if (!p.track) p.el.style.opacity = st.o.toFixed(3);
      else p.el.style.boxShadow = `0 12px 40px rgba(0,29,58,${(0.18 * eS).toFixed(3)})`;
    }
    // 2) 가사 묶음
    view.style.opacity = eS.toFixed(3);
    view.style.setProperty('--pulse', (1 + 0.06 * bS + 0.04 * kS).toFixed(3));
    if (on && !still) {
      if (t < lastT - 0.3) { chI = 0; bgI = 0; crI = 0; crowd.forEach((c) => c.el.remove()); crowd = []; } // 뒤로 감으면 다시
      while (chI < CH.length && CH[chI][0] <= t) { if (t - CH[chI][0] < 0.25) burst(CH[chI], chI); chI++; }
      const tb = t - REP;
      while (bgI < BGW.length && tb >= 0 && t < REP_END && BGW[bgI][0] <= tb) { if (tb - BGW[bgI][0] < 0.4) echo(BGW[bgI][1], bgI); bgI++; }
      while (crI < G.length - 1 && tb >= G[crI][0]) { if (tb - G[crI][0] < 1) G[crI][2].forEach((e) => { if (!crowd.some((c) => c.e === e) && !groups.some((g) => g.out < 0 && g.emos.includes(e))) crowd.push(mkCrowd(e)); }); crI++; } // 화면 전체에서 같은 이모지는 하나만(크레딧 둘레의 커버·헤드폰·악어와도 안 겹치게) // 가사 묶음이 다시 나올 때마다 그 이모지가 쌓임
    }
    lastT = t;
    let gi = -1; for (let j = 0; j < G.length; j++) if (G[j][0] <= t) gi = j;
    if (on && gi !== cur) {
      for (const g of groups) if (g.out < 0) g.out = T;
      if (gi >= 0) groups.push(makeGroup(gi));
      cur = gi;
    }
    groups = groups.filter((g) => {
      if (g.out >= 0 && T - g.out > 0.9) { g.el.remove(); g.sprites.forEach((s) => s.el.remove()); return false; }
      return true;
    });
    for (const g of groups) {
      if (g.calm) g.el.style.setProperty('--pulse', (1 + 0.02 * bS + 0.015 * kS).toFixed(4)); // 크레딧은 약하게 숨쉬기
      const q = g.out < 0 ? 0 : clamp((T - g.out) / 0.8);
      g.chars.forEach((c, n) => {
        const p = still ? 1 : clamp((t - c.at) / 0.25), e = back(p);
        const m = g.calm ? 0.2 : 1, jx = Math.sin(T * 40 + c.ph) * hS * 2.5 * m, bounce = -Math.abs(Math.sin(n * 0.9 + T * 2)) * kS * 18 * m;
        const x = c.dx * (1 - e) + c.ox * q * 420 + jx, y = c.dy * (1 - e) + c.oy * q * 300 + bounce + q * q * 200;
        const z = c.dz * (1 - e) - q * 400, r = c.r * (1 - e) + c.ox * q * 180;
        c.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px) rotate(${r.toFixed(1)}deg)`;
        c.el.style.opacity = (Math.min(1, p * 2) * (1 - q)).toFixed(3);
        c.el.classList.toggle('hit', p > 0 && p < 1);
      });
      for (const s of g.sprites) {
        const p = still ? 1 : clamp((t - s.at) / 0.5), e = back(p);
        let x, y;
        if (s.swim) { // 악어는 화면을 가로질러 헤엄침
          const u = ((T * 0.12 + s.ph) % 1.4) - 0.2;
          x = (u - 0.5) * W; y = Math.sin(T * 2 + s.ph) * 24 + (s.a % 2 > 1 ? -1 : 1) * H * 0.3;
        } else {
          const a = s.a + T * 0.25;
          x = Math.cos(a) * W * s.rx; y = Math.sin(a) * H * s.ry + Math.sin(T * 1.6 + s.ph) * 14;
        }
        // 커서에 밀린 만큼(용수철로 제자리 복귀) — 악어·앨범 커버 등 가사 둘레 이모지도 커서와 부딪힘
        s.px ??= 0; s.py ??= 0; s.vx ??= 0; s.vy ??= 0;
        s.vx += (-s.px * 30 - s.vx * 6) * dt; s.vy += (-s.py * 30 - s.vy * 6) * dt; s.px += s.vx * dt; s.py += s.vy * dt;
        x += s.px; y += s.py;
        if (mouse && p > 0.5 && q < 0.5) {
          s.w ||= s.el.offsetWidth;
          const dx = x - mouse.x, dy = y - mouse.y, d = Math.hypot(dx, dy) || 1, R = s.w * 0.45 + 60;
          if (d < R) {
            const nx = dx / d, ny = dy / d, add = Math.max(0, 700 - (s.vx * nx + s.vy * ny));
            s.px += nx * (R - d); s.py += ny * (R - d); x += nx * (R - d); y += ny * (R - d); s.vx += nx * add; s.vy += ny * add;
            if (T - (s.hit || 0) > 0.25) { s.hit = T; pop(mouse.x + nx * 60, mouse.y + ny * 60, Math.atan2(ny, nx)); }
          }
        }
        y -= q * 160;
        const hp = Math.exp(-(T - (s.hit || -9)) * 8);
        s.el.style.filter = hp > 0.02 ? `drop-shadow(0 0 ${(18 * hp).toFixed(1)}px rgba(49,130,246,${(0.9 * hp).toFixed(2)})) brightness(${(1 + 0.5 * hp).toFixed(2)})` : '';
        const sc = e * (1 + 0.25 * kS + 0.35 * hp) * (1 - q * 0.5), rot = Math.sin(T + s.ph) * s.spin + (1 - e) * 180;
        s.el.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${rot.toFixed(1)}deg) scale(${sc.toFixed(3)})${s.swim ? ' scaleX(-1)' : ''}`;
        s.el.style.opacity = (Math.min(1, p * 2) * (1 - q)).toFixed(3);
      }
    }
    // 3) 반복 구간 이모지: 벽·글자·플레이어·커서와 부딪히는 물리(이모지끼리는 겹쳐도 통과).
    //    평소엔 가장자리 궤도로 끌리고, riser 동안 가운데로 점점 모였다가, 드랍에 사방으로 터지고 브레이크 동안 빠르게 튕김
    if (crowd.length) {
      const wild = t >= BREAK && t < BREAK_END, pull = t < BREAK ? clamp((t - RISE) / (RISE_TOP - RISE)) : 0, e = wild ? 0.95 : 0.6;
      if (wild && !boomed) { boomed = true; for (const c of crowd) { const d = Math.hypot(c.x, c.y) || 1, v = rnd(1000, 1600); c.vx = (c.x / d) * v; c.vy = (c.y / d) * v; } }
      if (t < BREAK) boomed = false;
      const toBox = (r) => ({ l: r.left - W / 2, r: r.right - W / 2, t: r.top - H / 2, b: r.bottom - H / 2 });
      const boxes = groups.filter((g) => g.out < 0).flatMap((g) => [...g.el.querySelectorAll('.stage-line')]).map((l) => l.getBoundingClientRect()).filter((r) => r.width).concat(box.getBoundingClientRect()).map(toBox);
      for (const c of crowd) {
        const p = clamp((T - c.born) / 0.6);
        const hp = c.hp = Math.exp(-(T - (c.hit || -9)) * 8); // 커서에 맞으면 잠깐 부풀었다 돌아옴
        c.sc = back(p) * (1 + 0.3 * kS + 0.35 * hp) * (wild ? 1.15 : 0.85);
        c.w ||= c.el.offsetWidth; c.rad = c.w * 0.45 * c.sc;
        if (wild) { // 속도를 일정하게 유지, 킥마다 가속
          const sp = Math.hypot(c.vx, c.vy) || 1, g = 1 + ((750 * (1 + kS)) / sp - 1) * ease(dt, 3);
          c.vx *= g; c.vy *= g; c.rot += c.spin * 8 * dt;
        } else { // 궤도 목표점으로 끌리는 용수철. riser에서 목표가 가운데로 줄고 용수철이 세짐
          const a = c.a + T * 0.2, sh = 1 - 0.7 * pull, k = 8 + 40 * pull, damp = 4 + 6 * pull;
          const tx = Math.cos(a) * W * c.rx * sh, ty = Math.sin(a) * H * c.ry * sh + Math.sin(T * 1.6 + c.ph) * 14;
          c.vx += ((tx - c.x) * k - c.vx * damp) * dt; c.vy += ((ty - c.y) * k - c.vy * damp) * dt;
          c.rot += (Math.sin(T + c.ph) * c.spin - c.rot) * ease(dt, 2);
        }
        if (mouse) { // 커서 반경 안에 들면 반대편으로 튕겨 나감
          const dx = c.x - mouse.x, dy = c.y - mouse.y, d = Math.hypot(dx, dy) || 1, R = c.rad + 60;
          if (d < R) {
            const nx = dx / d, ny = dy / d, add = Math.max(0, 700 - (c.vx * nx + c.vy * ny));
            c.x = mouse.x + nx * R; c.y = mouse.y + ny * R; c.vx += nx * add; c.vy += ny * add;
            if (T - (c.hit || 0) > 0.25) { c.hit = T; pop(mouse.x + nx * 60, mouse.y + ny * 60, Math.atan2(ny, nx)); } // 닿은 자리에 튕김 효과
          }
        }
        const sp = Math.hypot(c.vx, c.vy); if (sp > 2500) { c.vx *= 2500 / sp; c.vy *= 2500 / sp; }
        c.x += c.vx * dt; c.y += c.vy * dt;
      }
      for (const c of crowd) {
        for (const b of boxes) hitBox(c, b, e);
        const xm = W / 2 - c.rad, ym = H / 2 - c.rad; // 벽
        if (c.x > xm) { c.x = xm; c.vx = -Math.abs(c.vx) * e; } else if (c.x < -xm) { c.x = -xm; c.vx = Math.abs(c.vx) * e; }
        if (c.y > ym) { c.y = ym; c.vy = -Math.abs(c.vy) * e; } else if (c.y < -ym) { c.y = -ym; c.vy = Math.abs(c.vy) * e; }
        c.el.style.transform = `translate(-50%,-50%) translate(${c.x.toFixed(1)}px,${c.y.toFixed(1)}px) rotate(${c.rot.toFixed(1)}deg) scale(${c.sc.toFixed(3)})${c.swim ? ' scaleX(-1)' : ''}`;
        c.el.style.opacity = Math.min(1, clamp((T - c.born) / 0.6) * 2).toFixed(3);
        c.el.style.filter = c.hp > 0.02 ? `drop-shadow(0 0 ${(18 * c.hp).toFixed(1)}px rgba(49,130,246,${(0.9 * c.hp).toFixed(2)})) brightness(${(1 + 0.5 * c.hp).toFixed(2)})` : '';
      }
    }
    if (!on && moving < 0.1 && eS < 0.003) return stop();
    raf = requestAnimationFrame(frame);
  };
  const start = () => {
    const vr = (r) => r.bottom > 0 && r.top < innerHeight;
    pieces = [...document.querySelectorAll(SEL)].filter((el) => vr(el.getBoundingClientRect())).concat(box).map((el) => {
      const r = el.getBoundingClientRect(); el.classList.add('stage-piece');
      return { el, track: el === box, cx: r.left + r.width / 2, cy: r.top + r.height / 2, st: { x: 0, y: 0, r: 0, s: 1, o: 1 } };
    });
    view = document.createElement('div'); view.className = 'stage'; view.setAttribute('aria-hidden', 'true');
    bg = document.createElement('div'); bg.className = 'stage-bg'; view.append(bg); bgOn = 0;
    document.body.append(view);
    document.documentElement.classList.add('staging');
    hint = Object.assign(document.createElement('button'), { type: 'button', className: 'stage-exit', textContent: '🐊 돌아가기 (Esc)' });
    hint.addEventListener('click', toggle);
    document.body.append(hint);
    cur = -1; last = 0; chI = 0; bgI = 0; lastT = 0; crI = 0; crowd = []; raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    for (const p of pieces) { p.el.style.transform = ''; p.el.style.opacity = ''; p.el.style.boxShadow = ''; p.el.classList.remove('stage-piece'); }
    pieces = []; groups = []; crowd = []; view?.remove(); hint?.remove();
    document.documentElement.classList.remove('staging');
  };
  let envP;
  const loadEnv = () => (envP ??= fetch('assets/pseudo-env.json').then((r) => r.json()).then((d) => ({ ...d, kickSet: new Set(d.kick) })).catch(() => null));
  box.addEventListener('pointerenter', () => { loadEnv(); }, { once: true }); // 누르기 전에 미리 받아 둠
  let waiting = false;
  const toggle = async () => {
    if (waiting) return;
    on = !on;
    if (hint) hint.hidden = !on;
    if (!on) { for (const g of groups) if (g.out < 0) g.out = performance.now() / 1000; return; }
    if (pieces.length) { play(); return; } // 나가는 중에 다시 누름
    // 재생은 await 전에 시작해야 함: 사파리·크롬은 클릭 직후가 아니면 소리 재생을 막음 → 그러면 0초에 멈춘 채 첫 줄만 보임
    waiting = true; title.classList.add('loading');
    const [ok, data] = await Promise.all([play(), loadEnv()]);
    waiting = false; title.classList.remove('loading');
    env = data;
    if (!ok) { on = false; if (hint) hint.hidden = true; return; }
    if (on) start();
  };
  title.addEventListener('click', (ev) => { ev.preventDefault(); document.activeElement?.blur(); toggle(); });
  title.style.cursor = 'pointer';
  addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && on) toggle(); });
}
