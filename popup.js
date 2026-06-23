// JobFlow popup — capture a JD and POST it to the local engine (127.0.0.1).
// The Anthropic key lives in the Python engine, never here.

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function getPort() {
  const { port } = await chrome.storage.local.get("port");
  return port || 8765;
}
async function setPort(p) {
  await chrome.storage.local.set({ port: p });
}
function base() {
  return `http://127.0.0.1:${$("port").value || 8765}`;
}

function setServer(up, msg) {
  $("dot").style.background = up ? "#16a34a" : "#dc2626";
  $("server").textContent = msg;
}
function status(msg, cls = "") {
  $("status").className = cls;
  $("status").textContent = msg;
}

async function health() {
  try {
    const r = await fetch(`${base()}/health`, { method: "GET" });
    const d = await r.json();
    setServer(!!d.ok, d.ok ? "local engine running" : "engine responded with error");
  } catch {
    setServer(false, "engine not running — start it (see below)");
  }
}

// Injected into the active tab to extract the job description text.
function grabJD() {
  const sel = window.getSelection && String(window.getSelection() || "");
  if (sel && sel.trim().length > 120) return sel.trim();
  const sels = ["#job-details", ".jobs-description", ".show-more-less-html", "[role=main]", "main", "article"];
  let best = "";
  for (const q of sels) {
    const el = document.querySelector(q);
    const t = el && el.innerText ? el.innerText : "";
    if (t.length > best.length) best = t;
  }
  const body = (document.body && document.body.innerText) || "";
  return (best.length > 200 ? best : body).trim();
}

async function postGenerate(jd) {
  if (!jd || jd.trim().length < 80) throw new Error("Job description looks too short.");
  const r = await fetch(`${base()}/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jd }),
  });
  const d = await r.json();
  if (!d.ok) throw new Error(d.error || "engine error");
  return d;
}

function showResult(d) {
  const el = $("result");
  el.style.display = "block";
  el.innerHTML =
    `<b>${esc(d.company || "?")}</b> — ${esc(d.role || "?")}<br>` +
    `Variant: ${esc(d.variant)}${d.reused_prior ? " (reused a similar past resume)" : ""}<br>` +
    `Saved to:<br><code>${esc(d.folder)}</code><br>` +
    `Open <code>resume.pdf</code> there (1 page), review, then apply.`;
}

async function run(getJd, btn) {
  const buttons = [$("gen"), $("genPaste")];
  buttons.forEach((b) => (b.disabled = true));
  try {
    status("Reading job description…");
    const jd = await getJd();
    status("Generating tailored 1-page resume… (this takes ~20–40s)");
    const d = await postGenerate(jd);
    status("Done.", "ok");
    showResult(d);
  } catch (e) {
    status("Error: " + e.message, "err");
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

$("gen").addEventListener("click", () =>
  run(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) throw new Error("No active tab.");
    const out = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: grabJD });
    const text = out && out[0] && out[0].result;
    if (!text) throw new Error("Could not read the page — select the JD text or paste it below.");
    return text;
  })
);

$("genPaste").addEventListener("click", () => run(async () => $("jd").value));

$("port").addEventListener("change", async () => {
  await setPort(parseInt($("port").value, 10) || 8765);
  health();
});

(async function init() {
  $("port").value = await getPort();
  health();
})();
