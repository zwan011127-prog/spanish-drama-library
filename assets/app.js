/* 剧目库 · 单表视图 —— 数据全部来自 API.library()，占位字段统一处理 */
(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const esc = t => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const PH = "<span class=\"ph\" title=\"暂无数据，待补录\">待补</span>";
  const TBD = "上线时间待定";

  const D = window.DASH, M = D.meta;
  // 基准日始终取当天本地日期，跨天自动刷新，不依赖离线数据里的固定值
  const todayStr = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  };
  M.now = todayStr();

  /* ---------- 固定选项清单：assets/options.js + 本机临时新增 ---------- */
  /* ---------- 未提交草稿：按剧目存本机，中途退出自动保留 ---------- */
  const DRAFT_KEY = "drama_lib_drafts_v1";
  const persistDrafts = () => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(DRAFTS)); } catch (e) {} };
  const draftKey = id => id != null ? "id:" + id : "new";
  const hasDraft = id => !!DRAFTS[draftKey(id)];

  const OPT_KEY = "drama_lib_options_v1";
  const BASE_OPT = window.DRAMA_OPTIONS || { team: [], vendor: [], tag1: [], tag2: [] };
  let ADDED = {};
  try { ADDED = JSON.parse(localStorage.getItem(OPT_KEY) || "{}") || {}; } catch (e) { ADDED = {}; }
  const splitTeam = s => String(s || "").split(/[.,，、]/).map(x => x.trim()).filter(Boolean);
  // 多值字段（team / vendor / tag1 / tag2）统一以英文逗号分隔存储，单值历史数据天然兼容
  const splitMulti = s => String(s || "").split(/[,，、]/).map(x => x.trim()).filter(Boolean);
  const distinctOf = (x, key) => key === "team" ? splitTeam(x.team) : splitMulti(x[key]);

  /* ---------- 已选标签改名同步：options.js 里改了名字，旧名按别名表自动迁移 ----------
     DRAMA_TAG_ALIASES = { tag1: {旧名: 新名}, tag2: {旧名: 新名} }；值写 "" 表示该旧值作废并剔除。
     统一在「写入 LIB 之前 / 渲染表单之前 / 拼筛选项之前」做归一，于是云端已选中的旧标签
     在表格、筛选下拉、弹窗已选 chip、草稿回填、CSV 导出里全部同步成新名；保存时写回的也是新名。 */
  const TAG_ALIASES = window.DRAMA_TAG_ALIASES || {};
  const aliasTag = (key, v) => {
    const m = TAG_ALIASES[key];
    if (!m || v == null || v === "") return v;
    let cur = String(v).trim(), hop = 0;
    while (Object.prototype.hasOwnProperty.call(m, cur) && hop++ < 8) {
      const next = m[cur];
      if (next === cur || next == null) break;
      if (next === "") return ""; // 已废止
      cur = String(next);
    }
    return cur;
  };
  const normTag = (key, raw) => {
    const out = [];
    splitMulti(raw).forEach(v => { const nv = aliasTag(key, v); if (nv && !out.includes(nv)) out.push(nv); });
    return out.join(",");
  };
  let DRAFTS = {};
  try { DRAFTS = JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}") || {}; } catch (e) { DRAFTS = {}; }
  // 草稿里也可能存着旧标签名，载入时一并归一，回填表单 / 比对改动才不会被旧名干扰
  Object.values(DRAFTS).forEach(d => {
    if (!d || !d.data) return;
    if (d.data.tag1 != null) d.data.tag1 = normTag("tag1", d.data.tag1);
    if (d.data.tag2 != null) d.data.tag2 = normTag("tag2", d.data.tag2);
  });
  // 承制方按归属分组，独立于 tag 清单
  const VENDOR_GROUPS = window.DRAMA_VENDOR_GROUPS || {};
  const VENDOR_GROUP_NAMES = Object.keys(VENDOR_GROUPS);
  const VENDOR_OWNER = new Map();
  VENDOR_GROUP_NAMES.forEach(g => (VENDOR_GROUPS[g] || []).forEach(v => { if (!VENDOR_OWNER.has(v)) VENDOR_OWNER.set(v, g); }));
  Object.entries(ADDED._vendorGroup || {}).forEach(([v, g]) => {
    if (!VENDOR_GROUPS[g]) return;
    if (!VENDOR_GROUPS[g].includes(v)) VENDOR_GROUPS[g].push(v);
    if (!VENDOR_OWNER.has(v)) VENDOR_OWNER.set(v, g);
  });
  const vendorGroupOf = v => VENDOR_OWNER.get(v) || "其他";
  const optList = key => {
    const set = new Set();
    [...(BASE_OPT[key] || []), ...(ADDED[key] || [])].forEach(v => {
      if (!v) return;
      const nv = aliasTag(key, String(v).trim());
      if (nv) set.add(nv);
    });
    return [...set];
  };
  const addOption = (key, val) => {
    const raw = String(val || "").trim();
    const v = aliasTag(key, raw) || raw; // 输入的是已登记改名的旧名时，直接落到新名上
    if (!v || /[,，、]/.test(v) || (key === "team" && v.includes("."))) return null;
    if (!optList(key).includes(v)) {
      ADDED[key] = [...(ADDED[key] || []), v];
      try { localStorage.setItem(OPT_KEY, JSON.stringify(ADDED)); } catch (e) {}
    }
    return v;
  };
  // 清单 ∪ 历史数据中实际出现的值，保证旧数据始终可筛
  const optWithData = key => {
    const set = new Set(optList(key));
    LIB.forEach(x => distinctOf(x, key).forEach(v => { const nv = aliasTag(key, v); if (nv) set.add(nv); }));
    return [...set].sort((a, b) => a.localeCompare(b, "zh"));
  };
  // 二级标签严格按分组顺序排列（含临时新增词的归属），并补入历史数据里的额外值
  const optWithDataOrdered = key => {
    const groups = key === "tag2" ? TAG2_GROUPS : key === "vendor" ? VENDOR_GROUPS : null;
    if (groups) {
      const list = [], set = new Set();
      const push = v => { const nv = aliasTag(key, v); if (nv && !set.has(nv)) { set.add(nv); list.push(nv); } };
      Object.keys(groups).forEach(g => (groups[g] || []).forEach(push));
      LIB.forEach(x => splitMulti(x[key]).forEach(push));
      (ADDED[key] || []).forEach(push);
      return list;
    }
    const list = optList(key);
    const set = new Set(list);
    LIB.forEach(x => splitMulti(x[key]).forEach(v => { const nv = aliasTag(key, v); if (nv && !set.has(nv)) { set.add(nv); list.push(nv); } }));
    return list;
  };
  const groupNamesOf = key => key === "tag2" ? TAG2_GROUP_NAMES : key === "vendor" ? VENDOR_GROUP_NAMES : [];
  const groupOf = (key, v) => key === "tag2" ? tag2GroupOf(v) : vendorGroupOf(v);
  const groupSizeOf = (key, g) => ((key === "tag2" ? TAG2_GROUPS : VENDOR_GROUPS)[g] || []).length;

  /* ---------- 二级标签分组 + 模糊检索（子串 / 字序 / 一字容错） ---------- */
  const TAG2_GROUPS = window.DRAMA_TAG2_GROUPS || {};
  const TAG2_GROUP_NAMES = Object.keys(TAG2_GROUPS);
  const TAG2_OWNER = new Map();
  TAG2_GROUP_NAMES.forEach(g => (TAG2_GROUPS[g] || []).forEach(v => { if (!TAG2_OWNER.has(v)) TAG2_OWNER.set(v, g); }));
  // 本机临时新增的二级标签若记录了归属分组，重新载入时一并恢复
  Object.entries(ADDED._tag2Group || {}).forEach(([v, g]) => {
    if (!TAG2_GROUPS[g]) return;
    const nv = aliasTag("tag2", v) || "";
    if (!nv) return;
    if (!TAG2_GROUPS[g].includes(nv)) TAG2_GROUPS[g].push(nv);
    if (!TAG2_OWNER.has(nv)) TAG2_OWNER.set(nv, g);
  });
  const tag2GroupOf = v => TAG2_OWNER.get(v) || "其他";

  // 单个 token 的最佳匹配：优先连续子串，其次按顺序字序，最后允许 1 字替换容错
  function tokenMatch(s, tok) {
    const i = s.indexOf(tok);
    if (i >= 0) {
      const hits = new Set();
      for (let j = i; j < i + tok.length; j++) hits.add(j);
      return { score: 1000 - i - (s.length - tok.length) * 0.1, hits };
    }
    let p = 0, first = -1, last = -1, gaps = 0;
    const hits = new Set();
    for (let i = 0; i < s.length && p < tok.length; i++) {
      if (s[i] === tok[p]) { if (first < 0) first = i; last = i; hits.add(i); p++; }
      else if (first >= 0) gaps++;
    }
    if (p === tok.length) return { score: 500 - gaps * 3 - first * 0.5, hits };
    if (tok.length >= 2) {
      let best = null;
      for (let i = 0; i <= s.length - tok.length; i++) {
        let diff = 0;
        const h = new Set();
        for (let j = 0; j < tok.length; j++) {
          if (s[i + j] !== tok[j]) diff++;
          else h.add(i + j);
          if (diff > 1) break;
        }
        if (diff <= 1) {
          const sc = 200 - i * 0.5;
          if (!best || sc > best.score) {
            for (let j = i; j < i + tok.length; j++) h.add(j);
            best = { score: sc, hits: h };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }
  // 返回 {score, hits} 或 null；空格分隔多词需全部命中
  function fuzzyMatch(text, q) {
    const s = String(text || "").toLowerCase();
    const k = String(q || "").trim().toLowerCase();
    if (!k) return null;
    const toks = k.split(/\s+/).filter(Boolean);
    let score = 0;
    const hits = new Set();
    for (const tok of toks) {
      const m = tokenMatch(s, tok);
      if (!m) return null;
      score += m.score;
      m.hits.forEach(i => hits.add(i));
    }
    return { score, hits };
  }
  function fuzzyHi(text, q) {
    const raw = String(text || "");
    const m = fuzzyMatch(raw, q);
    if (!m) return esc(raw);
    let out = "", open = false;
    for (let i = 0; i < raw.length; i++) {
      const hit = m.hits.has(i);
      if (hit && !open) { out += "<mark>"; open = true; }
      if (!hit && open) { out += "</mark>"; open = false; }
      out += esc(raw[i]);
    }
    if (open) out += "</mark>";
    return out;
  }

  /* ---------- 云服务：全员只读，管理员凭令牌写入 ----------
     在 Cloudflare Pages（含自定义域名）下走同源 /.cloud 代理，规避云端应用的 Origin 白名单限制；
     在原 WorkBuddy 分享域名与本地预览下直连云端。 */
  const ADMIN_KEY = "drama_lib_admin_token_v1";
  let ADMIN_TOKEN = "", IS_ADMIN = false;
  const CLOUD_ORIGIN = (location.hostname === "drama-library-85735.app.workbuddy.host" ||
    location.hostname === "localhost" || location.hostname === "127.0.0.1" || location.protocol === "file:")
    ? "https://drama-library-85735.app.workbuddy.host" : location.origin;
  const CFG = {
    endpoint: CLOUD_ORIGIN,
    oauthRelayBaseUrl: "https://www.workbuddy.cn/v2/as/genie-baas/oauth",
    publishableKey: "wbpk_eP4yeqfFCrB9aaAexL6R2H_R4FRVh016lJOFm5T9ZP2A5lcmGkBPl8U",
    fetch: (url, init) => {
      const u = String(url || "");
      const isCloud = u.startsWith("/.cloud/") || /^https?:\/\/[^/]+\/\.cloud\//.test(u);
      if (!ADMIN_TOKEN || !isCloud) return globalThis.fetch(url, init);
      const headers = new Headers(init?.headers || {});
      headers.set("x-admin-token", ADMIN_TOKEN);
      return globalThis.fetch(url, { ...init, headers });
    }
  };
  let cloud = null;
  try {
    if (window.WorkBuddyCloud && window.WorkBuddyCloud.createWorkBuddyCloud) {
      cloud = window.WorkBuddyCloud.createWorkBuddyCloud(CFG);
    }
  } catch (e) { cloud = null; }

  // 兼容历史格式：team 曾写作「外部—启禾」，自动拆为归属 team + 承制方 vendor
  const splitLegacyTeam = (team, vendor) => {
    const owners = [], vendors = splitMulti(vendor);
    splitTeam(team).forEach(p => {
      const m = p.match(/^(内部|外部)\s*[-—–－:：]\s*(.+)$/);
      if (m) {
        if (!owners.includes(m[1])) owners.push(m[1]);
        if (!vendors.includes(m[2].trim())) vendors.push(m[2].trim());
      } else if (!owners.includes(p)) owners.push(p);
    });
    return { team: owners.join(","), vendor: vendors.join(",") };
  };

  // 云端字段 → 前端行对象（占位字段保留空串，由单元格渲染成弱化的「待补」）
  // 同时兼容本地 data.js 的字段名（paywall/workDays 等）
  const mapRow = r => {
    const t = splitLegacyTeam(r.team, r.vendor);
    return {
      id: r.id, alias: r.alias, foreign_title: r.foreign_title || "", launch: r.launch || "", ip: r.ip || (r.alias ? `《${r.alias}》` : ""),
      pay_mode: r.pay_mode || "", eps: r.eps || "", dur: r.dur || "", paywall: r.paywall || "",
      team: t.team, vendor: t.vendor, work_days: r.work_days || r.workDays || "", g7: r.g7 || "", g30: r.g30 || "",
      change_val: r.change_val || "", detail: r.detail || "",
      channel: r.channel || "", tag1: normTag("tag1", r.tag1), tag2: normTag("tag2", r.tag2)
    };
  };

  // 数据源：本地 data.js 作离线兜底，云端可用时覆盖
  let LIB = D.lib.map(mapRow);

  /* ---------- 接口层：与 demo 一致的读取入口 ---------- */
  const API = {
    meta: () => ({ ...M }),
    library: params => {
      let rows = LIB.slice();
      const p = params || {};
      if (p.months && p.months.size) rows = rows.filter(x => x.launch && p.months.has(x.launch.slice(0, 7)));
      if (p.from) rows = rows.filter(x => x.launch && x.launch >= p.from);
      if (p.to) rows = rows.filter(x => x.launch && x.launch <= p.to);
      if (p.team) rows = rows.filter(x => splitTeam(x.team).includes(p.team));
      if (p.vendor) rows = rows.filter(x => splitMulti(x.vendor).includes(p.vendor));
      if (p.channel) rows = rows.filter(x => x.channel === p.channel);
      if (p.tag1) rows = rows.filter(x => splitMulti(x.tag1).includes(p.tag1));
      if (p.tag2) rows = rows.filter(x => splitMulti(x.tag2).includes(p.tag2));
      // 重点关注：字段有值即显示
      if (p.g7) rows = rows.filter(x => !!x.g7);
      if (p.g30) rows = rows.filter(x => !!x.g30);
      if (p.detail) rows = rows.filter(x => !!x.detail);
      if (p.dir) rows = rows.filter(x => gradeDir(x) === p.dir);
      if (p.kw) {
        // 去除西语重音并统一小写：中文剧名、外语剧名、小说 IP 双向关联，输不带重音也能命中
        const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        const k = norm(p.kw);
        rows = rows.filter(x => norm(x.alias).includes(k) || norm(x.foreign_title).includes(k) || norm(x.ip).includes(k));
      }
      // 上线时间升序：时间早的在前，待定（空日期）排最后；同日期按 id 保持稳定
      rows.sort((a, b) => {
        const la = a.launch || "", lb = b.launch || "";
        if (la !== lb) {
          if (!la) return 1;
          if (!lb) return -1;
          return la < lb ? -1 : 1;
        }
        return (Number(a.id) || 0) - (Number(b.id) || 0);
      });
      return { total: rows.length, data: rows };
    }
  };
  window.API = API;

  /* ---------- 表头 ---------- */
  const COLS = [
    ["剧名", "sticky-col"],
    ["上线时间", "center"], ["付费模式", "center"], ["集数 / 时长", "center"], ["付费卡点", "center"],
    ["制作组", "center"], ["工期", "center"], ["7日评级", "center"], ["30日评级", "center"], ["变化", "center"],
    ["频道", "center"], ["一级标签", "center"], ["二级标签", "center"]
  ];
  const COLW = [242, 106, 92, 100, 102, 122, 84, 86, 86, 86, 74, 100, 138];

  /* ---------- 单元格渲染 ---------- */
  // 评级分级：S+ > S > A > B > C，用于等级变化判定
  const gradeRank = g => {
    if (!g) return -1;
    const s = String(g).trim().toUpperCase();
    if (s.startsWith("S+")) return 5;
    if (s.startsWith("S")) return 4;
    if (s.startsWith("A")) return 3;
    if (s.startsWith("B")) return 2;
    if (s.startsWith("C")) return 1;
    return -1;
  };
  // 等级变化：30日评级 vs 7日评级，两者都有等级时判 up / down，否则 flat
  const gradeDir = x => {
    const a = gradeRank(x.g7), b = gradeRank(x.g30);
    if (a < 0 || b < 0) return "flat";
    return b > a ? "up" : b < a ? "down" : "flat";
  };
  const tagCell = (v, kind) => {
    const list = splitMulti(v);
    return list.length
      ? `<span class="tag-list ${kind || ""}">${list.map(t => `<span class="tag">${esc(t)}</span>`).join("")}</span>`
      : `<span class="tag blank">—</span>`;
  };

  const valOrPH = v => v ? esc(v) : PH;
  // 数值/单位分层：数字主体加重、单位缩小退后；付费模式走独立的代号胶囊
  const metricHtml = v => {
    const s = String(v).trim();
    const m = s.match(/^([\d.,]+)(.*)$/);
    if (!m) return `<span class="v-text">${esc(s)}</span>`;
    return `<span class="v-num">${esc(m[1])}</span>` + (m[2] ? `<span class="v-unit">${esc(m[2])}</span>` : "");
  };
  const valTyped = (v, kind) => v
    ? (kind === "code" ? `<span class="v-code">${esc(String(v).trim())}</span>` : metricHtml(v))
    : PH;
  // 付费卡点：把「一卡8集结尾；二卡14集结尾；三卡23集结尾」拆成竖向时间轴，按卡序一眼看清每道卡点
  const paywallSegments = v => {
    const raw = String(v || "").trim();
    if (!raw) return [];
    return raw.split(/[；;，,、|/]+/).map(s => s.trim()).filter(Boolean).map(part => {
      const m = part.match(/^(第?[一二三四五六七八九十百\d]+卡|卡\s*[一二三四五六七八九十\d]+)\s*(.*)$/);
      if (m) return { k: m[1].replace(/\s+/g, ""), v: m[2].replace(/^[\s:：\-–—]+/, "") };
      return { k: "", v: part };
    });
  };
  const paywallHtml = v => {
    const segs = paywallSegments(v).filter(s => s.k !== "三卡");
    if (!segs.length) return PH;
    if (segs.length === 1 && !segs[0].k) return `<span class="pw-plain">${esc(segs[0].v)}</span>`;
    return `<span class="paywall-cell" title="${esc(String(v).trim())}">` + segs.map(s =>
      `<span class="pw-seg">${s.k ? `<span class="pw-k">${esc(s.k)}</span>` : ""}<span class="pw-v">${esc(s.v)}</span></span>`
    ).join("") + `</span>`;
  };
  // 集数 / 时长合并一列：沿用卡点竖轴双行样式（金实点 + 空心蓝点）
  const epDurCell = x => {
    if (!x.eps && !x.dur) return PH;
    const seg = (k, v) => `<span class="pw-seg"><span class="pw-k">${k}</span><span class="pw-v">${v ? metricHtml(v) : "—"}</span></span>`;
    return `<span class="paywall-cell ep-dur-cell" title="集数 ${esc(String(x.eps || "").trim())} · 时长 ${esc(String(x.dur || "").trim())}">` +
      seg("集数", x.eps) + seg("时长", x.dur) + `</span>`;
  };
  // 制作组列：归属是简洁胶囊，承制方是次级明细，不铺成 tag 墙
  const teamCell = x => {
    const owners = splitMulti(x.team), vendors = splitMulti(x.vendor);
    if (!owners.length && !vendors.length) return PH;
    return `<span class="team-cell">` +
      (owners.length ? `<span class="team-owners">${owners.map(o => `<span class="team-badge ${o === "内部" ? "in" : "out"}">${esc(o)}</span>`).join("")}</span>` : "") +
      (vendors.length ? `<span class="vendor-list">${vendors.map(v => `<span class="vendor-name">${esc(v)}</span>`).join("")}</span>` : "") +
      `</span>`;
  };
  const gradeCell = g => {
    if (!g) return PH;
    const s = String(g).trim();
    const cls = s.toUpperCase().startsWith("S") ? "hi" : s.toUpperCase().startsWith("A") ? "mid" : "low";
    return `<span class="grade ${cls}">${esc(s)}</span>`;
  };
  const editBtn = (id, alias) => IS_ADMIN
    ? `<span class="row-acts"><button class="row-act" type="button" data-act="edit" data-id="${esc(id || "")}" title="编辑" aria-label="编辑${esc(alias)}"><svg class="icon" viewBox="0 0 24 24"><use href="#i-edit"/></svg></button><button class="row-act danger" type="button" data-act="del" data-id="${esc(id || "")}" title="删除" aria-label="删除${esc(alias)}"><svg class="icon" viewBox="0 0 24 24"><use href="#i-trash"/></svg></button></span>`
    : "";
  const detailLink = v => v ? `<a class="detail-go" href="${esc(v)}" target="_blank" rel="noopener noreferrer" title="查看详细数据" aria-label="查看详细数据"><svg class="icon" viewBox="0 0 24 24"><use href="#i-ext"/></svg></a>` : "";
  const changeCell = x => {
    const d = gradeDir(x);
    if (d === "flat") return PH;
    const raw = x.change_val ? ` <span class="chg-raw">${esc(x.change_val)}</span>` : "";
    return `<span class="chg ${d}">${d === "up" ? "↑ 上升" : "↓ 下降"}</span>${raw}`;
  };

  // 上线时间前置日历图标：珊瑚红页眉 + 浅灰轮廓，呼应参考样式，与文案同属一个轻薄 tag
  const CAL_IC = '<svg class="date-ic" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11.5" rx="2" fill="#FFFDF8" stroke="#A8A49B" stroke-width="1"/><path d="M3.5 2.5h9a2 2 0 0 1 2 2V6h-13V4.5a2 2 0 0 1 2-2Z" fill="#E85A3A"/><path d="M5 1.5v2.5M11 1.5v2.5" stroke="#8C8880" stroke-width="1.2" stroke-linecap="round"/><g fill="#9A968D"><circle cx="5" cy="8.8" r=".65"/><circle cx="8" cy="8.8" r=".65"/><circle cx="11" cy="8.8" r=".65"/><circle cx="5" cy="11.2" r=".65"/><circle cx="8" cy="11.2" r=".65"/><circle cx="11" cy="11.2" r=".65"/></g></svg>';

  function rowHtml(x, i) {
    const canEdit = !!x.id; // 云端记录才有 id
    const cells = [
      `<span class="name-cell"><span class="name-txt"><b title="${esc(x.alias)}">${esc(x.alias)}</b>${x.foreign_title ? `<span class="name-foreign" title="${esc(x.foreign_title)}">${esc(x.foreign_title)}</span>` : ""}</span>${hasDraft(x.id) ? `<span class="draft-mark" title="有未保存的草稿">草稿</span>` : ""}${detailLink(x.detail)}${canEdit ? editBtn(x.id, x.alias) : ""}</span>`,
      x.launch ? `<span class="mono">${CAL_IC}${esc(x.launch)}</span>` : `<span class="tbd-date">${CAL_IC}上线时间待定</span>`,
      valTyped(x.pay_mode, "code"), epDurCell(x), paywallHtml(x.paywall),
      teamCell(x), valTyped(x.work_days),
      gradeCell(x.g7), gradeCell(x.g30), changeCell(x),
      tagCell(x.channel, "ch"), tagCell(x.tag1, "t1"), tagCell(x.tag2, "t2")
    ];
    return `<tr style="--i:${i || 0}" data-id="${esc(x.id || "")}">` + cells.map((c, j) => `<td class="${COLS[j][1]}" ${COLW[j] ? `style="min-width:${COLW[j]}px"` : ""}>${c}</td>`).join("") + "</tr>";
  }

  /* ---------- 筛选状态 ---------- */
  const F = { kw: "", months: new Set(), from: "", to: "", team: "", vendor: "", channel: "", tag1: "", tag2: "", g7: false, g30: false, detail: false, dir: "" };

  /* ---------- 自定义下拉：把点号路径渲染成层级面包屑 ---------- */
  const crumbHtml = v => {
    if (!/[.,，]/.test(v)) return esc(v);
    const parts = v.split(/[.,，]/).map(s => s.trim()).filter(Boolean);
    if (parts.length < 2) return esc(v);
    return parts.map((p, i) => i === parts.length - 1 ? `<b>${esc(p)}</b>` : `<span class="csel-crumb">${esc(p)}</span>`).join('<span class="csel-sep">›</span>');
  };
  // 选项超过 20 项或强制检索时附搜索框；二级标签额外附一级分类分段控件
  function cselPanelHtml(values, label, grouped, emptyLabel, forceSearch, multi, allowNew) {
    const empty = emptyLabel || "全部";
    const withSearch = forceSearch || values.length > 20;
    const ph = grouped === "tag2" ? "模糊搜索二级标签，如 闪婚 / 契婚"
      : grouped === "vendor" ? "搜索承制方，输入可新增…"
      : "搜索" + label + "，输入可新增…";
    const search = withSearch
      ? `<input class="csel-search" type="search" placeholder="${ph}" aria-label="搜索${label}">`
      : "";
    const segs = grouped
      ? `<div class="seg-tabs csel-segs" role="group" aria-label="按分组浏览${label}">` +
        `<button type="button" class="seg-tab on" data-seg="">全部</button>` +
        groupNamesOf(grouped).map(g => `<button type="button" class="seg-tab" data-seg="${esc(g)}">${esc(g)}</button>`).join("") +
        `</div>`
      : "";
    const hint = withSearch ? `<div class="csel-hint" aria-live="polite"></div>` : "";
    const emptyTip = grouped === "vendor" && values.length <= 1
      ? `<div class="csel-empty">${allowNew ? "暂无承制方，直接输入名称即可＋新增" : "暂无承制方明细，可在填表弹窗中新增"}</div>`
      : "";
    return search + segs + hint + `<div class="csel-list">` + values.map((v, i) =>
      `<div class="csel-opt ${!multi && i === 0 ? "sel" : ""}" role="option" aria-selected="${!multi && i === 0}" data-v="${esc(v)}" data-i="${i}" tabindex="-1">` +
      `<span class="csel-lab">${!multi && i === 0 ? empty : crumbHtml(v)}</span>` +
      `<svg class="icon tick"><use href="#i-check"/></svg></div>`
    ).join("") + emptyTip + `</div>`;
  }
  // 统一检索：连续子串 / 字序 / 1 字容错 / 多词，按相关度排序并高亮；无精确匹配时可创建
  function bindCselSearch(panel, grouped) {
    const inp = panel.querySelector(".csel-search");
    if (!inp) return;
    const list = panel.querySelector(".csel-list");
    const segs = panel.querySelector(".csel-segs");
    const hint = panel.querySelector(".csel-hint");
    const emptyLabel = panel.dataset.empty || "全部";
    const optKey = panel.dataset.key || grouped || "tag2";
    const gNames = grouped ? groupNamesOf(grouped) : [];
    let seg = "";
    const syncSegs = () => segs && segs.querySelectorAll(".seg-tab").forEach(b => b.classList.toggle("on", b.dataset.seg === seg));
    const apply = () => {
      const q = inp.value.trim();
      list.querySelectorAll(".csel-group").forEach(g => g.remove());
      const opts = [...list.querySelectorAll(".csel-opt")];
      opts.forEach(o => {
        o.hidden = o.dataset.v === "" && (!!q || !!seg);
        o.querySelector(".csel-lab").innerHTML = o.dataset.v === "" ? emptyLabel : fuzzyHi(o.dataset.v, q);
      });
      let result = opts.filter(o => o.dataset.v !== "");
      if (grouped && seg) result = result.filter(o => groupOf(grouped, o.dataset.v) === seg);
      if (q) {
        result = result.map(o => ({ o, m: fuzzyMatch(o.dataset.v, q) })).filter(x => x.m)
          .sort((a, b) => b.m.score - a.m.score || a.o.dataset.i - b.o.dataset.i).map(x => x.o);
      }
      const shown = new Set(result);
      opts.forEach(o => { if (o.dataset.v !== "" && !shown.has(o)) o.hidden = true; });
      const frag = document.createDocumentFragment();
      const withGroup = grouped && !q && !seg;
      let lastG = null;
      result.forEach(o => {
        if (withGroup) {
          const g = groupOf(grouped, o.dataset.v);
          if (g !== lastG) {
            const h = document.createElement("div");
            h.className = "csel-group";
            h.textContent = g + (groupSizeOf(grouped, g) ? ` · ${groupSizeOf(grouped, g)}` : "");
            frag.appendChild(h);
            lastG = g;
          }
        }
        frag.appendChild(o);
      });
      list.appendChild(frag);
      if (hint) hint.textContent = q ? `命中 ${result.length} 项` : (seg ? `${seg} · ${result.length} 项` : `${result.length} 项`);
      const tip = list.querySelector(".csel-empty");
      if (tip) tip.hidden = result.length > 0 || !!q;
      let addBtn = panel.querySelector(".csel-new");
      if (panel.dataset.allowNew === "1" && q && !optList(optKey).includes(q)) {
        if (!addBtn) {
          addBtn = document.createElement("button");
          addBtn.type = "button";
          addBtn.className = "csel-new";
          panel.appendChild(addBtn);
        }
        addBtn.dataset.new = q;
        addBtn.textContent = `＋ 新增「${q}」`;
        addBtn.hidden = false;
      } else if (addBtn) addBtn.remove();
      return result;
    };
    inp.addEventListener("input", () => { seg = ""; syncSegs(); apply(); });
    if (segs) segs.addEventListener("click", e => {
      const b = e.target.closest(".seg-tab");
      if (!b) return;
      seg = b.dataset.seg;
      syncSegs();
      apply();
    });
    // Enter：精确匹配直接选中，唯一命中直接选中，否则若可创建则新增
    inp.addEventListener("keydown", e => {
      if (e.key !== "Enter") return;
      const q = inp.value.trim();
      if (!q) return;
      e.preventDefault();
      const visible = [...list.querySelectorAll(".csel-opt:not([hidden])")];
      const exact = visible.find(o => o.dataset.v === q);
      const addBtn = panel.querySelector(".csel-new");
      if (exact) panel._onEnterOpt?.(exact);
      else if (visible.length === 1) panel._onEnterOpt?.(visible[0]);
      else if (addBtn && !addBtn.hidden) addBtn.click();
    });
    panel._setSeg = s => { seg = gNames.includes(s) ? s : ""; syncSegs(); apply(); };
    panel._resetSearch = () => { inp.value = ""; seg = ""; syncSegs(); apply(); };
    panel._apply = apply;
    apply();
  }
  function buildCsel(sel) {
    const wrap = sel.closest(".csel");
    const panel = wrap.querySelector(".csel-panel");
    const key = sel.id.replace("f_", "");
    const grouped = wrap.dataset.grouped === key ? key : "";
    const values = ["", ...(grouped ? optWithDataOrdered(key) : optWithData(key))];
    // 同步给隐藏 select 补 option，保证 sel.value = v 能被浏览器接受
    values.forEach(v => { if (![...sel.options].some(o => o.value === v)) { const o = document.createElement("option"); o.value = v; o.textContent = v || "全部"; sel.appendChild(o); } });
    panel.dataset.key = key;
    panel.dataset.empty = wrap.dataset.empty || "全部";
    panel.innerHTML = cselPanelHtml(values, wrap.dataset.label || "选项", grouped, panel.dataset.empty, grouped === "vendor" || grouped === "tag2");
    bindCselSearch(panel, grouped);

    const btn = wrap.querySelector(".csel-btn");
    const vEl = wrap.querySelector(".csel-v");
    const setOpen = on => {
      wrap.classList.toggle("open", on);
      btn.setAttribute("aria-expanded", String(on));
      if (on) {
        $$(".csel.open").forEach(w => { if (w !== wrap) close(w); });
        const dp = $("#datePanel"); if (dp) dp.classList.remove("open"); // 与日期面板互斥
        if (panel._resetSearch) panel._resetSearch();
      }
    };
    const close = w => { w.classList.remove("open"); w.querySelector(".csel-btn").setAttribute("aria-expanded", "false"); };
    const choose = opt => {
      const v = opt.dataset.v;
      panel.querySelectorAll(".csel-opt").forEach(o => { o.classList.toggle("sel", o === opt); o.setAttribute("aria-selected", String(o === opt)); });
      vEl.textContent = opt.querySelector(".csel-lab").textContent;
      sel.value = v;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      setOpen(false);
    };
    btn.addEventListener("click", e => { e.stopPropagation(); setOpen(!wrap.classList.contains("open")); });
    panel.addEventListener("click", e => { const o = e.target.closest(".csel-opt"); if (o) choose(o); });
    panel.addEventListener("keydown", e => {
      const opts = [...panel.querySelectorAll(".csel-opt:not([hidden])")];
      let cur = opts.findIndex(o => o.classList.contains("sel"));
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        cur = e.key === "ArrowDown" ? Math.min(cur + 1, opts.length - 1) : Math.max(cur - 1, 0);
        opts[cur].focus();
      } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(opts[Math.max(cur, 0)]); btn.focus(); }
      else if (e.key === "Escape") { setOpen(false); btn.focus(); }
    });
    btn.addEventListener("keydown", e => {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(true); const first = panel.querySelectorAll(".csel-opt:not([hidden])")[0]; first && first.focus(); }
      else if (e.key === "Escape") setOpen(false);
    });
    document.addEventListener("click", e => { if (!wrap.contains(e.target)) close(wrap); });
  }
  ["f_team", "f_vendor", "f_channel", "f_tag1", "f_tag2"].forEach(id => buildCsel($("#" + id)));

  // 基准日与统计条：始终按当天时间归类，跨天自动刷新
  function renderBaseline() {
    M.now = todayStr();
    $("#nowMeta").textContent = M.now;
    const isTbd = x => !x.launch || x.launch === TBD;
    const cnt = {
      upcoming: LIB.filter(x => !isTbd(x) && x.launch > M.now).length,
      launched: LIB.filter(x => !isTbd(x) && x.launch <= M.now).length,
      tbd: LIB.filter(isTbd).length
    };
    $("#statStrip").innerHTML = [
      [LIB.length, "在库剧目", "TOTAL"],
      [cnt.upcoming, "待上线", "UPCOMING"],
      [cnt.launched, "已上线", "LAUNCHED"],
      [cnt.tbd, "上线时间待定", "TBD"]
    ].map(s => `<div class="stat"><span class="stat-v">${s[0]}</span><span class="stat-l">${s[1]}<small>${s[2]}</small></span></div>`).join("");
  }
  renderBaseline();
  let lastDay = M.now;
  const checkDay = () => { const t = todayStr(); if (t !== lastDay) { lastDay = t; renderBaseline(); } };
  setInterval(checkDay, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkDay(); });

  /* ---------- 渲染 ---------- */
  function render() {
    const res = API.library(F);
    const rows = res.data;

    // 按上线月份分组
    const groups = new Map();
    rows.forEach(x => {
      const key = x.launch ? x.launch.slice(0, 7) : TBD;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(x);
    });

    // 月份顺序：多选时按所选月份排序展示（含 0 部），否则按有数据的月份展示
    const entries = [...groups.entries()].sort((a, b) => a[0] === TBD ? 1 : b[0] === TBD ? -1 : a[0].localeCompare(b[0]));
    const summary = F.months.size
      ? [...F.months].sort().map(m => [m, rows.filter(x => x.launch && x.launch.slice(0, 7) === m)])
      : entries.filter(([m]) => m !== TBD);

    // 表格：日期月份摘要条固定在表头下方；「上线时间待定」另起隔离分组带
    let html = "<thead><tr>" + COLS.map((c, i) => `<th class="${c[1]}" style="min-width:${COLW[i]}px">${c[0]}</th>`).join("") + "</tr>";
    html += `<tr class="grp-summary"><td colspan="${COLS.length}"><div class="grp-list">` +
      summary.map(([m, arr]) => `<span class="grp-bar"><span class="gm">${m}</span><span class="gc">${arr.length}</span></span>`).join("") +
      `</div></td></tr></thead>`;
    if (!rows.length) {
      html += `<tbody><tr><td colspan="${COLS.length}"><div class="empty"><b>没有符合条件的剧目</b></div></td></tr></tbody>`;
    } else {
      let ri = 0;
      entries.forEach(([m, arr]) => {
        html += m === TBD
          ? `<tbody class="grp tbd-grp"><tr class="tbd-band"><td colspan="${COLS.length}"><div class="grp-bar"><span class="gm">${m}</span><span class="gc">${arr.length}</span></div></td></tr>`
          : `<tbody class="grp">`;
        html += arr.map(x => rowHtml(x, ri++)).join("") + "</tbody>";
      });
    }
    $("#libTbl").innerHTML = html;
    // 用真实表头 / 摘要条高度驱动吸顶位置
    const thH = $("#libTbl thead th");
    if (thH) document.documentElement.style.setProperty("--headH", thH.getBoundingClientRect().height + "px");
    const sumH = $("#libTbl tr.grp-summary");
    if (sumH) document.documentElement.style.setProperty("--grpSumH", sumH.getBoundingClientRect().height + "px");
    syncTbdSticky();
  }

  /* ---------- 摘要条吸顶态：吸顶时凝实底色防透字；「待定」带滚过本组后取消 sticky ---------- */
  function syncTbdSticky() {
    const frame = $(".table-frame");
    if (!frame) return;
    const headH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--headH")) || 53;
    const sumH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--grpSumH")) || 34;
    const frameTop = frame.getBoundingClientRect().top;
    const sum = $("#libTbl tr.grp-summary");
    if (sum) sum.classList.toggle("stuck", sum.getBoundingClientRect().top <= frameTop + headH + 2);
    const tb = $("#libTbl tbody.tbd-grp");
    if (!tb) return;
    const band = tb.querySelector("tr.tbd-band");
    if (!band) return;
    const line = frameTop + headH + sumH + 2;
    const unstick = tb.getBoundingClientRect().bottom <= line;
    band.classList.toggle("unstick", unstick);
    band.classList.toggle("stuck", !unstick && band.getBoundingClientRect().top <= line + 2);
  }
  $(".table-frame").addEventListener("scroll", syncTbdSticky, { passive: true });
  window.addEventListener("resize", syncTbdSticky);

  /* ---------- 横向浏览：按住表格左右拖拽平移 ---------- */
  (function initPan() {
    const frame = $(".table-frame");
    if (!frame) return;
    let down = false, active = false, sx = 0, sl = 0;
    frame.addEventListener("mousedown", e => {
      if (e.button !== 0 || e.target.closest("button,a,input,select,textarea,label,.csel-panel,.modal")) return;
      down = true; active = false; sx = e.clientX; sl = frame.scrollLeft;
    });
    window.addEventListener("mousemove", e => {
      if (!down) return;
      const dx = e.clientX - sx;
      if (!active) {
        if (Math.abs(dx) < 6) return;
        active = true;
        document.body.classList.add("pan-grabbing");
        window.getSelection?.()?.removeAllRanges?.();
      }
      e.preventDefault();
      frame.scrollLeft = sl - dx;
    }, { passive: false });
    window.addEventListener("mouseup", () => {
      if (!down) return;
      down = false;
      if (active) {
        document.body.classList.remove("pan-grabbing");
        setTimeout(() => { active = false; }, 0);
      }
    });
  })();

  /* ---------- 事件绑定 ---------- */
  $("#libSearch").addEventListener("input", e => { F.kw = e.target.value.trim(); render(); });
  // 同步制作组筛选显示，不触发 change 递归
  function setFilterTeam(v) {
    F.team = v;
    const sel = $("#f_team"), wrap = sel.closest(".csel");
    sel.value = v;
    wrap.querySelector(".csel-v").textContent = v || "全部";
    wrap.querySelectorAll(".csel-opt").forEach(o => {
      const on = o.dataset.v === v;
      o.classList.toggle("sel", on);
      o.setAttribute("aria-selected", String(on));
    });
    $("#f_vendor").closest(".csel").querySelector(".csel-panel")?._setSeg?.(v);
  }
  function clearFilterVendor() {
    const sel = $("#f_vendor"), wrap = sel.closest(".csel");
    F.vendor = ""; sel.value = "";
    wrap.querySelector(".csel-v").textContent = "全部";
    wrap.querySelectorAll(".csel-opt").forEach((o, i) => { o.classList.toggle("sel", i === 0); o.setAttribute("aria-selected", String(i === 0)); });
  }
  [["#f_team", "team"], ["#f_vendor", "vendor"], ["#f_channel", "channel"], ["#f_tag1", "tag1"], ["#f_tag2", "tag2"]].forEach(([sel, key]) => {
    $(sel).addEventListener("change", e => {
      F[key] = e.target.value;
      if (key === "team") {
        $("#f_vendor").closest(".csel").querySelector(".csel-panel")?._setSeg?.(F.team);
        if (F.vendor && F.team && vendorGroupOf(F.vendor) !== F.team) clearFilterVendor();
      }
      if (key === "vendor" && F.vendor) {
        const g = vendorGroupOf(F.vendor);
        if (VENDOR_GROUP_NAMES.includes(g)) setFilterTeam(g);
      }
      render();
    });
  });
  // 重点关注开关：存在即显示，可叠加
  $$(".focus-chip").forEach(b => b.addEventListener("click", () => {
    const k = b.dataset.focus;
    F[k] = !F[k];
    b.classList.toggle("on", F[k]);
    b.setAttribute("aria-pressed", String(F[k]));
    render();
  }));
  // 等级变化：全部 / 上升 / 下降（按 7日→30日 评级比较）；重复点当前项或点「全部」可取消
  $$(".focus-seg .fs-b").forEach(b => b.addEventListener("click", () => {
    const dir = b.dataset.dir;
    const cancel = !dir || F.dir === dir;
    F.dir = cancel ? "" : dir;
    $$(".focus-seg .fs-b").forEach(o => {
      const on = !cancel && o === b;
      o.classList.toggle("on", on);
      o.setAttribute("aria-pressed", String(on));
    });
    $("#dirSeg").classList.toggle("active", !cancel);
    render();
  }));
  $("#f_reset").addEventListener("click", () => {
    F.kw = F.team = F.vendor = F.channel = F.tag1 = F.tag2 = F.dir = "";
    F.months.clear();
    F.g7 = F.g30 = F.detail = false;
    $$(".focus-chip").forEach(b => { b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); });
    $$(".focus-seg .fs-b").forEach(o => { o.classList.remove("on"); o.setAttribute("aria-pressed", "false"); });
    $("#dirSeg").classList.remove("active");
    $("#libSearch").value = "";
    $$(".filters .csel").forEach(w => {
      w.querySelector("select").value = "";
      w.querySelector(".csel-v").textContent = "全部";
      w.querySelectorAll(".csel-opt").forEach((o, i) => { o.classList.toggle("sel", i === 0); o.setAttribute("aria-selected", String(i === 0)); });
      w.querySelector(".csel-panel")?._setSeg?.("");
    });
    updateDateText(); drawMonths(); render();
  });

  /* ---------- 日期选择（多选月份，再次点击取消） ---------- */
  let dpYear = 2026;
  const panel = $("#datePanel");
  $("#dateTrigger").addEventListener("click", e => {
    e.stopPropagation();
    const willOpen = !panel.classList.contains("open");
    panel.classList.toggle("open", willOpen);
    if (willOpen) $$(".csel.open").forEach(w => { w.classList.remove("open"); w.querySelector(".csel-btn").setAttribute("aria-expanded", "false"); });
  });
  document.addEventListener("click", e => { if (!panel.contains(e.target) && e.target !== $("#dateTrigger") && !$("#dateTrigger").contains(e.target)) panel.classList.remove("open"); });
  panel.addEventListener("click", e => e.stopPropagation());

  function drawMonths() {
    $("#dpTitle").textContent = dpYear + " 年";
    const box = $("#dpMonths");
    box.innerHTML = "";
    for (let m = 1; m <= 12; m++) {
      const key = `${dpYear}-${String(m).padStart(2, "0")}`;
      const on = F.months.has(key);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "dp-m" + (on ? " in" : "");
      b.setAttribute("aria-pressed", String(on));
      b.textContent = m + "月";
      b.addEventListener("click", () => {
        if (on) F.months.delete(key); else F.months.add(key);
        updateDateText(); drawMonths(); render();
      });
      box.appendChild(b);
    }
    $("#dpHint").textContent = F.months.size ? `已选 ${F.months.size} 个月` : "可多选月份";
  }
  function updateDateText() {
    const sel = [...F.months].sort();
    $("#dateText").textContent = !sel.length ? "全部日期"
      : sel.length === 1 ? sel[0]
      : `${sel[0]} 等 ${sel.length} 个月`;
  }
  $$(".dp-nav [data-nav]").forEach(b => b.addEventListener("click", () => {
    const n = b.dataset.nav;
    if (n === "prev") dpYear--;
    else if (n === "next") dpYear++;
    drawMonths();
    const p = $("#datePanel");
    p.classList.remove("dp-animate");
    void p.offsetWidth;                // 强制重排以重启动画
    p.classList.add("dp-animate");
  }));
  $("#dateClear").addEventListener("click", () => { F.months.clear(); updateDateText(); drawMonths(); render(); });

  /* ---------- 导出 CSV ---------- */
  $("#f_export").addEventListener("click", () => {
    const rows = API.library(F).data;
    const heads = ["剧名", "上线时间", "付费模式", "集数", "时长", "付费卡点", "制作组", "工期", "7日评级", "30日评级", "变化", "频道", "一级标签", "二级标签", "承制方", "详细数据"];
    const escCsv = v => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const lines = [heads.map(escCsv).join(",")];
    rows.forEach(x => {
      const dirTxt = { up: "上升", down: "下降", flat: "" }[gradeDir(x)];
      const vals = [
        x.alias + (x.foreign_title ? " / " + x.foreign_title : ""), x.launch || "上线时间待定", x.pay_mode || "待补", x.eps || "待补", x.dur || "待补", x.paywall || "待补",
        x.team || "待补", x.work_days || "待补", x.g7 || "待补", x.g30 || "待补", dirTxt || x.change_val || "待补",
        x.channel, x.tag1, x.tag2, x.vendor || "", x.detail || ""
      ];
      lines.push(vals.map(escCsv).join(","));
    });
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "剧目库_" + todayStr() + ".csv";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  /* ---------- 云端读取 ---------- */
  function setCloudStatus(text, kind) {
    const el = $("#cloudStatus");
    if (!el) return;
    el.textContent = text;
    el.className = "cloud-status " + (kind || "");
  }
  async function loadFromCloud() {
    if (!cloud) { setCloudStatus("离线模式 · 本地预览", "off"); return; }
    try {
      const { data, error } = await cloud.database.from("dramas").select("*").order("id", { ascending: true });
      if (error) throw error;
      if (data && data.length) {
        LIB = data.map(mapRow);
        buildFilters();
        renderBaseline();
        setCloudStatus("云端已连接 · 实时同步", "on");
      } else {
        setCloudStatus("云端已连接 · 空库", "on");
      }
    } catch (e) {
      setCloudStatus("云端连接失败 · 显示本地数据", "off");
    }
    render();
  }

  /* ---------- 编辑 / 新增 / 删除 ---------- */
  const FIELDS = [
    ["ed_alias", "alias"], ["ed_foreign_title", "foreign_title"], ["ed_launch", "launch"],
    ["ed_pay_mode", "pay_mode"], ["ed_eps", "eps"], ["ed_dur", "dur"],
    ["ed_paywall", "paywall"], ["ed_work_days", "work_days"], ["ed_g7", "g7"],
    ["ed_g30", "g30"], ["ed_change_val", "change_val"], ["ed_detail", "detail"], ["ed_channel", "channel"],
    ["ed_vendor", "vendor"], ["ed_tag1", "tag1"], ["ed_tag2", "tag2"]
  ];
  const mask = $("#editMask");
  let editingId = null;

  /* ---------- 填表弹窗：多选可检索可创建选择器（一级 / 二级完全共用一套逻辑） ---------- */
  const pickers = {};
  function createFormPicker(key, wrapId, cfg) {
    const wrap = $(wrapId);
    const sel = wrap.querySelector("select");
    const panel = wrap.querySelector(".csel-panel");
    const btn = wrap.querySelector(".csel-btn");
    const vEl = wrap.querySelector(".csel-v");
    const pickedEl = $("#ed_" + key + "_picked");
    let seg = "";

    const selected = () => [...sel.selectedOptions].map(o => o.value).filter(Boolean);
    const setSelected = (v, on) => {
      const o = [...sel.options].find(x => x.value === v);
      if (o) o.selected = !!on;
    };
    function syncOptions() {
      const values = cfg.grouped ? optWithDataOrdered(key) : optWithData(key);
      values.forEach(v => {
        if (![...sel.options].some(o => o.value === v)) {
          const o = document.createElement("option");
          o.value = v; o.textContent = v;
          sel.appendChild(o);
        }
      });
      panel.dataset.empty = cfg.empty;
      panel.dataset.allowNew = "1";
      panel.dataset.key = key;
      panel.innerHTML = cselPanelHtml(values, cfg.label, cfg.grouped || "", cfg.empty, true, true, true);
      bindCselSearch(panel, cfg.grouped || "");
      panel._onEnterOpt = toggleChoose;
    }
    function syncSel() {
      const list = selected();
      const set = new Set(list);
      vEl.textContent = !list.length ? cfg.empty
        : (list.length === 1 ? list[0] : `${list[0]} 等 ${list.length} 项`);
      btn.title = list.join("、");
      panel.querySelectorAll(".csel-opt").forEach(o => {
        const on = set.has(o.dataset.v);
        o.classList.toggle("sel", on);
        o.setAttribute("aria-selected", String(on));
      });
      if (pickedEl) {
        pickedEl.hidden = !list.length;
        pickedEl.innerHTML = list.map(v =>
          `<span class="csel-pick-chip">${esc(v)}<button type="button" data-remove="${esc(v)}" aria-label="移除${esc(v)}">×</button></span>`
        ).join("");
      }
    }
    function open(initSeg) {
      syncOptions();
      if (initSeg != null) seg = initSeg;
      else if (key === "tag2") seg = [...$("#ed_tag1").selectedOptions].map(o => o.value).find(v => TAG2_GROUP_NAMES.includes(v)) || "";
      else if (key === "vendor") seg = $$("#ed_team_chips .opt-chip.on").map(b => b.dataset.team).find(v => VENDOR_GROUP_NAMES.includes(v)) || "";
      else seg = "";
      panel._setSeg(seg);
      syncSel();
      wrap.classList.add("open");
      btn.setAttribute("aria-expanded", "true");
      const inp = panel.querySelector(".csel-search");
      if (inp) setTimeout(() => inp.focus(), 40);
    }
    function close() {
      wrap.classList.remove("open");
      btn.setAttribute("aria-expanded", "false");
    }
    function toggleChoose(opt) {
      const v = opt.dataset.v || "";
      if (!v) return;
      const o = [...sel.options].find(x => x.value === v);
      if (!o) return;
      o.selected = !o.selected;
      syncSel();
      cfg.onToggle?.(v, o.selected);
      scheduleDraftSave();
    }
    if (pickedEl) pickedEl.addEventListener("click", e => {
      const b = e.target.closest("[data-remove]");
      if (!b) return;
      e.stopPropagation();
      setSelected(b.dataset.remove, false);
      syncSel();
      cfg.onToggle?.(b.dataset.remove, false);
      scheduleDraftSave();
    });
    btn.addEventListener("click", e => {
      e.stopPropagation();
      wrap.classList.contains("open") ? close() : open();
    });
    panel.addEventListener("click", e => {
      const add = e.target.closest(".csel-new");
      if (add) { e.stopPropagation(); commitAdd(key, add.dataset.new); return; }
      const o = e.target.closest(".csel-opt");
      if (o) toggleChoose(o);
    });
    panel.addEventListener("keydown", e => {
      const opts = [...panel.querySelectorAll(".csel-opt:not([hidden])")];
      let cur = opts.findIndex(o => o.classList.contains("sel"));
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        cur = e.key === "ArrowDown" ? Math.min(cur + 1, opts.length - 1) : Math.max(cur - 1, 0);
        opts[cur] && opts[cur].focus();
      } else if (e.key === "Enter" || e.key === " ") {
        if (e.target.classList.contains("csel-search")) return; // 搜索框 Enter 由 bindCselSearch 处理
        e.preventDefault();
        toggleChoose(opts[Math.max(cur, 0)]);
      } else if (e.key === "Escape") { close(); btn.focus(); }
    });
    document.addEventListener("click", e => { if (!wrap.contains(e.target) && !pickedEl?.contains(e.target)) close(); });
    return { syncOptions, syncSel, open, close, getSeg: () => seg, setSeg: s => { seg = s; }, panel, selected, setSelected, toggleChoose };
  }

  // 记录「因选中二级而自动带入」的一级：取消最后一条同组二级时同步回退；
  // 手动点选的一级不在此列（视为手动锚定），取消它时则反向同步移除其下二级
  const AUTO_TAG1 = new Set();
  function removeTag2ByGroup(g) {
    let n = 0;
    pickers.tag2.selected().forEach(v => { if (tag2GroupOf(v) === g) { pickers.tag2.setSelected(v, false); n++; } });
    return n;
  }
  pickers.tag1 = createFormPicker("tag1", "#ed_tag1_csel", {
    label: "一级标签", empty: "（空）",
    onToggle: (v, on) => {
      if (!on) {
        AUTO_TAG1.delete(v);
        // 取消一级 → 其下已选二级同步移除，避免一级与二级归属错配
        const n = removeTag2ByGroup(v);
        if (n) { pickers.tag2.syncSel(); showToast(`已同步移除「${v}」下的 ${n} 个二级标签`); scheduleDraftSave(); }
        return;
      }
      AUTO_TAG1.delete(v); // 手动选中一级 = 手动锚定，不再随二级取消而回退
      if ($("#ed_tag2_csel").classList.contains("open") && TAG2_GROUP_NAMES.includes(v)) {
        pickers.tag2.panel._resetSearch();
        pickers.tag2.panel._setSeg(v);
      }
    }
  });
  pickers.tag2 = createFormPicker("tag2", "#ed_tag2_csel", {
    label: "二级标签", empty: "（空）", grouped: "tag2",
    onToggle: (v, on) => {
      const g = tag2GroupOf(v);
      if (!TAG2_GROUP_NAMES.includes(g)) return;
      if (on) {
        if (!pickers.tag1.selected().includes(g)) {
          pickers.tag1.setSelected(g, true); // 二级归属一级自动补齐，不覆盖其他已选一级
          AUTO_TAG1.add(g);
        }
        pickers.tag1.syncSel();
      } else if (AUTO_TAG1.has(g) && !pickers.tag2.selected().some(x => tag2GroupOf(x) === g)) {
        // 取消的是该组最后一条二级，且这一级本来就是二级自动带入的 → 同步回退
        pickers.tag1.setSelected(g, false);
        AUTO_TAG1.delete(g);
        pickers.tag1.syncSel();
      }
    }
  });
  function setTeamChip(v, on) {
    const b = $$("#ed_team_chips .opt-chip").find(x => x.dataset.team === v);
    if (!b) return;
    b.classList.toggle("on", !!on);
    b.setAttribute("aria-pressed", String(!!on));
  }
  pickers.vendor = createFormPicker("vendor", "#ed_vendor_csel", {
    label: "承制方", empty: "（空）", grouped: "vendor",
    onToggle: (v, on) => {
      if (!on) return;
      const g = vendorGroupOf(v);
      if (VENDOR_GROUP_NAMES.includes(g)) setTeamChip(g, true); // 承制方自动补齐归属，不覆盖其他已选
    }
  });

  // 依据清单渲染弹窗内的制作组 chip、承制方与标签选择器
  function renderFormOptions(teamVal, vendorVal, tag1Val, tag2Val) {
    const picked = new Set(splitTeam(teamVal));
    $("#ed_team_chips").innerHTML = optList("team").map(v =>
      `<button type="button" class="opt-chip ${picked.has(v) ? "on" : ""}" data-team="${esc(v)}" aria-pressed="${picked.has(v)}">${esc(v)}</button>`
    ).join("");
    const vn = splitMulti(vendorVal), t1 = splitMulti(normTag("tag1", tag1Val)), t2 = splitMulti(normTag("tag2", tag2Val));
    AUTO_TAG1.clear(); // 每次回填表单重置：云端已有的标签一律视为手动选中，不参与自动回退
    vn.forEach(v => addOption("vendor", v)); // 历史值自动纳入清单
    t1.forEach(v => addOption("tag1", v));
    t2.forEach(v => addOption("tag2", v));
    pickers.vendor.syncOptions();
    pickers.tag1.syncOptions();
    pickers.tag2.syncOptions();
    [...$("#ed_vendor").options].forEach(o => { o.selected = vn.includes(o.value); });
    [...$("#ed_tag1").options].forEach(o => { o.selected = t1.includes(o.value); });
    [...$("#ed_tag2").options].forEach(o => { o.selected = t2.includes(o.value); });
    pickers.vendor.syncSel();
    pickers.tag1.syncSel();
    pickers.tag2.syncSel();
  }
  function formTeam() {
    const picked = new Set($$("#ed_team_chips .opt-chip.on").map(b => b.dataset.team));
    return optList("team").filter(v => picked.has(v)).join(",");
  }
  function commitAdd(key, overrideVal) {
    const box = $("#ed_" + key + "_add");
    const v = addOption(key, overrideVal != null ? overrideVal : box?.querySelector("input")?.value);
    if (!v) { showToast("请输入有效的选项名称", "err"); box?.querySelector("input")?.focus(); return; }
    let seg = pickers[key].getSeg();
    const groupMap = key === "tag2" ? TAG2_GROUPS : key === "vendor" ? VENDOR_GROUPS : null;
    const mapKey = key === "tag2" ? "_tag2Group" : key === "vendor" ? "_vendorGroup" : null;
    let owner = seg;
    if (groupMap && mapKey) {
      // 承制方在「全部」分段下新增时，按已选归属推断，缺省归外部，保证一定可筛
      if (key === "vendor" && !groupMap[owner]) {
        const onTeam = $$("#ed_team_chips .opt-chip.on").map(b => b.dataset.team);
        owner = (onTeam.length === 1 && VENDOR_GROUP_NAMES.includes(onTeam[0])) ? onTeam[0] : "外部";
      }
      if (groupMap[owner]) {
        if (!groupMap[owner].includes(v)) groupMap[owner].push(v);
        if (key === "tag2") TAG2_OWNER.set(v, owner); else VENDOR_OWNER.set(v, owner);
        ADDED[mapKey] = ADDED[mapKey] || {};
        ADDED[mapKey][v] = owner;
        try { localStorage.setItem(OPT_KEY, JSON.stringify(ADDED)); } catch (e) {}
      }
    }
    if (box) box.hidden = true;
    pickers[key].syncOptions();
    pickers[key].setSelected(v, true); // 新建即选中，可继续多选
    pickers[key].syncSel();
    if (key === "tag2") {
      const g = TAG2_GROUP_NAMES.includes(owner) ? owner : tag2GroupOf(v);
      if (TAG2_GROUP_NAMES.includes(g)) {
        if (!pickers.tag1.selected().includes(g)) AUTO_TAG1.add(g); // 新建二级自动带入的一级，可随取消回退
        pickers.tag1.setSelected(g, true); pickers.tag1.syncSel();
      }
    } else if (key === "tag1") {
      AUTO_TAG1.delete(v); // 手动新建一级 = 手动锚定
    } else if (key === "vendor") {
      const g = VENDOR_GROUP_NAMES.includes(owner) ? owner : vendorGroupOf(v);
      if (VENDOR_GROUP_NAMES.includes(g)) setTeamChip(g, true);
      seg = g;
    }
    pickers[key].panel._resetSearch();
    if (seg) pickers[key].panel._setSeg(seg);
    buildFilters(); // 同步筛选下拉
    showToast(key === "vendor" ? `已新增承制方「${v}」· 归属${owner}` : "已新增选项「" + v + "」");
    const inp = pickers[key].panel.querySelector(".csel-search");
    if (inp) inp.focus();
    scheduleDraftSave();
  }

  // 上线日期：「待上线」即 launch 留空，与表格「上线时间待定」一致；此时左侧日期栏完全锁定
  function syncLaunchTbd(mode) {
    const btn = $("#ed_launch_tbd");
    const inp = $("#ed_launch");
    const field = inp.closest(".date-field");
    field.dataset.mode = (mode === "tbd" || mode === "date") ? mode : (inp.value ? "date" : "tbd");
    const tbd = field.dataset.mode === "tbd";
    btn.classList.toggle("on", tbd);
    btn.setAttribute("aria-pressed", String(tbd));
    btn.setAttribute("aria-label", tbd ? "关闭待上线状态，选择具体上线日期" : "设为待上线");
    btn.title = tbd ? "关闭待上线状态，选择具体上线日期" : "点击设为待上线";
    inp.disabled = tbd; // 禁用原生日期框：不聚焦、不输入、不弹日历
    field.classList.toggle("is-tbd", tbd);
  }
  $("#ed_launch_tbd").addEventListener("click", () => {
    const inp = $("#ed_launch");
    if ($("#ed_launch_tbd").classList.contains("on")) { // 右侧「×」：关闭待上线状态并唤出日期选择
      syncLaunchTbd("date");
      inp.focus();
      try { inp.showPicker?.(); } catch (e) {}
      scheduleDraftSave();
      return;
    }
    inp.value = "";
    syncLaunchTbd("tbd");
    scheduleDraftSave();
    showToast("已设为待上线");
  });
  $("#ed_launch").addEventListener("change", () => syncLaunchTbd());
  // 剧名上限 15 个字符（含标点），按 Unicode 码点计数，兼容粘贴/输入法
  $("#ed_alias").addEventListener("input", e => {
    const el = e.target, chars = [...el.value];
    if (chars.length > 15) { el.value = chars.slice(0, 15).join(""); scheduleDraftSave(); }
  });

  const syncPaywallPreview = () => {
    const box = $("#ed_paywall_preview");
    if (box) box.innerHTML = paywallHtml($("#ed_paywall").value);
  };
  $("#ed_paywall").addEventListener("input", syncPaywallPreview);

  function fillForm(x) {
    FIELDS.forEach(([dom, key]) => { if (key !== "vendor" && key !== "tag1" && key !== "tag2") $("#" + dom).value = x[key] || ""; });
    syncPaywallPreview();
    renderFormOptions(x.team, x.vendor, x.tag1, x.tag2);
    ["vendor", "tag1", "tag2"].forEach(k => { const box = $("#ed_" + k + "_add"); if (box) box.hidden = true; });
    syncLaunchTbd();
    $("#editTitle").textContent = x.id ? "编辑剧目" : "新增剧目";
    $("#ed_delete").style.display = x.id ? "" : "none";
    $("#ed_alias").readOnly = false; // 编辑时允许修改剧名
  }
  /* ---------- 草稿：按剧目存本机，中途退出自动保留，重新打开自动恢复 ---------- */
  const draftBar = $("#edDraftBar");
  let draftBase = null;      // 打开弹窗时的原始（云端/本地）数据
  let draftTimer = null;
  let draftLoading = false;  // 回填表单期间不触发保存

  function collectForm() {
    const payload = {};
    FIELDS.forEach(([dom, key]) => {
      const el = $("#" + dom);
      const v = (key === "vendor" || key === "tag1" || key === "tag2")
        ? [...el.selectedOptions].map(o => o.value).filter(Boolean).join(",")
        : el.value.trim();
      payload[key] = (key === "alias") ? [...v].slice(0, 15).join("") : (v === "" ? null : v);
    });
    payload.team = formTeam() || null;
    return payload;
  }
  function baselineOf(x) {
    const o = {};
    FIELDS.forEach(([, k]) => { o[k] = x[k] == null ? "" : String(x[k]); });
    o.team = x.team == null ? "" : String(x.team);
    return o;
  }
  // 多值字段按集合比较，避免下拉按清单重排顺序后误判为「有改动」
  const MULTI_KEYS = new Set(["team", "vendor", "tag1", "tag2"]);
  function samePayload(a, b) {
    return FIELDS.every(([, k]) => {
      const av = a[k] || "", bv = b[k] || "";
      if (MULTI_KEYS.has(k)) return splitMulti(av).sort().join("|") === splitMulti(bv).sort().join("|");
      return av === bv;
    }) && splitMulti(a.team || "").sort().join("|") === splitMulti(b.team || "").sort().join("|");
  }
  function clearDraft(id) {
    const key = draftKey(id);
    if (!DRAFTS[key]) return;
    delete DRAFTS[key];
    persistDrafts();
    render();
  }
  function saveDraftNow() {
    if (draftLoading || !mask.classList.contains("open") || !draftBase) return false;
    const cur = collectForm();
    const key = draftKey(editingId);
    if (samePayload(cur, draftBase)) {
      if (DRAFTS[key]) { delete DRAFTS[key]; persistDrafts(); render(); }
      return false;
    }
    const prev = DRAFTS[key];
    if (prev && prev.data && samePayload(prev.data, cur)) return true;
    DRAFTS[key] = { data: cur, savedAt: Date.now() };
    persistDrafts();
    render();
    return true;
  }
  function scheduleDraftSave() {
    if (draftLoading) return;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraftNow, 350);
  }
  function showDraftBar(savedAt) {
    const d = new Date(savedAt || Date.now());
    const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    $("#edDraftMsg").textContent = `已恢复 ${hhmm} 未完成的草稿`;
    draftBar.hidden = false;
  }

  function openForm(x) {
    if (!IS_ADMIN) { showToast("仅管理员可编辑", "err"); return; }
    editingId = x.id || null;
    draftBase = baselineOf(x);
    draftLoading = true;
    fillForm(x);
    draftLoading = false;
    draftBar.hidden = true;
    const d = DRAFTS[draftKey(editingId)];
    if (d && d.data && !samePayload(d.data, draftBase)) {
      draftLoading = true;
      fillForm({ ...d.data, id: editingId });
      draftLoading = false;
      showDraftBar(d.savedAt);
    } else if (d) {
      clearDraft(editingId);
    }
    mask.classList.add("open");
    mask.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    setTimeout(() => $("#ed_alias").focus(), 120);
  }
  function closeForm(opts) {
    const saved = opts?.saveDraft === false ? false : saveDraftNow();
    clearTimeout(draftTimer);
    draftBar.hidden = true;
    mask.classList.remove("open");
    mask.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
    if (saved) showToast("已保存草稿，下次打开自动恢复");
  }
  $("#edDraftDrop").addEventListener("click", () => {
    clearDraft(editingId);
    const row = editingId ? LIB.find(r => String(r.id) === String(editingId)) : {};
    draftLoading = true;
    fillForm(row || {});
    draftLoading = false;
    draftBar.hidden = true;
    showToast("已放弃草稿，恢复为云端内容");
  });
  function showToast(msg, kind) {
    let t = $("#toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
    t.textContent = msg;
    t.className = "toast show " + (kind || "");
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  $("#f_add").addEventListener("click", () => { if (!IS_ADMIN) { showToast("仅管理员可新增", "err"); return; } openForm({}); });
  $("#editClose").addEventListener("click", () => closeForm());
  $("#ed_cancel").addEventListener("click", () => closeForm());
  mask.addEventListener("click", e => { if (e.target === mask) closeForm(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && mask.classList.contains("open")) closeForm(); });
  $("#editForm").addEventListener("input", scheduleDraftSave);
  $("#editForm").addEventListener("change", scheduleDraftSave);
  $("#ed_team_chips").addEventListener("click", scheduleDraftSave);
  window.addEventListener("pagehide", () => { clearTimeout(draftTimer); saveDraftNow(); });

  // 选项选择器事件
  $("#ed_team_chips").addEventListener("click", e => {
    const b = e.target.closest(".opt-chip");
    if (!b) return;
    const on = !b.classList.contains("on");
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });
  $$("[data-open-add]").forEach(b => b.addEventListener("click", e => {
    const k = b.dataset.openAdd;
    if (pickers[k]) { e.stopPropagation(); pickers[k].open(); } // 承制方 / 一级 / 二级统一走检索选择
  }));
  // 表格内的编辑 / 删除按钮（事件委托）
  $("#libTbl").addEventListener("click", async e => {
    const btn = e.target.closest(".row-act");
    if (!btn) return;
    if (!IS_ADMIN) { showToast("仅管理员可编辑", "err"); return; }
    const id = btn.dataset.id;
    const row = LIB.find(x => String(x.id) === String(id));
    if (!row) return;
    if (btn.dataset.act === "edit") { openForm(row); return; }
    if (btn.dataset.act === "del") {
      if (!confirm(`确定删除「${row.alias}」？此操作不可恢复。`)) return;
      if (!cloud) { showToast("离线模式无法删除", "err"); return; }
      try {
        const { error } = await cloud.database.from("dramas").delete().eq("id", id);
        if (error) throw error;
        showToast("已删除"); clearDraft(id); closeForm({ saveDraft: false }); await loadFromCloud();
      } catch (err) { showToast("删除失败：" + (err.message || "请重试"), "err"); }
    }
  });

  $("#editForm").addEventListener("submit", async e => {
    e.preventDefault();
    if (!IS_ADMIN) { showToast("仅管理员可保存", "err"); return; }
    if (!cloud) { showToast("离线模式无法保存，请在已发布页面填写", "err"); return; }
    const payload = collectForm();
    if (!payload.alias) { showToast("剧名不能为空", "err"); return; }
    const btn = $("#ed_save");
    btn.disabled = true; btn.textContent = "保存中…";
    try {
      const db = cloud.database.from("dramas");
      if (editingId) {
        const { error } = await db.update(payload).eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await db.insert(payload);
        if (error) throw error;
      }
      showToast(editingId ? "已保存到云端" : "已新增到云端");
      clearDraft(editingId);
      closeForm({ saveDraft: false });
      await loadFromCloud();
    } catch (err) {
      showToast("保存失败：" + (err.message || "请重试"), "err");
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<svg class="icon"><use href="#i-check"/></svg>保存到云端';
    }
  });

  $("#ed_delete").addEventListener("click", async () => {
    if (!IS_ADMIN) { showToast("仅管理员可删除", "err"); return; }
    if (!editingId) return;
    const row = LIB.find(x => String(x.id) === String(editingId));
    if (!confirm(`确定删除「${row ? row.alias : "该剧"}」？此操作不可恢复。`)) return;
    if (!cloud) { showToast("离线模式无法删除", "err"); return; }
    try {
      const { error } = await cloud.database.from("dramas").delete().eq("id", editingId);
      if (error) throw error;
      showToast("已删除"); clearDraft(editingId); closeForm({ saveDraft: false }); await loadFromCloud();
    } catch (err) { showToast("删除失败：" + (err.message || "请重试"), "err"); }
  });

  // 重建筛选下拉（云端数据变化后）
  function buildFilters() {
    [["f_team", "team"], ["f_vendor", "vendor"], ["f_channel", "channel"], ["f_tag1", "tag1"], ["f_tag2", "tag2"]].forEach(([id, key]) => {
      const sel = $("#" + id);
      const wrap = sel.closest(".csel");
      const grouped = wrap.dataset.grouped === key ? key : "";
      const values = ["", ...(grouped ? optWithDataOrdered(key) : optWithData(key))];
      values.forEach(v => { if (![...sel.options].some(o => o.value === v)) { const o = document.createElement("option"); o.value = v; o.textContent = v || "全部"; sel.appendChild(o); } });
      const panel = wrap.querySelector(".csel-panel");
      const vEl = wrap.querySelector(".csel-v");
      panel.dataset.key = key;
      panel.dataset.empty = wrap.dataset.empty || "全部";
      panel.innerHTML = cselPanelHtml(values, wrap.dataset.label || "选项", grouped, panel.dataset.empty, grouped === "vendor" || grouped === "tag2");
      bindCselSearch(panel, grouped);
      if (sel.value && !values.includes(sel.value)) { sel.value = ""; vEl.textContent = "全部"; }
    });
  }

  // 编辑弹窗关闭浏览器历史自动填充（不保留「快速填写」建议下拉）
  document.querySelectorAll("#editForm input").forEach(inp => { inp.autocomplete = "off"; });

  // 管理员解锁：专属链接 ?admin=口令 校验一次后保存在本机；其他人打开普通链接即为只读
  async function initAdmin() {
    const q = new URLSearchParams(location.search);
    const fromUrl = q.get("admin") || "";
    let token = fromUrl;
    if (fromUrl) {
      q.delete("admin");
      history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
    } else {
      try { token = localStorage.getItem(ADMIN_KEY) || ""; } catch {}
    }
    if (!token) return;
    let ok = false;
    if (CLOUD_ORIGIN === location.origin) {
      try {
        const r = await fetch("/.cloud/__admin_check", {
          headers: { "x-admin-token": token }, cache: "no-store"
        });
        ok = r.ok && !!(await r.json()).ok;
      } catch {}
    } else {
      ok = true; // 本地预览 / 分享域名不走 Pages 代理，令牌仅用于本机解锁
    }
    if (ok) {
      IS_ADMIN = true;
      ADMIN_TOKEN = token;
      document.body.classList.add("admin-on");
      try { localStorage.setItem(ADMIN_KEY, token); } catch {}
    } else {
      try { localStorage.removeItem(ADMIN_KEY); } catch {}
      if (fromUrl) showToast("管理员口令无效，已以只读模式打开", "err");
    }
  }

  (async () => {
    await initAdmin();
    drawMonths();
    render();
    loadFromCloud();
  })();
})();
