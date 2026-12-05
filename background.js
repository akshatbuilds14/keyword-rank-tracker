let job = null, tabId = null, busy = false, paused = false;
const send = m => chrome.runtime.sendMessage(m).catch(() => {});

async function restore() {
  if (job) return;
  const s = await chrome.storage.local.get(["krtJob", "krtTabId", "krtPaused"]);
  job = s.krtJob || null;
  tabId = s.krtTabId ?? null;
  paused = !!s.krtPaused;
}

async function persist() {
  if (job) await chrome.storage.local.set({ krtJob: job, krtTabId: tabId, krtPaused: paused });
}

function host(v) {
  try {
    let raw = String(v || "").trim();
    if (!raw) return "";
    if (!/^https?:\/\//i.test(raw)) {
      raw = "https://" + raw;
    }
    const u = new URL(raw);
    return u.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function validateSearchTemplate(value) {
  if (typeof value !== "string" || !value.includes("{keyword}") || !value.includes("{start}")) {
    return "Template must contain {keyword} and {start}.";
  }
  try {
    const sample = value.replaceAll("{keyword}", "keyword-test").replaceAll("{start}", "0");
    const u = new URL(sample);
    if (u.protocol !== "https:" || !["google.com", "www.google.com"].includes(u.hostname.toLowerCase()) || u.pathname !== "/search") {
      return "Use an HTTPS Google search URL ending in /search.";
    }
    if (!u.searchParams.get("q")?.includes("keyword-test") || !u.searchParams.has("start")) {
      return "The {keyword} placeholder must be in the q parameter and {start} must be in the start parameter.";
    }
    return "";
  } catch {
    return "Enter a valid Google search URL template.";
  }
}

function makeUrl(k, p) {
  return job.template.replaceAll("{keyword}", encodeURIComponent(k)).replaceAll("{start}", String(p * 10));
}

// Preserve strict 3-column CSV: S. No., Keyword, Rank
function makeCsv(rows) {
  const data = [
    ["S. No.", "Keyword", "Rank"],
    ...rows.map((r, i) => [i + 1, r.keyword, r.rank == null ? "NF" : r.rank])
  ];
  return data.map(row => row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
}

async function downloadCsv(name) {
  if (!job) return;
  const data = "data:text/csv;charset=utf-8," + encodeURIComponent(makeCsv([...job.ranked]));
  try {
    await chrome.downloads.download({ url: data, filename: name, saveAs: false, conflictAction: "uniquify" });
  } catch {
    send({ type: "ERROR", text: "CSV download failed. Use Download CSV in the popup." });
  }
}

chrome.runtime.onMessage.addListener((m, s, r) => {
  if (m.type === "START") { start(m).then(() => s && r({ ok: true })); return true; }
  if (m.type === "RESUME") resume();
  if (m.type === "STOP") pause();
  if (m.type === "GET_STATE") { restore().then(() => r({ job, paused })); return true; }
  if (m.type === "DOWNLOAD_CSV") restore().then(() => downloadCsv("keyword-rankings.csv"));
});

async function start(m) {
  const d = host(m.domain);
  const templateError = validateSearchTemplate(m.template);
  const keywords = Array.isArray(m.keywords)
    ? [...new Set(m.keywords.map(x => String(x).trim()).filter(Boolean))]
    : [];
  if (!d) { send({ type: "ERROR", text: "Enter a valid website domain." }); return; }
  if (!keywords.length) { send({ type: "ERROR", text: "Enter at least one keyword." }); return; }
  if (templateError) { send({ type: "ERROR", text: templateError }); return; }
  if (tabId != null) {
    try { await chrome.tabs.remove(tabId); } catch {}
  }
  job = {
    domain: d,
    keywords,
    template: m.template,
    index: 0,
    page: 0,
    current: keywords[0],
    ranked: [],
    diagnostics: [],
    checkpoint: { index: 0, page: 0, keyword: keywords[0], diagnostics: [] }
  };
  paused = false;
  busy = false;
  try {
    const t = await chrome.tabs.create({ url: "about:blank", active: false });
    tabId = t.id;
    await persist();
    await navigate();
  } catch {
    job = null;
    tabId = null;
    paused = false;
    await chrome.storage.local.remove(["krtJob", "krtTabId", "krtPaused"]);
    send({ type: "ERROR", text: "Could not start the search tab. Check Chrome tab permissions and try again." });
  }
}

async function navigate() {
  if (!job || paused) return;
  const c = job.checkpoint;
  job.index = c.index;
  job.page = c.page;
  job.current = c.keyword;
  job.diagnostics = c.diagnostics || [];
  if (job.index >= job.keywords.length) {
    await downloadCsv("keyword-rankings-complete.csv");
    send({ type: "RESULT", results: job.ranked });
    send({ type: "DONE", text: `All ${job.keywords.length} keywords checked. Final CSV downloaded with rank or NF for every keyword.` });
    if (tabId) chrome.tabs.remove(tabId).catch(() => {});
    job = null;
    tabId = null;
    paused = false;
    await chrome.storage.local.remove(["krtJob", "krtTabId", "krtPaused"]);
    return;
  }
  await persist();
  send({ type: "PROGRESS", text: `Keyword ${job.index + 1}/${job.keywords.length}: ${job.current} — Google page ${job.page + 1}/10` });
  try {
    await chrome.tabs.update(tabId, { url: makeUrl(job.current, job.page) });
  } catch {
    paused = true;
    await persist();
    send({ type: "ERROR", text: "The search tab is unavailable. Your progress is saved; close/reopen the popup and try Resume." });
  }
}

async function pause() {
  await restore();
  if (!job) return;
  paused = true;
  await persist();
  await downloadCsv("keyword-rankings-partial.csv");
  send({ type: "PAUSED", text: "Paused. Completed keyword rows exported; current keyword/page diagnostics are saved for resume." });
}

chrome.tabs.onUpdated.addListener(async (id, info) => {
  await restore();
  if (!job || paused || id !== tabId || info.status !== "complete" || busy) return;
  busy = true;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
  } catch {
    busy = false;
    send({ type: "ERROR", text: "Could not inspect search results. Saved checkpoint is retained." });
  }
});

chrome.runtime.onMessage.addListener(async (m, s) => {
  await restore();
  if (!job || s.tab?.id !== tabId) return;

  if (m.type === "HUMAN_CHECK") {
    busy = false;
    paused = true;
    job.checkpoint = { index: job.index, page: job.page, keyword: job.current, diagnostics: job.diagnostics || [] };
    await persist();
    chrome.tabs.update(tabId, { active: true }).catch(() => {});
    await downloadCsv("keyword-rankings-partial.csv");
    send({ type: "RESULT", results: job.ranked });
    send({ type: "CAPTCHA", text: `Verification interrupted keyword ${job.index + 1}: “${job.current}”, page ${job.page + 1}. Solve it, then Resume retries this exact page. Completed keywords are not repeated. Partial CSV saved.` });
    return;
  }

  if (m.type !== "SCRAPED" || paused) return;
  busy = false;
  const links = m.links || [];
  const pageListings = m.diagnostics?.listings || [];

  job.diagnostics = job.diagnostics || [];
  job.diagnostics.push({
    page: job.page + 1,
    organicResults: links.length,
    headingCandidates: m.diagnostics?.headingCandidates ?? null,
    listings: pageListings
  });

  const foundIndex = links.findIndex(x => {
    const h = host(x.url);
    return h === job.domain || h.endsWith("." + job.domain);
  });

  if (foundIndex >= 0) {
    // Offset-based ranking formula: rank = (page * 10) + positionWithinPage + 1
    const positionWithinPage = links[foundIndex].positionWithinPage ?? foundIndex;
    const rank = (job.page * 10) + positionWithinPage + 1;

    job.ranked.push({
      keyword: job.current,
      rank,
      score: Math.round(100 / rank),
      url: links[foundIndex].url,
      pageFound: job.page + 1,
      diagnostics: job.diagnostics
    });
    job.index++;
    job.page = 0;
    job.diagnostics = [];
    job.checkpoint = { index: job.index, page: 0, keyword: job.keywords[job.index] || "", diagnostics: [] };
  } else if (job.page < 9) {
    job.page++;
    job.checkpoint = { index: job.index, page: job.page, keyword: job.current, diagnostics: job.diagnostics };
  } else {
    job.ranked.push({
      keyword: job.current,
      rank: null,
      score: 0,
      url: "",
      pageFound: null,
      diagnostics: job.diagnostics
    });
    job.index++;
    job.page = 0;
    job.diagnostics = [];
    job.checkpoint = { index: job.index, page: 0, keyword: job.keywords[job.index] || "", diagnostics: [] };
  }

  await persist();
  send({ type: "RESULT", results: job.ranked });
  navigate();
});

async function resume() {
  await restore();
  if (!job) { send({ type: "ERROR", text: "No saved session available." }); return; }
  const c = job.checkpoint;
  job.index = c.index;
  job.page = c.page;
  job.current = c.keyword;
  job.diagnostics = c.diagnostics || [];
  paused = false;
  busy = false;
  try {
    if (tabId == null) throw new Error("Missing tab");
    await chrome.tabs.get(tabId);
  } catch {
    const t = await chrome.tabs.create({ url: "about:blank", active: false });
    tabId = t.id;
  }
  await persist();
  send({ type: "PROGRESS", text: `Retrying keyword ${job.index + 1}: ${job.current} — page ${job.page + 1}. Completed keywords are skipped.` });
  await navigate();
}
