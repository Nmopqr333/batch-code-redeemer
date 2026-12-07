const S = browser.storage.local;
const $ = (id) => document.getElementById(id);
const DEFAULT_SETTINGS = { delay: 5, inputSel: "", buttonSel: "" };

async function state() {
  const s = await S.get(null);
  return {
    queue: [], running: false, paused: null, current: null, results: [],
    ...s,
    settings: { ...DEFAULT_SETTINGS, ...(s.settings || {}) },
  };
}

function readSettings() {
  return {
    delay: Math.max(1, Number($("delay").value) || 5),
    inputSel: $("inputSel").value.trim(),
    buttonSel: $("buttonSel").value.trim(),
  };
}

async function render() {
  const s = await state();
  const remaining = s.queue.length + (s.current ? 1 : 0);
  const count = { success: 0, already: 0, invalid: 0, unknown: 0 };
  for (const r of s.results) count[r.status] = (count[r.status] || 0) + 1;
  for (const k of Object.keys(count)) { const el = $("c-" + k); if (el) el.textContent = count[k]; }

  const done = s.results.length;
  const total = done + remaining;
  $("fill").style.width = total ? `${Math.round((done / total) * 100)}%` : "0%";

  const st = $("status");
  st.className = s.paused ? "paused" : "";
  if (s.paused) st.textContent = `Paused · ${remaining} left. ${s.paused}`;
  else if (s.running) st.textContent = `In progress · ${done}/${total}` + (s.current ? ` · ${s.current.code}` : "");
  else if (done) st.textContent = `Complete · ${done} code(s) processed` + (remaining ? ` · ${remaining} not tried` : "");
  else st.textContent = "Standing by";

  $("start").disabled = s.running;
  $("pause").disabled = !s.running || !!s.paused;
  $("resume").disabled = !s.running || !s.paused;
  $("stop").disabled = !s.running;

  const box = $("results");
  box.textContent = "";
  if (!done) {
    const e = document.createElement("div"); e.className = "empty"; e.textContent = "No codes processed yet";
    box.append(e);
  }
  const labels = { success: "Redeemed", already: "Used", invalid: "Invalid", unknown: "Unclear" };
  for (const r of [...s.results].reverse()) {
    const row = document.createElement("div"); row.className = "res";
    const code = document.createElement("div"); code.className = "code"; code.textContent = r.code;
    const tag = document.createElement("div"); tag.className = "tag " + r.status; tag.textContent = labels[r.status] || r.status;
    const msg = document.createElement("div"); msg.className = "msg"; msg.textContent = r.msg;
    row.append(code, tag);
    if (r.msg) row.append(msg);
    box.append(row);
  }
}

function parseCodes(text) {
  // Rejoin codes broken across lines after a dash ("7X5K-\nL4FLE-4EZK").
  const raw = text.replace(/-\s+/g, "-");
  // Pull out codes shaped like 07KV-FSLFJ-GETD; if none match, one code per line/space.
  const shaped = raw.match(/\b[A-Z0-9]{3,6}(?:-[A-Z0-9]{3,6}){2,3}\b/gi);
  const list = shaped || raw.split(/[\s,;]+/);
  return [...new Set(list.map((c) => c.trim().toUpperCase()).filter(Boolean))];
}

function showParsed() {
  const n = parseCodes($("codes").value).length;
  $("parsed").textContent = n ? `${n} detected` : "";
}
// The popup closes (and forgets its text box) whenever you click away,
// so keep what's typed/pasted in storage and put it back on reopen.
$("codes").addEventListener("input", () => {
  showParsed();
  S.set({ draft: $("codes").value });
});

async function init() {
  const s = await state();
  if (browser.runtime && browser.runtime.getManifest) $("ver").textContent = "v" + browser.runtime.getManifest().version;
  $("delay").value = s.settings.delay;
  $("inputSel").value = s.settings.inputSel;
  $("buttonSel").value = s.settings.buttonSel;
  // Restore what you'd pasted; otherwise, when stopped, show codes that weren't tried.
  if (s.draft) $("codes").value = s.draft;
  else if (!s.running && s.queue.length) $("codes").value = s.queue.join("\n");
  showParsed();
  render();
}

$("start").onclick = async () => {
  const codes = parseCodes($("codes").value);
  if (!codes.length) { $("status").textContent = "Paste at least one code."; return; }
  // The codes are now in the queue, so empty the box (and its saved copy).
  $("codes").value = "";
  showParsed();
  await S.set({
    queue: codes, current: null, paused: null, redeemUrl: null,
    settings: readSettings(), running: true, draft: "",
  });
};
$("pause").onclick = () => S.set({ paused: "Paused by you. Press Resume to continue." });
$("resume").onclick = async () => { await S.set({ settings: readSettings() }); await S.set({ paused: null }); };
$("stop").onclick = async () => {
  const s = await state();
  // A code that was mid-submit goes back to the list (check the account if unsure).
  const queue = s.current ? [s.current.code, ...s.queue] : s.queue;
  await S.set({ running: false, paused: null, current: null, queue, draft: queue.join("\n") });
  $("codes").value = queue.join("\n");
  showParsed();
};
$("copy").onclick = async () => {
  const s = await state();
  const text = s.results.map((r) => `${r.code}\t${r.status}\t${r.msg}`).join("\n");
  await navigator.clipboard.writeText(text);
  $("copy").textContent = "Copied";
  setTimeout(() => ($("copy").textContent = "Copy"), 1200);
};
$("clear").onclick = () => S.set({ results: [] });
for (const id of ["delay", "inputSel", "buttonSel"]) $(id).onchange = () => S.set({ settings: readSettings() });

browser.storage.onChanged.addListener(render);
init();
