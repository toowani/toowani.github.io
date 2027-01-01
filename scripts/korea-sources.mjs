/* ============================================================
   WANI.SYS — CONTEST RADAR 국내 추가 소스 · 공고 본문 읽기

     contestkorea  https://www.contestkorea.com   공모전 목록(HTML). 주최·대상·접수기간·유료 표시가 목록에 다 있다
     allcon        https://www.all-con.co.kr      대학생·일반인 공모전 목록(JSON)

   readNotice() 는 공고 본문에서 자격을 좁히는 문장과 AI 사용 규정만 짧게 뽑는다.
   본문 전체는 저장하지 않는다.
   ============================================================ */

const pad2 = (n) => String(n).padStart(2, "0");

/* "12.22~02.24" 처럼 해가 없는 날짜 → 오늘과 가장 가까운 해로 */
function nearYear(mm, dd, today) {
  const t = Date.parse(today);
  const y = +today.slice(0, 4);
  return [y - 1, y, y + 1]
    .map((yy) => `${yy}-${pad2(mm)}-${pad2(dd)}`)
    .sort((a, b) => Math.abs(Date.parse(a) - t) - Math.abs(Date.parse(b) - t))[0];
}

export async function scrapeContestKorea({ fetchText, strip, sleep, today, classify, reject }) {
  const out = [];
  const seen = new Set();
  for (let page = 1; page <= 15; page++) {
    const html = await fetchText(`https://www.contestkorea.com/sub/list.php?displayrow=36&int_gbn=1&Txt_sGn=1&Txt_key=all&Txt_sortkey=a.int_sort&Txt_sortword=desc&page=${page}`);
    const chunks = html.split(/<div class="title">\s*(?=<a href="view\.php)/).slice(1);
    if (page === 1 && !chunks.length) throw new Error("콘테스트코리아: 목록을 못 읽음 — 페이지 구조 변경 의심");
    let open = 0;
    for (const c of chunks) {
      const sn = (c.match(/str_no=(\d+)/) || [])[1];
      const bcode = (c.match(/Txt_bcode=(\d+)/) || [])[1] || "";
      const cond = strip((c.match(/<span class="condition">([\s\S]*?)<\/span>/) || [])[1]);
      if (!sn || /마감|종료|발표/.test(cond)) continue;
      open++;
      if (seen.has(sn)) continue;
      seen.add(sn);
      const title = strip((c.match(/<span class="txt">([\s\S]*?)<\/span>/) || [])[1]);
      const cats = [...c.matchAll(/<span class="category">([\s\S]*?)<\/span>/g)].map((m) => strip(m[1])).filter(Boolean);
      const host = strip((c.match(/<li class="icon_1">([\s\S]*?)<\/li>/) || [])[1]).replace(/^주최\s*\.\s*/, "");
      const target = strip((c.match(/<li class="icon_2">([\s\S]*?)<\/li>/) || [])[1]).replace(/^대상\s*\.\s*/, "").replace(/\s*,\s*/g, ", ");
      if (!title) continue;
      const tags = classify(`${title} ${cats.join(" ")}`);
      if (!tags.length || reject(title, target)) continue;
      const d = strip((c.match(/<span class="step-1">([\s\S]*?)<\/span>/) || [])[1]).match(/(\d{1,2})\.(\d{1,2})\s*~\s*(\d{1,2})\.(\d{1,2})/);
      const end = d ? nearYear(+d[3], +d[4], today) : null;
      let start = d ? nearYear(+d[1], +d[2], today) : null;
      if (start && end && start > end) start = `${+start.slice(0, 4) - 1}${start.slice(4)}`;
      out.push({
        id: `contestkorea:${sn}`,
        source: "contestkorea",
        title,
        host: host || null,
        url: `https://www.contestkorea.com/sub/view.php?int_gbn=1&Txt_bcode=${bcode}&str_no=${sn}`,
        officialUrl: null,
        applyStart: start,
        applyEnd: end,
        postedAt: /^20\d{6}/.test(sn) ? `${sn.slice(0, 4)}-${sn.slice(4, 6)}-${sn.slice(6, 8)}` : null,
        prize: null,
        place: null,
        target: target || null,
        sourceCategory: cats.join(", ").replace(/•/g, "·") || null,
        fee: /유료/.test(c) ? "유료" : null,
        tags,
      });
    }
    if (!open || chunks.length < 36) break; // 접수중 공고가 위에 모여 있다
    await sleep(350);
  }
  return out;
}

const ALLCON_TARGET = /초등학생|중학생|고등학생|대학생|대학원생|일반인|제한없음|외국인|주부|영유아|직장인/;
export async function scrapeAllcon({ fetchJSON, strip, sleep, classify, reject }) {
  const out = [];
  const seen = new Set(); // 위에 고정된 공고가 쪽마다 되풀이된다
  for (let page = 1; page <= 20; page++) {
    const j = await fetchJSON("https://www.all-con.co.kr/page/ajax.contest_list.php", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded; charset=UTF-8", "x-requested-with": "XMLHttpRequest", referer: "https://www.all-con.co.kr/list/contest/1" },
      body: new URLSearchParams({ page: String(page), sortname: "cl_order", sortorder: "asc", stx: "", sfl: "", t: "1", ct: "", sc: "", tg: "" }).toString(),
    });
    const rows = j.rows || [];
    for (const r of rows) {
      if (/마감/.test(strip(r.cl_status)) || seen.has(r.cl_srl)) continue;
      seen.add(r.cl_srl);
      const title = strip(r.cl_title);
      const badges = [...String(r.cl_cate || "").matchAll(/<span[^>]*>([\s\S]*?)<\/span>/g)].map((m) => strip(m[1]));
      const target = badges.filter((b) => ALLCON_TARGET.test(b)).join(", ");
      const cats = badges.filter((b) => !ALLCON_TARGET.test(b) && b !== "기타");
      const d = String(r.cl_date || "").match(/(\d{2})\.(\d{2})\.(\d{2})\s*~\s*(\d{2})\.(\d{2})\.(\d{2})/);
      if (!title) continue;
      const tags = classify(`${title} ${cats.join(" ")}`);
      if (!tags.length || reject(title, target)) continue;
      const path = (String(r.cl_title).match(/href="(\/[a-z]+\/contest\/\d+)/) || [])[1];
      out.push({
        id: `allcon:${r.cl_srl}`,
        source: "allcon",
        title,
        host: strip(r.cl_host) || null,
        url: `https://www.all-con.co.kr${path || `/view/contest/${r.cl_srl}`}`,
        officialUrl: null,
        applyStart: d ? `20${d[1]}-${d[2]}-${d[3]}` : null,
        applyEnd: d ? `20${d[4]}-${d[5]}-${d[6]}` : null,
        postedAt: null,
        prize: null,
        place: null,
        target: target || null,
        sourceCategory: cats.join(", ") || null,
        tags,
      });
    }
    if (!rows.length || page >= +(j.totalPage || 1)) break;
    await sleep(300);
  }
  return out;
}

/* ---------- 공고 본문에서 꼭 볼 두 가지 ---------- */
const clip = (s, n = 70) => { const t = String(s).replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; };
/* 자격을 좁히는 문장. 주최·장소 설명에도 학교·지역 이름이 나오므로 '재학생·거주자' 같은 자격 말이 붙은 것만 본다 */
const LIMIT_RULES = [
  /휴학생[^.\n,]{0,14}(?:제외|불가|제한|참여할 수 없)/,
  /(?:[가-힣]{2,14}대학교|[가-힣]{1,8}대)\s*(?:\([^)]{1,12}\)\s*)?(?:학부|대학원|소속|에 재학|재학|재적|구성원|학생)[^.\n]{0,24}/,
  /(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청|전북|전남|호남|경북|경남|경상|영남|제주|수도권|비수도권)[가-힣·\s]{0,10}(?:소재|내|지역|관내|권역)\s*(?:의\s*)?(?:4년제\s*)?(?:대학|대학교|고등학교|학교|거주|주민|기업)[^.\n]{0,24}/,
  /사업자\s*등록[^.\n]{0,10}(?:필수|보유|완료)[^.\n]{0,10}/,
  /지도교수[^.\n]{0,14}(?:필수|포함|1명|1인)/,
];
// 글머리표·※ 를 넘어가면 다른 항목 이야기다 ("AI 활용 콘텐츠 … ※ 중복 제출 불가")
const AI_WORD = "(?:생성형\\s*)?(?:(?<![A-Za-z])AI(?![A-Za-z])|인공지능)";
const AI_BAN = new RegExp(AI_WORD + "[^.\\n※•■□○●▶◆*]{0,46}?(?:금지|불가|제외|탈락|취소|실격|허용하지|인정하지|사용할 수 없|받지 않|심사 대상에서)");
const AI_MARK = new RegExp(AI_WORD + "[^.\\n※•■□○●▶◆]{0,40}?(?:표기|표시|명시|기재|고지|출처|사용 내역|활용 내역)");
export function readNotice(text) {
  const t = String(text || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/[ \t\r]+/g, " ");
  if (t.trim().length < 40) return null;
  const out = {};
  // 자격을 말하는 부분(참가 자격·응모 대상 뒤 400자)부터, 없으면 본문 전체에서 휴학생·지도교수만 찾는다
  const at = t.search(/(?:참가|참여|응모|지원|신청|공모|모집)\s*(?:자격|대상)|참가\s*조건/);
  const zone = at >= 0 ? t.slice(at, at + 400) : "";
  for (const [i, re] of LIMIT_RULES.entries()) {
    const m = (i === 0 || i === 4 ? t : zone).match(re);
    if (m && !/누구나|전국|학생회관|방문/.test(m[0])) { out.limit = clip(m[0]); break; }
  }
  const ban = t.match(AI_BAN);
  // "AI로 만든 저작권 침해물은 탈락" 처럼 AI 자체를 막는 말이 아닌 것은 표기 규정으로만 본다
  if (ban && !/저작권|표절|도용|침해|허위|사실과 다|미기재|미표기|미제출|표기하지|명시하지|기재하지|밝히지|딥페이크|비방|중복/.test(ban[0])) { out.ai = "ban"; out.aiText = clip(ban[0]); }
  else {
    const mark = t.match(AI_MARK);
    if (mark) { out.ai = "mark"; out.aiText = clip(mark[0]); }
  }
  return Object.keys(out).length ? out : null;
}
