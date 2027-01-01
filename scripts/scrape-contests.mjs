#!/usr/bin/env node
/* ============================================================
   WANI.SYS — CONTEST RADAR SCRAPER
   AI 공모전 / 개발 해커톤·경진대회 / 창업 공모전 공고를 여러 사이트에서
   긁어 contests/data.json 하나로 합친다. 의존성 없음(Node 20+ 내장 fetch).

   실행:  node scripts/scrape-contests.mjs        (hub/ 루트에서)
   출력:  contests/data.json  — 페이지(contests/index.html)가 fetch해서 그림

   소스:
     linkareer  https://linkareer.com/list/contest   (GraphQL, 공모전 전체)
     hola       https://holaworld.io/hola-it         (REST, hackathon/contest)
     wevity     https://www.wevity.com               (HTML, IT/SW/과학/아이디어/영상 분야)
     devevent   github.com/brave-people/Dev-Event    (README 마크다운, 분류=대회)
     kstartup   https://www.k-startup.go.kr          (HTML, 모집중 사업공고)
     contestkorea · allcon                           (국내 — scripts/korea-sources.mjs)
     aicontest · devpost · aifilm · hack123          (해외 — scripts/global-sources.mjs)

   설계 메모:
   - 소스 하나가 죽어도 전체가 죽지 않는다. 실패한 소스는 직전 data.json의
     항목을 그대로 유지하고 meta.sources[name].error 에 이유를 남긴다.
     점검 페이지처럼 HTTP 200인데 0건인 경우도 실패로 본다.
   - firstSeen 은 직전 data.json에서 이어받는다 (페이지의 NEW 배지용).
   - wevity 상세 페이지(접수기간·상금·공식 홈페이지)는 새 항목만 가져오고
     나머지는 직전 결과를 캐시로 쓴다 — 상대 서버에 부담 안 주기 위해.
   - 제목 정규화로 소스 간 중복을 합친다 (sources 배열에 출처 전부 보존).
   ============================================================ */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadProfile, gradeItem, buildRecommendation, scoreItem } from "./relevance.mjs";
import { scrapeAicontest, scrapeDevpost, scrapeAifilm, scrapeHack123 } from "./global-sources.mjs";
import { scrapeContestKorea, scrapeAllcon, readNotice } from "./korea-sources.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(ROOT, "contests/data.json");
const RECOMMEND_OUT = resolve(ROOT, "contests/recommend.json");
const RULES_PATH = resolve(ROOT, "contests/relevance-rules.json");
const UA = "Mozilla/5.0 (compatible; toowani-contest-radar/1.0; +https://toowani.com/contests/)";
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/* ---------- 분류 규칙 ----------
   제목(+소스 분야명)에 대해 정규식으로 태그를 붙인다. 태그가 하나도 없으면
   버린다(단, 소스 자체가 개발 행사 전용인 경우는 dev 강제). */
const RULES = {
  ai: /\bAI\b|A\.I\.|인공지능|생성형|생성 ?AI|LLM|GPT|딥러닝|머신러닝|기계학습|데이터 ?분석|빅데이터|데이터 ?활용|프롬프트|에이전트|\bML\b|\bDL\b|컴퓨터 ?비전|자연어|NLP|Deep ?Learning|Machine ?Learning|AIGC|바이브 ?코딩|Vibe ?Coding|딥페이크|로보틱스|자율주행/i,
  dev: /해커톤|Hackathon|메이커톤|아이디어톤|Ideathon|경진대회|챌린지|Challenge|개발 ?(공모전|대회|콘테스트|경진)|코딩|프로그래밍|Programming|\bSW\b|소프트웨어|Software|앱 ?(개발|공모|콘테스트)|\bApp\b|게임 ?(개발|잼|제작)|Game ?Jam|알고리즘|오픈소스|Open ?Source|API|블록체인|Web3|클라우드|IoT|임베디드|로봇|드론|버그 ?바운티|CTF|보안 ?(대회|경진)|데이터톤|Datathon|캡스톤|ICT|디지털 ?(혁신|전환|서비스)|플랫폼 ?(개발|공모)|테크|Tech/i,
  startup: /창업|스타트업|Startup|사업화|예비 ?창업|데모 ?데이|Demo ?Day|\bIR\b|투자 ?유치|비즈니스 ?(모델|아이디어|플랜)|\bBM\b|엑셀러레이팅|Accelerat|인큐베이팅|벤처|Venture|기업가 ?정신|사업 ?계획서|피칭|Pitch/i,
  video: /영상|비디오|Video|UCC|숏폼|Short-?form|쇼츠|Shorts|필름|Film|영화|다큐|애니메이션|모션 ?그래픽|콘텐츠|미디어 ?아트|뮤직 ?비디오/i,
  music: /음악|작곡|작사|노래|뮤직|음원|힙합|랩 ?(대회|배틀|공모)|비트 ?메이킹|로고 ?송|CM ?송|가요제|싱어송라이터|\bSong\b|\bMusic\b/i,
  idea: /아이디어|기획|제안|정책|브랜딩?|네이밍|이름 ?공모|명칭|슬로건|홍보|마케팅|광고|캠페인|문제 ?해결|리빙 ?랩|활용 ?사례|우수 ?사례/i,
  design: /디자인|캐릭터|로고|포스터|굿즈|일러스트|이모티콘|폰트|웹툰|엠블럼|\bDesign\b/i,
};
/* 명백히 청소년·아동 전용은 뺀다 (대학생·일반 포함이면 유지) */
const YOUTH_ONLY = /초등|중학생|고등학생|고교생|중고생|초중고|청소년|어린이|유아|아동|키즈|Kids/i;
const ADULT_OK = /대학|일반인|일반부|성인|누구나|전 ?국민|제한 ?없|청년|직장인|전문가/i;
/* 공모전이 아닌 행사(취업 멘토링·포럼·밋업 등) — 제목에 대회 성격 단어가 없을 때만 뺀다 */
const NOISE = /취업|이직|멘토링|컨퍼런스|Conference|세미나|강연|채용|설명회|박람회|포럼|Forum|밋업|Meet-?up|부트캠프|Bootcamp|워크숍|Workshop|웨비나|Webinar|교육생|수강생|스터디|입주기업|주관기관/i;
const CONTESTY = /공모|경진|대회|해커톤|Hackathon|챌린지|Challenge|콘테스트|Contest|경연|어워드|Award|데모 ?데이|Demo ?Day|메이커톤|아이디어톤|Competition|Jam/i;

const TAG_MIN = { ai: 1, dev: 1, startup: 1, video: 1, music: 1, idea: 1, design: 1 };

function classify(text, forced = []) {
  const tags = new Set(forced);
  for (const [tag, re] of Object.entries(RULES)) if (re.test(text)) tags.add(tag);
  return [...tags].filter((t) => TAG_MIN[t]);
}
function isYouthOnly(text) {
  return YOUTH_ONLY.test(text) && !ADULT_OK.test(text);
}
function isNoise(title) {
  return NOISE.test(title) && !CONTESTY.test(title);
}
/* 모든 소스 공통 마지막 관문 */
function reject(title, extra = "") {
  return isYouthOnly(`${title} ${extra}`) || isNoise(title);
}

/* ---------- 유틸 ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function fetchText(url, opts = {}, retries = 2) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, {
        ...opts,
        headers: { "user-agent": UA, "accept-language": "ko,en;q=0.8", ...(opts.headers || {}) },
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return await res.text();
    } catch (e) {
      if (i >= retries) throw e;
      await sleep(800 * (i + 1));
    }
  }
}
async function fetchJSON(url, opts) {
  return JSON.parse(await fetchText(url, opts));
}
/* 동시성 제한 map */
async function pmap(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx], idx);
      }
    })
  );
  return out;
}
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·" };
function decode(s) {
  return String(s || "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, k) => ENT[k.toLowerCase()] ?? m);
}
const strip = (html) => decode(String(html || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
/* epoch ms / ISO → KST 기준 YYYY-MM-DD */
function kstDate(v) {
  if (v == null || v === "") return null;
  const t = typeof v === "number" ? v : Date.parse(v);
  if (!Number.isFinite(t)) return null;
  return new Date(t + KST_OFFSET_MS).toISOString().slice(0, 10);
}
const todayKST = () => kstDate(Date.now());
const pad2 = (n) => String(n).padStart(2, "0");
/* 중복 병합용 제목 키 */
function titleKey(t) {
  return String(t)
    .toLowerCase()
    .replace(/[\[\(【].*?[\]\)】]/g, " ") // [주최] (부제) 제거
    .replace(/제\s*\d+\s*회|\d{4}\s*년?|20\d\d/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .trim();
}

/* ============================================================
   SOURCE 1 — linkareer (GraphQL)
   ============================================================ */
async function scrapeLinkareer() {
  const endpoint = "https://api.linkareer.com/graphql";
  const query = `query ActivityList($filterBy: ActivityFilter, $orderBy: ActivityOrder, $pagination: Pagination) {
    activities(filterBy: $filterBy, orderBy: $orderBy, pagination: $pagination) {
      totalCount nodes { id title organizationName recruitCloseAt recruitStartAt createdAt categories { name } targets { name } }
    } }`;
  const out = [];
  const PAGE_SIZE = 100; // 서버 상한. 더 크게 요청해도 100개만 주므로 이 값으로 끝을 계산해야 한다
  let got = 0;
  for (let page = 1; page <= 20; page++) {
    const body = JSON.stringify({
      operationName: "ActivityList",
      variables: {
        filterBy: { activityTypeID: "3", status: "OPEN" },
        orderBy: { direction: "DESC", field: "CREATED_AT" },
        pagination: { page, pageSize: PAGE_SIZE },
      },
      query,
    });
    const res = await fetchJSON(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://linkareer.com", referer: "https://linkareer.com/list/contest" },
      body,
    });
    if (res.errors) throw new Error("linkareer graphql: " + JSON.stringify(res.errors).slice(0, 200));
    const { nodes, totalCount } = res.data.activities;
    for (const n of nodes) {
      const cats = (n.categories || []).map((c) => c.name);
      const targets = (n.targets || []).map((c) => c.name).join(", ");
      const text = `${n.title} ${cats.join(" ")}`;
      const forced = [];
      if (cats.includes("창업")) forced.push("startup");
      const tags = classify(text, forced);
      if (!tags.length) continue;
      if (reject(n.title, targets)) continue;
      out.push({
        id: `linkareer:${n.id}`,
        source: "linkareer",
        title: n.title.trim(),
        host: n.organizationName || null,
        url: `https://linkareer.com/activity/${n.id}`,
        officialUrl: null,
        applyStart: kstDate(n.recruitStartAt),
        applyEnd: kstDate(n.recruitCloseAt),
        postedAt: kstDate(n.createdAt),
        prize: null,
        place: null,
        target: targets || null,
        sourceCategory: cats.join(", ") || null,
        tags,
      });
    }
    got += nodes.length;
    if (got >= totalCount || nodes.length === 0) break; // 받은 개수로 판단 — 상한이 또 바뀌어도 빠뜨리지 않는다
    await sleep(300);
  }
  // 공식 홈페이지 URL은 상세 쿼리로 (실패해도 무시)
  await pmap(out, 4, async (it) => {
    try {
      const id = it.id.split(":")[1];
      const res = await fetchJSON(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://linkareer.com", referer: it.url },
        body: JSON.stringify({ query: `{ activity(id: ${id}) { id homepageURL detailText { text } } }` }),
      });
      const u = res?.data?.activity?.homepageURL;
      if (u && /^https?:\/\//.test(u)) it.officialUrl = u;
      const notice = readNotice(res?.data?.activity?.detailText?.text);
      if (notice) it.notice = notice;
    } catch { /* optional */ }
    await sleep(120);
  });
  return out;
}

/* ============================================================
   SOURCE 2 — holaworld.io (REST)
   ============================================================ */
async function scrapeHola() {
  const out = [];
  for (const type of ["hackathon", "contest"]) {
    for (let page = 1; page <= 15; page++) {
      const list = await fetchJSON(`https://api.holaworld.io/api/events?page=${page}&eventType=${type}`);
      if (!Array.isArray(list) || list.length === 0) break;
      for (const e of list) {
        if (e.isDeleted || e.status !== "approved") continue;
        const text = `${e.title} ${type === "hackathon" ? "해커톤" : ""}`;
        const tags = classify(text, type === "hackathon" ? ["dev"] : []);
        if (!tags.length) continue;
        if (reject(e.title)) continue;
        out.push({
          id: `hola:${e._id}`,
          source: "hola",
          title: e.title.trim(),
          host: e.organization || null,
          url: `https://holaworld.io/hola-it/${e._id}`,
          officialUrl: e.link && /^https?:\/\//.test(e.link) ? e.link : null,
          applyStart: kstDate(e.applicationStartDate),
          applyEnd: kstDate(e.applicationEndDate) || kstDate(e.startDate), // 접수 마감이 없으면 행사일 — 지난 행사가 '마감일 미상'으로 남지 않게
          eventStart: kstDate(e.startDate),
          eventEnd: kstDate(e.endDate),
          postedAt: kstDate(e.createdAt),
          prize: null,
          place: e.onlineOrOffline === "on" ? "온라인" : e.place && !/장소 ?미상/.test(e.place) ? `오프라인 · ${e.place.replace(/^오프라인\s*[·(]?\s*/, "").replace(/\)$/, "")}` : "오프라인",
          target: null,
          sourceCategory: type === "hackathon" ? "해커톤" : "공모전",
          tags,
        });
      }
      if (list.length < 20) break;
      await sleep(250);
    }
  }
  return out;
}

/* ============================================================
   SOURCE 3 — wevity (HTML 목록 + 상세)
   ============================================================ */
const WEVITY_CATS = { 21: "게임/소프트웨어", 20: "웹/모바일/IT", 22: "과학/공학", 1: "기획/아이디어", 10: "영상/UCC/사진", 2: "광고/마케팅", 26: "예체능/미술/음악", 88: "취업/창업", 29: "기타" };
const WEVITY_MAX_PAGES = 8; // 위쪽 고정(SPECIAL) 공고가 매 쪽 반복되므로, 새로 나온 접수중 공고가 없을 때 멈춘다
async function scrapeWevity(cache) {
  const seen = new Map(); // ix → list item
  for (const [cidx, catName] of Object.entries(WEVITY_CATS)) {
    const inCat = new Set();
    for (let gp = 1; gp <= WEVITY_MAX_PAGES; gp++) {
      const html = await fetchText(`https://www.wevity.com/?c=find&s=1&gub=1&cidx=${cidx}&gp=${gp}`);
      const lis = html.split(/<li\b/).slice(1);
      let fresh = 0;
      for (const li of lis) {
        const m = li.match(/href="([^"]*gbn=view[^"]*ix=(\d+))">([\s\S]*?)<\/a>/);
        if (!m) continue;
        const ix = m[2];
        if (!inCat.has(ix)) { inCat.add(ix); if (!/class="dday end"/.test(li)) fresh++; }
        if (seen.has(ix)) continue;
        const title = strip(m[3].replace(/<span[^>]*class=['"]stat[^>]*>[^<]*<\/span>/g, ""));
        if (!title) continue; // 배너 — 제목 있는 진짜 목록 칸이 뒤에 나온다
        const sub = strip((li.match(/<div class="sub-tit">([\s\S]*?)<\/div>/) || [])[1]).replace(/^분야\s*:\s*/, "");
        const organ = strip((li.match(/<div class="organ">([\s\S]*?)<\/div>/) || [])[1]);
        const stat = (li.match(/class="dday (\w+)"/) || [])[1] || "";
        const dtxt = strip((li.match(/<div class="day">([\s\S]*?)<\/div>/) || [])[1]);
        seen.set(ix, { ix, title, sub, organ, stat, dtxt, catName });
      }
      if (!fresh) break; // 접수중 공고가 더 없음
      await sleep(400);
    }
  }
  const candidates = [...seen.values()].filter((it) => {
    if (it.stat === "end") return false; // 마감된 건 안 가져옴
    const tags = classify(`${it.title} ${it.sub}`);
    if (!tags.length) return false;
    if (reject(it.title)) return false;
    it.tags = tags;
    return true;
  });
  // 상세: 캐시에 있으면 재사용, 없으면 fetch
  const out = [];
  await pmap(candidates, 3, async (it) => {
    const id = `wevity:${it.ix}`;
    const url = `https://www.wevity.com/?c=find&s=1&gub=1&gbn=view&ix=${it.ix}`;
    let detail = cache.get(id)?._detail;
    if (detail?.v !== 2) { // v: 상세에서 뽑는 내용이 바뀌면 올린다 — 예전 캐시를 한 번 다시 읽는다
      try {
        const html = await fetchText(url);
        const hidden = (name) => decode((html.match(new RegExp(`name="${name}" value="([^"]*)"`)) || [])[1] || "");
        const during = hidden("during");
        const dm = during.match(/(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/);
        const home = hidden("homepage");
        const target = strip((html.match(/<span class="tit">응모대상<\/span>([\s\S]*?)<\/li>/) || [])[1]);
        detail = {
          v: 2,
          applyStart: dm ? dm[1] : null,
          applyEnd: dm ? dm[2] : null,
          prize: [hidden("money1"), hidden("money2") && `1등 ${hidden("money2")}`].filter(Boolean).join(" · ") || null,
          officialUrl: /^https?:\/\//.test(home) ? home : null,
          target: target || null,
          notice: readNotice(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ").split(/응모대상/).slice(1).join(" ")),
        };
        await sleep(300);
      } catch (e) {
        detail = { applyStart: null, applyEnd: null, prize: null, officialUrl: null, target: null, _err: String(e.message) };
      }
    }
    out.push({
      id,
      source: "wevity",
      title: it.title,
      host: it.organ || null,
      url,
      officialUrl: detail.officialUrl,
      applyStart: detail.applyStart,
      applyEnd: detail.applyEnd,
      postedAt: null,
      prize: detail.prize,
      place: null,
      target: detail.target,
      sourceCategory: it.sub || it.catName,
      tags: it.tags,
      ...(detail.notice ? { notice: detail.notice } : {}),
      _detail: detail,
    });
  });
  return out;
}

/* ============================================================
   SOURCE 4 — Dev-Event (GitHub README)
   ============================================================ */
async function scrapeDevEvent() {
  const md = await fetchText("https://raw.githubusercontent.com/brave-people/Dev-Event/master/README.md");
  const out = [];
  // "## `26년 09월`" 섹션별로 자른다. "지난 행사 기록" 이후는 무시
  const sections = md.split(/^## /m).slice(1);
  for (const sec of sections) {
    const head = sec.split("\n")[0].replace(/`/g, "").trim();
    const ym = head.match(/(\d{2})년\s*(\d{2})월/);
    if (!ym) continue;
    const year = 2000 + +ym[1];
    const month = +ym[2];
    const re = /^- __\[(.+?)\]\((.+?)\)__\n((?:[ \t]+- .+\n?)+)/gm;
    let m;
    while ((m = re.exec(sec))) {
      const [, title, link, body] = m;
      const tagsLine = (body.match(/분류:\s*(.+)/) || [])[1] || "";
      const cats = tagsLine.split(",").map((s) => s.replace(/`/g, "").trim()).filter(Boolean);
      const host = (body.match(/주최:\s*(.+)/) || [])[1]?.trim() || null;
      const isContest = cats.includes("대회") || /해커톤|hackathon|공모전|경진대회/i.test(title);
      if (!isContest || reject(title)) continue;
      const tags = classify(`${title} ${cats.join(" ")}`, ["dev"]);
      // 접수: "09. 14(월) ~ 09. 23(수)" / 일시: "09. 23(수) 08:00 ~ 09. 25(금) 11:30"
      const parseRange = (line) => {
        if (!line) return [null, null];
        const ds = [...line.matchAll(/(\d{1,2})\.\s*(\d{1,2})/g)].map((x) => [+x[1], +x[2]]);
        if (!ds.length) return [null, null];
        const mk = (mm, dd, yy) => `${yy}-${pad2(mm)}-${pad2(dd)}`;
        const s = ds[0];
        const e = ds[1] || ds[0];
        // 끝 날짜를 섹션 달에서 가장 가까운 해로 정하고, 시작은 그보다 앞선 해로 맞춘다.
        // (1월 섹션의 "12. 28 ~ 01. 08"은 지난해 12월 ~ 올해 1월이다)
        const ey = e[0] - month > 6 ? year - 1 : month - e[0] > 6 ? year + 1 : year;
        const sy = s[0] < e[0] || (s[0] === e[0] && s[1] <= e[1]) ? ey : ey - 1;
        return [mk(s[0], s[1], sy), mk(e[0], e[1], ey)];
      };
      const [as, ae] = parseRange((body.match(/접수:\s*(.+)/) || [])[1]);
      const [es, ee] = parseRange((body.match(/일시:\s*(.+)/) || [])[1]);
      const place = cats.find((c) => /^오프라인|^온라인/.test(c)) || null;
      out.push({
        id: `devevent:${link}`,
        source: "devevent",
        title: title.trim(),
        host,
        url: link,
        officialUrl: link,
        applyStart: as,
        applyEnd: ae || es, // 접수 정보 없으면 행사 시작일을 데드라인으로
        eventStart: es,
        eventEnd: ee,
        postedAt: null,
        prize: null,
        place,
        target: null,
        sourceCategory: cats.filter((c) => !/^오프라인|^온라인|^무료|^유료/.test(c)).join(", ") || null,
        tags,
      });
    }
  }
  return out;
}

/* ============================================================
   SOURCE 5 — K-Startup 사업공고(모집중)
   ============================================================ */
async function scrapeKStartup() {
  const out = [];
  const seen = new Set();
  for (let page = 1; page <= 25; page++) {
    const html = await fetchText(`https://www.k-startup.go.kr/web/contents/bizpbanc-ongoing.do?page=${page}&pbancEndYn=N`);
    if (page === 1 && !/go_view\(\d+\)/.test(html)) {
      throw new Error(/중단|점검/.test(html) ? "K-Startup 시스템 점검 중" : "K-Startup 목록을 못 읽음 — 페이지 구조 변경 의심");
    }
    const lis = html.split(/<li\b/).slice(1).filter((s) => /go_view\(\d+\)/.test(s) && /class="tit"/.test(s));
    let n = 0;
    for (const li of lis) {
      const sn = (li.match(/go_view\((\d+)\)/) || [])[1];
      if (!sn) continue;
      n++;
      if (seen.has(sn)) continue;
      seen.add(sn);
      const title = strip((li.match(/<p class="tit">([\s\S]*?)<\/p>/) || [])[1]);
      const flags = [...li.matchAll(/<span class="flag (?:type\d+|agency)">([\s\S]*?)<\/span>/g)].map((x) => strip(x[1]));
      const lists = [...li.matchAll(/<span class="list">([\s\S]*?)<\/span>/g)].map((x) => strip(x[1]));
      const get = (label) => (lists.find((s) => s.startsWith(label)) || "").replace(label, "").trim() || null;
      const org = lists.find((s) => !/일자|조회/.test(s) && s !== lists[0]) || null;
      const text = `${title} ${flags.join(" ")} ${lists[0] || ""}`;
      // 창업 포털이라 전부 startup이긴 하지만, 공모전·대회·해커톤·데모데이 성격만 취한다
      if (!/공모|경진|대회|해커톤|챌린지|오디션|데모데이|Demo ?Day|피칭|경연|어워드|Award|아이디어|선발/i.test(title)) continue;
      const tags = classify(text, ["startup"]);
      if (reject(title)) continue;
      out.push({
        id: `kstartup:${sn}`,
        source: "kstartup",
        title,
        host: org,
        url: `https://www.k-startup.go.kr/web/contents/bizpbanc-ongoing.do?schM=view&pbancSn=${sn}`,
        officialUrl: null,
        applyStart: get("시작일자"),
        applyEnd: get("마감일자"),
        postedAt: get("등록일자"),
        prize: null,
        place: null,
        target: null,
        sourceCategory: flags.filter((f) => f !== "교육").join(", ") || lists[0] || null,
        tags,
      });
    }
    if (n < 20) break;
    await sleep(350);
  }
  return out;
}

/* ============================================================
   병합 · 출력
   ============================================================ */
const SOURCE_PRIORITY = ["wevity", "linkareer", "kstartup", "contestkorea", "allcon", "hola", "devevent", "aicontest", "devpost", "aifilm", "hack123"];
const GLOBAL_SOURCES = new Set(["aicontest", "devpost", "aifilm", "hack123"]);
const HANGUL = /[가-힣]/;
/* 사이트마다 제목을 조금씩 다르게 쓴다("참가자 모집", 「부제」, 띄어쓰기). 마감일이 같고
   긴 공통 부분이 있거나 글자 쌍이 많이 겹치면 같은 대회로 본다 */
function looseKey(t) {
  // 「부제」·‘따옴표’ 안이 대회 이름인 경우가 많아서 괄호만 지우고 글자는 남긴다
  return titleKey(String(t).replace(/[「」『』‘’'"<>]/g, " "))
    .replace(/참가자|참여자|참가팀|모집|공모전|공모|경진대회|대회|챌린지|콘테스트|이벤트|안내|해커톤|challenge|contest|hackathon|competition/g, "");
}
function bigrams(s) { const g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; }
function longestCommon(a, b) {
  let best = 0; const prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let diag = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = a[i - 1] === b[j - 1] ? diag + 1 : 0;
      if (prev[j] > best) best = prev[j];
      diag = tmp;
    }
  }
  return best;
}
function diceOf(a, b) {
  const ga = bigrams(a), gb = bigrams(b);
  let hit = 0; for (const g of ga) if (gb.has(g)) hit++;
  return (2 * hit) / (ga.size + gb.size || 1);
}
/* [주최]까지 남긴 키 — "[왕건카레] 전국 AI 숏폼"과 "왕건카레 AI 숏폼"처럼 이름이 괄호 안팎을 오갈 때 쓴다 */
function fullKey(t) {
  return String(t).toLowerCase()
    .replace(/제\s*\d+\s*회|20\d\d\s*년?/g, " ")
    .replace(/참가자|참여자|참가팀|모집|공모전|공모|경진대회|대회|챌린지|콘테스트|이벤트|안내|총상금[^\]\)]*/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}
/* 영문 제목끼리는 공통 글자 수로 보면 "innovation"만 같아도 걸린다 → 흔한 말을 뺀 단어 집합으로 비교 */
const EN_STOP = new Set("the a an of for and in on to by with at from your hackathon hackathons hack challenge contest competition festival award awards prize global international online virtual annual edition first second season open ai film films video creation creative generative 1st 2nd 3rd 2026 2027".split(" "));
function enTokens(t) {
  return new Set(String(t).toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length > 1 && !EN_STOP.has(w)));
}
function sameEnglishTitle(ta, tb) {
  const a = enTokens(ta), b = enTokens(tb);
  if (!a.size || !b.size) return false;
  let hit = 0; for (const w of a) if (b.has(w)) hit++;
  const small = Math.min(a.size, b.size);
  return hit / (a.size + b.size - hit) >= 0.6 || (small >= 2 && hit === small);
}
/* 한글 제목과 영문 제목: 글자가 우연히 겹치는 일이 많아(“Solution”↔“Solutions”) 단어 단위로만 본다 */
function sameAcrossLanguage(ta, tb) {
  const a = enTokens(ta), b = enTokens(tb);
  let hit = 0, longest = 0;
  for (const w of a) if (b.has(w)) { hit++; longest = Math.max(longest, w.length); }
  const small = Math.min(a.size, b.size);
  return (hit >= 2 && hit / small >= 0.6) || (small === 1 && hit === 1 && longest >= 4);
}
/* 상금 1등(없으면 총액)을 통화+숫자로. "1천만원이하" 같은 구간 표기는 비교에 쓰지 않는다 */
function prizeKey(p, top = true) {
  const src = String(p || "");
  const part = top ? (src.match(/1등\s*([^·]+)/) || [])[1] : src.split("·")[0];
  if (!part || /이하|이상|~/.test(part)) return null;
  const cur = /₩|원|KRW/i.test(part) ? "KRW" : /NT\$/.test(part) ? "TWD" : /\$|USD/i.test(part) ? "USD" : /€|EUR/i.test(part) ? "EUR" : /¥|JPY|CNY|RMB/i.test(part) ? "YEN" : null;
  const m = part.replace(/,/g, "").match(/([\d.]+)\s*(억|천만|백만|만|k|m)?/i);
  if (!cur || !m || !+m[1]) return null;
  const mul = { 억: 1e8, 천만: 1e7, 백만: 1e6, 만: 1e4, k: 1e3, m: 1e6 }[(m[2] || "").toLowerCase()] || 1;
  return cur + Math.round(+m[1] * mul);
}
/* 공식 접수 주소가 같으면 제목 언어가 달라도 같은 대회. 도메인만 있는 주소는 여러 대회가 같이 쓰므로 뺀다 */
function urlKey(u) {
  try {
    const x = new URL(u);
    const host = x.hostname.replace(/^www\./, "").toLowerCase();
    const path = decodeURIComponent(x.pathname).replace(/\/+$/, "").toLowerCase();
    if (/(^|\.)devpost\.com$/.test(host) && host !== "devpost.com") return host;
    return path.length > 1 ? host + path : null;
  } catch { return null; }
}
const dayGap = (a, b) => (a && b ? Math.abs(Date.parse(a) - Date.parse(b)) / 86400000 : null);

/* 마감일이 같고 제목이 닮았으면 같은 대회: 긴 공통 부분(8자), 또는 6자 공통 + 글자 쌍이 꽤 겹침 */
function sameTitle(ta, tb) {
  if (diceOf(fullKey(ta), fullKey(tb)) >= 0.7) return true;
  const a = looseKey(ta), b = looseKey(tb);
  if (!a || !b) return false;
  if (a === b) return true;
  const lc = longestCommon(a, b);
  if (lc >= Math.max(6, Math.min(8, a.length, b.length))) return true;
  const dice = diceOf(a, b);
  return dice >= 0.6 || (lc >= 6 && dice >= 0.4);
}
/* "프뢰벨 가족사랑 공모전" ⊂ "프뢰벨 창립 50주년 기념 가족사랑 공모전", "ContextCon" ⊂ "YugabyteDB ContextCon: …"
   짧은 쪽의 고유 단어가 긴 쪽에 모두 있으면 같은 대회. 서로 다른 출처끼리만 본다 */
const KO_STOP = /^(공모전?|모집|대회|경진대회|콘테스트|챌린지|해커톤|안내|참가자?|대학생|대학원생|일반인|아이디어|영상|콘텐츠|디자인|국제|전국|제?\d+회?|20\d\d년?)$/;
function nameTokens(t) {
  const words = String(t).replace(/\[[^\]]*\]|\([^)]*\)/g, " ").toLowerCase().split(/[^0-9a-z가-힣]+/);
  return new Set(words.filter((w) => w.length > 1 && !KO_STOP.test(w) && !EN_STOP.has(w)));
}
function containedTitle(ta, tb) {
  let a = nameTokens(ta), b = nameTokens(tb);
  if (!a.size || !b.size) return false;
  if (a.size > b.size) [a, b] = [b, a];
  for (const w of a) if (!b.has(w)) return false;
  return a.size >= 2 || /^[a-z]{5,}$/.test([...a][0]);
}
function sameContest(x, y) {
  const gap = dayGap(x.applyEnd, y.applyEnd);
  if (gap == null) return false;
  const apart = !x.sources.some((a) => y.sources.some((b) => b.source === a.source));
  if (gap <= 1 && apart && x._titles.some((t) => y._titles.some((u) => HANGUL.test(t) === HANGUL.test(u) && (gap === 0 || !HANGUL.test(t)) && containedTitle(t, u)))) return true;
  if (gap <= 4 && x._urls.some((u) => y._urls.includes(u))) return true;
  // 해외 목록은 목록 쪽에서 이미 중복을 정리했다 — 같은 목록의 두 항목(트랙별 공고 등)은 합치지 않는다
  if (x.sources.some((a) => GLOBAL_SOURCES.has(a.source) && y.sources.some((b) => b.source === a.source))) return false;
  return x._titles.some((t) => y._titles.some((u) => {
    const ht = HANGUL.test(t), hu = HANGUL.test(u);
    if (!ht && !hu) { // 현지 날짜와 KST가 하루 어긋날 수 있다
      if (gap > 1) return false;
      if (sameEnglishTitle(t, u)) return true;
      const total = prizeKey(x.prize, false); // 같은 총상금 + 겹치는 고유 단어 두 개면 이름만 다른 같은 행사
      const a = enTokens(t); let hit = 0; for (const w of enTokens(u)) if (a.has(w)) hit++;
      return hit >= 2 && !!total && total === prizeKey(y.prize, false);
    }
    if (ht !== hu) {
      if (gap > 1) return false;
      if (sameAcrossLanguage(t, u)) return true;
      const top = prizeKey(x.prize); // 한글 공고와 영문 소개: 마감·1등 상금·분야가 모두 같으면 같은 대회
      return !!top && top.startsWith("KRW") && top === prizeKey(y.prize) && x.tags.some((g) => (g === "video" || g === "music" || g === "dev") && y.tags.includes(g));
    }
    return gap === 0 && sameTitle(t, u);
  }));
}
// 우선순위 높은 소스를 대표로, 빈 필드는 서로 채운다
function mergeInto(prev, it) {
  const a = SOURCE_PRIORITY.indexOf(prev.source);
  const b = SOURCE_PRIORITY.indexOf(it.source);
  const main = b < a ? { ...it } : { ...prev };
  const other = b < a ? prev : it;
  for (const f of ["host", "officialUrl", "applyStart", "applyEnd", "eventStart", "eventEnd", "postedAt", "prize", "place", "target", "sourceCategory", "summary", "submitEnd", "fee", "format", "platformNote", "eligibility", "notice", "_detail"]) {
    if (main[f] == null && other[f] != null) main[f] = other[f];
  }
  // 마감 시각은 대표 항목의 마감일과 같은 날일 때만 빌려온다
  if (!main.applyEndAt && other.applyEndAt && kstDate(other.applyEndAt) === main.applyEnd) main.applyEndAt = other.applyEndAt;
  main.tags = [...new Set([...(prev.tags || []), ...(it.tags || [])])];
  main.sources = [...prev.sources, ...it.sources];
  main._titles = [...prev._titles, ...it._titles];
  main._urls = [...new Set([...prev._urls, ...it._urls])];
  main.ids = [...new Set([...prev.ids, ...it.ids])]; // 대표가 바뀌어도 화면의 관심·지원함 표시가 이어지도록 모든 id를 남긴다
  return main;
}
function mergeDuplicates(items) {
  let groups = [];
  for (const raw of items) {
    if (!titleKey(raw.title)) continue;
    const it = { ...raw, sources: [{ source: raw.source, url: raw.url }], ids: [raw.id], _titles: [raw.title], _urls: [urlKey(raw.officialUrl)].filter(Boolean) };
    const hits = groups.filter((g) => g._keys.has(titleKey(raw.title)) || sameContest(g, it));
    let merged = it;
    merged._keys = new Set([titleKey(raw.title)]);
    for (const g of hits) {
      const keys = new Set([...g._keys, ...merged._keys]);
      merged = mergeInto(g, merged);
      merged._keys = keys;
    }
    groups = groups.filter((g) => !hits.includes(g));
    groups.push(merged);
  }
  return groups.map(({ _titles, _keys, _urls, ids, ...g }) => (ids.length > 1 ? { ...g, ids } : g));
}

/* ---------- 국내/해외 · 결과물(무엇을 만들어 내는 대회인가) ---------- */
function scopeOf(it) {
  const host = (() => { try { return new URL(it.officialUrl).hostname; } catch { return ""; } })();
  if (HANGUL.test(`${it.title} ${it.host || ""}`) || /₩|KRW|\bwon\b/i.test(it.prize || "") || /\.kr$/.test(host) || /South Korea|Korean? (citizen|national|universit)|in Korea only/i.test(it.target || "")) return "domestic";
  return "global";
}
const KIND_RULES = {
  video: /영상|숏폼|쇼츠|필름|영화|드라마|애니메이션|뮤직 ?비디오|\bMV\b|video|film|drama|animation|cinema|movie|trailer/i,
  music: /음악|작곡|작사|노래|CM ?송|BGM|뮤직|music|song|audio/i,
  image: /이미지|디자인|일러스트|웹툰|캐릭터|로고|그림|사진|포스터|아트|design|illustration|\bimage|poster|character/i,
  app: /해커톤|에이전트|바이브|앱 |앱개발|웹|서비스|소프트웨어|개발|hackathon|agent|\bapps?\b|coding|developer|builder|\bAPI\b/i,
  game: /게임|\bgam(e|es|ing)\b/i,
  data: /모델|탐지|예측|데이터|알고리즘|컴퓨터 ?비전|leaderboard|kaggle|\bdata|machine learning|forecast|predict|optimi|segmentation|detection|algorithm|inference/i,
  text: /아이디어|기획|논문|에세이|수기|스토리|소설|리서치|문안|이름 공모|네이밍|write-up|essay|writing|research|report/i,
  hardware: /하드웨어|로봇|피지컬|NPU|IoT|임베디드|드론|hardware|robot|physical ai|edge ai|embedded|tinyml/i,
};
function kindsOf(it) {
  const pick = (text) => Object.entries(KIND_RULES).filter(([, re]) => re.test(text)).map(([k]) => k);
  const byTitle = pick(`${it.title} ${it.format || ""}`);
  // 위비티 분야는 한 공고에 대여섯 개씩 붙어 있어 제목에서 못 정했을 때만 참고한다
  const noisy = it.source === "wevity" || it.source === "linkareer";
  const byCat = noisy && byTitle.length ? [] : pick(it.sourceCategory || "");
  const k = [...new Set([...byTitle, ...byCat])];
  return k.length ? k : it.tags.includes("startup") ? ["text"] : [];
}

async function main() {
  let prev = { items: [], sources: {} };
  try {
    prev = JSON.parse(await readFile(OUT, "utf8"));
  } catch { /* 첫 실행 */ }
  const prevById = new Map();
  for (const it of prev.items || []) {
    prevById.set(it.id, it);
    for (const id of it.ids || []) if (!prevById.has(id)) prevById.set(id, it);
    for (const s of it.sources || []) prevById.set(`${s.source}:${s.url}`, it);
  }
  const prevFirstSeen = new Map((prev.items || []).map((it) => [it.id, it.firstSeen]));
  // wevity 상세 캐시: 직전 항목의 _detail 을 id로 찾는다 (병합돼 대표가 바뀐 경우도 포함)
  const wevCache = new Map();
  for (const it of prev.items || []) {
    if (it._detail && it.source === "wevity") wevCache.set(it.id, it);
    for (const s of it.sources || []) if (s.source === "wevity" && s._detail) wevCache.set(`wevity:${s.url.match(/ix=(\d+)/)?.[1]}`, { _detail: s._detail });
  }

  const sources = {
    linkareer: () => scrapeLinkareer(),
    hola: () => scrapeHola(),
    wevity: () => scrapeWevity(wevCache),
    devevent: () => scrapeDevEvent(),
    kstartup: () => scrapeKStartup(),
    contestkorea: () => scrapeContestKorea({ fetchText, strip, sleep, today: todayKST(), classify, reject }),
    allcon: () => scrapeAllcon({ fetchJSON, strip, sleep, classify, reject }),
    aicontest: () => scrapeAicontest({ fetchJSON, kstDate }),
    devpost: () => scrapeDevpost({ fetchJSON, strip, sleep }),
    aifilm: () => scrapeAifilm({ fetchText, strip, sleep, pmap, prevById }),
    hack123: () => scrapeHack123({ fetchText }),
  };
  const meta = {};
  const collected = [];
  const results = await Promise.allSettled(Object.entries(sources).map(async ([name, fn]) => [name, await fn()]));
  for (const [i, r] of results.entries()) {
    const name = Object.keys(sources)[i];
    // 요청은 성공했는데 0건 — 지난번엔 있었다면 점검·구조 변경으로 보고 직전 결과를 지킨다
    if (r.status === "fulfilled" && !r.value[1].length && (prev.sources?.[name]?.count || 0) > 0) {
      results[i] = { status: "rejected", reason: new Error("0건 — 사이트 점검 또는 구조 변경 의심") };
    }
  }
  for (const [i, r] of results.entries()) {
    const name = Object.keys(sources)[i];
    if (r.status === "fulfilled") {
      const [, items] = r.value;
      meta[name] = { ok: true, count: items.length, fetchedAt: new Date().toISOString() };
      collected.push(...items);
      console.error(`[${name}] ${items.length} items`);
    } else {
      // 실패 → 직전 결과 유지
      const kept = (prev.items || []).filter((it) => it.source === name || (it.sources || []).some((s) => s.source === name));
      const keptOwn = kept.filter((it) => it.source === name);
      meta[name] = { ok: false, count: keptOwn.length, error: String(r.reason?.message || r.reason).slice(0, 300), fetchedAt: prev.sources?.[name]?.fetchedAt || null, stale: true };
      collected.push(...keptOwn.map((it) => ({ ...it, sources: undefined })));
      console.error(`[${name}] FAILED: ${r.reason?.message || r.reason} — keeping ${keptOwn.length} stale items`);
    }
  }

  const today = todayKST();
  let items = mergeDuplicates(collected);
  // 마감이 2일 넘게 지난 건 버린다 (마감일 미상은 유지)
  const cutoff = kstDate(Date.now() - 2 * 86400000);
  items = items.filter((it) => !it.applyEnd || it.applyEnd >= cutoff);
  for (const it of items) {
    // 병합으로 대표 id가 바뀌어도 처음 본 날짜를 잇는다
    it.firstSeen = [it.id, ...(it.ids || [])].map((id) => prevFirstSeen.get(id) || prevById.get(id)?.firstSeen).filter(Boolean).sort()[0] || today;
    it.scope = scopeOf(it);
    it.kinds = kindsOf(it);
    // wevity 상세 캐시는 대표 항목에만 보존 (sources 쪽에도 남겨 병합 후에도 찾을 수 있게)
    if (it._detail) {
      const s = it.sources.find((x) => x.source === "wevity");
      if (s) s._detail = it._detail;
      delete it._detail;
    }
  }
  items.sort((a, b) => (a.applyEnd || "9999").localeCompare(b.applyEnd || "9999") || a.title.localeCompare(b.title));
  // 소스별 건수는 최종 목록 기준(병합·마감 컷 이후)으로 다시 센다
  for (const name of Object.keys(meta)) {
    meta[name].count = items.filter((it) => it.sources.some((s) => s.source === name)).length;
  }

  // 맞춤 판정 (docs/notice-relevance.md) — CONTEST_PROFILE이 없으면(로컬 실행,
  // 시크릿 미설정 CI 등) 건너뛴다. 기존 data.json에 grade류 필드가 없던
  // 항목과도 호환 — 값을 아예 안 붙인다.
  // CONTEST_PROFILE: CI는 시크릿(env), 로컬은 gitignore된 contests/.profile.json 둘 다 지원.
  let profileEnv = process.env.CONTEST_PROFILE;
  if (!profileEnv) {
    try {
      profileEnv = await readFile(resolve(ROOT, "contests/.profile.json"), "utf8");
    } catch { /* 로컬 프로필 파일 없음 — 판정 건너뜀 */ }
  }
  const profile = loadProfile({ CONTEST_PROFILE: profileEnv });
  if (profile) {
    let rules = null;
    try {
      rules = JSON.parse(await readFile(RULES_PATH, "utf8"));
    } catch (e) {
      console.error(`relevance-rules.json을 못 읽어서 판정을 건너뜀: ${e.message}`);
    }
    if (rules) {
      for (const it of items) {
        Object.assign(it, gradeItem(it, profile, rules));
        it.score = it.grade === "비추천" ? 0 : scoreItem({ ...it, _grade: it.grade }, { today, interestKeywords: rules.interestKeywords });
      }
      const counts = items.reduce((m, it) => ((m[it.grade] = (m[it.grade] || 0) + 1), m), {});
      console.error(`[relevance] ${JSON.stringify(counts)}`);

      // "오늘의 추천" — 같은 날 재실행(6시간마다 도는 크론 중 하루 중 두 번째 이후
      // 실행분, workflow_dispatch 재시도 등)이면 그대로 두고, 날짜가 바뀌었을 때만
      // 새로 계산한다. history는 최근 3일치만 보존.
      let recState = { date: null, items: [], history: {} };
      try {
        recState = JSON.parse(await readFile(RECOMMEND_OUT, "utf8"));
      } catch { /* 첫 실행 */ }
      if (recState.date !== today) {
        const recs = buildRecommendation(items, {
          today,
          recommendHistory: recState.history,
          interestKeywords: rules.interestKeywords,
        });
        const history = { ...recState.history, [today]: recs.map((r) => r.id) };
        for (const d of Object.keys(history)) {
          if (Math.abs((Date.parse(today) - Date.parse(d)) / 86400000) > 3) delete history[d];
        }
        recState = { date: today, items: recs, history };
        console.error(`[recommend] ${recs.length}건 새로 계산`);
      } else {
        console.error(`[recommend] 오늘(${today}) 이미 계산됨 — 유지`);
      }
      await writeFile(RECOMMEND_OUT, JSON.stringify(recState, null, 1) + "\n");
    }
  } else {
    console.error("[relevance] CONTEST_PROFILE 미설정 — 판정 건너뜀");
  }

  const data = {
    generatedAt: new Date().toISOString(),
    today,
    sources: meta,
    count: items.length,
    items,
  };
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(data, null, 1) + "\n");
  console.error(`wrote ${OUT}: ${items.length} items`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
