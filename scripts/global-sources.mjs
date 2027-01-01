/* ============================================================
   WANI.SYS — CONTEST RADAR 해외 소스
   공개 데이터·공개 API·AI 읽기용 목록만 쓴다(로그인 없음). 각 함수는
   scrape-contests.mjs의 국내 소스와 같은 모양의 항목 배열을 돌려준다.

     aicontest   https://aicontest.info        공개 데이터셋(JSON, CC BY 4.0)
     devpost     https://devpost.com           공개 목록 API(온라인 · 접수중/예정)
     aifilm      https://aifilmcontests.com    AI 영상제 목록(HTML 카드)
     hack123     https://hack123.henryht.sh    AI 읽기용 전체 목록(llms-full.txt)

   공통 규칙
   - 중국 거주자 전용, 이미 등록이 닫힌 대회, 초대 전용은 뺀다.
   - 마감 시각을 아는 소스는 applyEndAt(ISO)에 남긴다 → 화면에서 KST 시각까지 표시.
   ============================================================ */

const MONTH = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad2 = (n) => String(n).padStart(2, "0");
const clip = (s, n = 180) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t || null;
};

function globalTags(text, { format = "", forced = [] } = {}) {
  const t = new Set(forced);
  if (/\bAI\b|\bA\.I\.|agent|LLM|generative|machine learning|\bML\b|GPT|Gemini|Claude|vision|AIGC/i.test(text)) t.add("ai");
  if (/film|video|animation|short drama|cinema|movie|trailer|microdrama/i.test(text)) t.add("video");
  if (/startup|entrepreneur|business plan|venture/i.test(text)) t.add("startup");
  if (/hackathon|coding|agent|\bapps?\b|game|jam|robot|hardware|software|developer|\bAPI\b|open source|leaderboard|algorithm|data/i.test(`${text} ${format}`)) t.add("dev");
  return [...t];
}

/* ---------- aicontest.info ---------- */
/* chinese_platform 표시가 빠진 공고가 많아, 접수처 주소와 참가 조건 글로도 중국 플랫폼을 가려낸다 */
const CN_HOST = /weixin\.qq\.com|weibo|douyin|bilibili|xiaohongshu|kuaishou|libtv\.com|liblib|\.cn(?:[/:?]|$)/i;
const CN_WORD = /\b(?:Weibo|Douyin|Bilibili|Xiaohongshu|RedNote|Hongguo|WeChat|Kuaishou|Tmall)\b|mainland (?:phone|ID)|Chinese (?:phone|ID)|site is in Chinese/i;
export async function scrapeAicontest({ fetchJSON, kstDate }) {
  const d = await fetchJSON("https://aicontest.info/data/contests.json");
  const list = Array.isArray(d) ? d : d.contests || [];
  if (!list.length) throw new Error("aicontest: 목록이 비어 있음");
  const now = Date.now();
  const out = [];
  for (const c of list) {
    if (c.china_only) continue;
    const end = Date.parse(c.deadline_utc || "");
    const reg = Date.parse(c.registration_deadline_utc || "");
    if (Number.isFinite(end) && end < now) continue;
    if (Number.isFinite(reg) && reg < now) continue; // 등록이 먼저 닫혔으면 새로 들어갈 수 없다
    const regFirst = Number.isFinite(reg) && (!Number.isFinite(end) || reg < end);
    const cut = regFirst ? reg : end;
    const tags = (c.tags || []).join(", ");
    const who = c.restricted_to || "";
    const starts = (c.timeline_utc || []).find((x) => /^(starts?|opens?|submissions? open)/i.test(x.label || ""));
    out.push({
      id: `aicontest:${c.no}`,
      source: "aicontest",
      title: String(c.title).trim(),
      host: c.organizer || null,
      url: c.page,
      officialUrl: /^https?:\/\//.test(c.official_site || "") ? c.official_site : null,
      applyStart: starts ? kstDate(starts.at) : null,
      applyEnd: Number.isFinite(cut) ? kstDate(cut) : null,
      applyEndAt: Number.isFinite(cut) ? new Date(cut).toISOString() : null,
      submitEnd: regFirst && Number.isFinite(end) ? kstDate(end) : null, // 등록 마감이 먼저인 대회의 제출 마감
      postedAt: kstDate(c.added_utc),
      prize: c.prize ? [c.prize, c.top_prize && c.top_prize !== c.prize ? `1등 ${c.top_prize}` : ""].filter(Boolean).join(" · ") : null,
      place: /in[- ]person|on[- ]site|final in|finale in|held in/i.test(who) ? "오프라인 포함" : "온라인",
      target: who || null,
      summary: clip(c.summary),
      sourceCategory: tags || null,
      tags: globalTags(`${c.title} ${tags}`, { format: c.format, forced: ["ai"] }),
      format: c.format || null,
      eligibility: clip(c.who_can_enter, 170),
      platformNote: c.chinese_platform || CN_HOST.test(c.official_site || "") || CN_WORD.test(`${c.summary} ${c.who_can_enter}`) ? "중국 플랫폼" : null,
    });
  }
  return out;
}

/* ---------- Devpost ---------- */
/* "Dec 02, 2026 - Jan 02, 2027" · "Jan 01 - 07, 2027" · "Jan 16, 2027" → [시작, 끝] */
export function parseDevpostPeriod(s) {
  const m = String(s || "").trim().match(/^([A-Z][a-z]{2}) (\d{1,2})(?:, (\d{4}))?(?:\s*-\s*(?:([A-Z][a-z]{2}) )?(\d{1,2}))?(?:, (\d{4}))?$/);
  if (!m) return [null, null];
  const [, m1, d1, y1, m2, d2, y2] = m;
  const endY = +(y2 || y1);
  const sm = MONTH[m1.toLowerCase()], em = m2 ? MONTH[m2.toLowerCase()] : sm, ed = +(d2 || d1);
  const startY = y1 && y2 ? +y1 : sm > em ? endY - 1 : endY;
  return [`${startY}-${pad2(sm)}-${pad2(+d1)}`, `${endY}-${pad2(em)}-${pad2(ed)}`];
}
export async function scrapeDevpost({ fetchJSON, strip, sleep }) {
  const out = [];
  for (let page = 1; page <= 15; page++) {
    const j = await fetchJSON(`https://devpost.com/api/hackathons?challenge_type[]=online&status[]=open&status[]=upcoming&order_by=deadline&page=${page}`, { headers: { accept: "application/json" } });
    const hs = j.hackathons || [];
    for (const h of hs) {
      if (h.invite_only) continue;
      const themes = (h.themes || []).map((t) => t.name);
      const cash = +strip(h.prize_amount || "").replace(/[^\d.]/g, "") || 0;
      const isAI = themes.some((t) => /AI|Machine/i.test(t)) || /\bAI\b|agent/i.test(h.title);
      if (!cash && !(isAI && h.registrations_count >= 300)) continue; // 상금도 없고 규모도 작은 행사는 뺀다
      const [s, e] = parseDevpostPeriod(h.submission_period_dates);
      out.push({
        id: `devpost:${h.id}`,
        source: "devpost",
        title: String(h.title).trim(),
        host: h.organization_name || null,
        url: h.url,
        officialUrl: h.url,
        applyStart: s,
        applyEnd: e, // 주최 측 현지 날짜 — 한국 시각으로는 보통 다음 날 오전이라 이 날짜까지 내면 안전하다
        postedAt: null,
        prize: cash ? strip(h.prize_amount).replace(/\s+/g, " ") : null,
        place: "온라인",
        target: null,
        sourceCategory: themes.join(", ") || null,
        tags: globalTags(`${h.title} ${themes.join(" ")}`, { forced: isAI ? ["dev", "ai"] : ["dev"] }),
      });
    }
    if (!hs.length || page * (j.meta?.per_page || 9) >= (j.meta?.total_count || 0)) break;
    await sleep(250);
  }
  return out;
}

/* ---------- aifilmcontests.com ---------- */
const AIFILM_PAGES = ["free", "cash-prizes", "student", "closing-soon", "new"];
export function parseAifilmCards(html, strip) {
  const out = [];
  for (const chunk of html.split(/<a class="card /).slice(1)) {
    const slug = (chunk.match(/href="\/contests\/([a-z0-9-]+)"/) || [])[1];
    const title = strip((chunk.match(/<h3[^>]*>([\s\S]*?)<\/h3>/) || [])[1]);
    if (!slug || !title) continue;
    const dm = chunk.match(/>([A-Z][a-z]{2}) (\d{1,2}), (\d{4})<\/div><div[^>]*>Deadline/);
    const after = chunk.split(/<\/h3>/)[1] || "";
    const ps = [...after.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((x) => strip(x[1]));
    const cats = strip((after.match(/text-transform:lowercase">([\s\S]*?)<\/div>/) || [])[1]);
    const prize = strip((chunk.match(/Verified[\s\S]*?<\/div><p[^>]*>([\s\S]*?)<\/p>/) || [])[1]);
    out.push({
      slug, title, host: ps[0] || null, desc: ps[1] || null, cats, prize,
      free: /Free entry/i.test(chunk),
      end: dm ? `${dm[3]}-${pad2(MONTH[dm[1].toLowerCase()])}-${pad2(+dm[2])}` : null,
      closed: /card-meta-status[^>]*>(?:<[^>]*>)*\s*Closed/i.test(chunk),
    });
  }
  return out;
}
export async function scrapeAifilm({ fetchText, strip, sleep, pmap, prevById }) {
  const seen = new Map();
  for (const p of AIFILM_PAGES) {
    const html = await fetchText(`https://aifilmcontests.com/contests/${p}`);
    for (const c of parseAifilmCards(html, strip)) if (!c.closed && !seen.has(c.slug)) seen.set(c.slug, c);
    await sleep(300);
  }
  if (!seen.size) throw new Error("aifilm: 카드를 하나도 못 읽음 — 페이지 구조 변경 의심");
  const out = [...seen.values()].map((c) => ({
    id: `aifilm:${c.slug}`,
    source: "aifilm",
    title: c.title,
    host: c.host,
    url: `https://aifilmcontests.com/contests/${c.slug}`,
    officialUrl: prevById.get(`aifilm:${c.slug}`)?.officialUrl || null,
    applyStart: null,
    applyEnd: c.end,
    postedAt: null,
    prize: clip(c.prize, 90),
    place: "온라인",
    target: null,
    summary: clip(c.desc),
    sourceCategory: c.cats ? `AI 영상 · ${c.cats}` : "AI 영상",
    fee: c.free ? "무료" : "유료·확인 필요",
    tags: ["ai", "video"],
  }));
  // 공식 접수 페이지 주소는 상세 페이지의 구조화 데이터에서 한 번만 가져온다
  await pmap(out.filter((x) => !x.officialUrl), 4, async (it) => {
    try {
      const html = await fetchText(it.url);
      const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => { try { return JSON.parse(m[1]); } catch { return []; } });
      const u = ld.find((x) => x?.["@type"] === "Event")?.offers?.url;
      if (/^https?:\/\//.test(u || "")) it.officialUrl = u;
    } catch { /* 없어도 목록 링크로 들어갈 수 있다 */ }
    await sleep(150);
  });
  return out;
}

/* ---------- hack123 ---------- */
export async function scrapeHack123({ fetchText }) {
  const txt = await fetchText("https://hack123.henryht.sh/llms-full.txt");
  const sec = (txt.split("## Hackathons open for registration")[1] || "").split(/\n## /)[0];
  const out = [];
  for (const line of sec.split(/\n(?=- \[)/)) {
    const m = line.match(/^- \[([\s\S]*?)\]\((https:\/\/hack123\.henryht\.sh\/[^)]*)\): ([\s\S]*)$/m);
    if (!m) continue;
    const meta = m[3].split(/\. |\.$/)[0];
    if (!/· online\b/.test(meta) || !/· international\b/.test(meta) || /for youth/.test(meta)) continue;
    const desc = m[3].slice(meta.length + 2).replace(/中文: https\S+/g, "").trim();
    const title = m[1].split(" / ")[0].replace(/（[\s\S]*?）/g, "").trim();
    if (!title) continue;
    const slug = m[2].split("/").pop();
    const end = (meta.match(/deadline (\d{4}-\d{2}-\d{2})/) || [])[1] || null;
    const start = (meta.match(/starts (\d{4}-\d{2}-\d{2})/) || [])[1] || null;
    const topics = (meta.split("·").pop() || "").trim().replace(/[\u3400-\u9fff]+/g, " ").split("/").map((x) => x.trim()).filter(Boolean).join(", ");
    const isIndia = /印度|India\b|₹|INR/.test(line);
    out.push({
      id: `hack123:${slug}`,
      source: "hack123",
      title,
      host: null,
      url: m[2],
      officialUrl: null,
      applyStart: null,
      applyEnd: end,
      eventStart: start,
      postedAt: null,
      prize: ((meta.match(/prize ([^·]+)/) || [])[1] || "").trim() || null,
      place: "온라인",
      target: /for students/.test(meta) ? (isIndia ? "Students in India" : "Students") : /for professionals/.test(meta) ? null : null,
      summary: clip(desc.split(/(?<=\.)\s/)[0]),
      sourceCategory: topics || null,
      tags: globalTags(`${title} ${topics} ${desc.slice(0, 200)}`, { forced: ["dev"] }),
    });
  }
  if (!out.length) throw new Error("hack123: 목록 형식 변경 의심");
  return out;
}
