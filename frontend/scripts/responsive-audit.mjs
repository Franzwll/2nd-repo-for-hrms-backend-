// Responsive audit: screenshots + page-overflow detection per role/module/width.
// Drives system Chrome via CDP (no puppeteer install needed).
// Usage: npm run dev (separate terminal), then: node scripts/responsive-audit.mjs [baseURL] [outDirSuffix]
// Env: CHROME_PATH to override browser exe. Optional 2nd arg limits pages: "role:page,page" e.g. "admin:ess,settings"
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const base = (process.argv[2] || "http://localhost:5173").replace(/\/$/, "");
const filterArg = process.argv[3] || "";
const PORT = 9333;
const scriptDir = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(scriptDir, "../../docs/responsive-audit/shots");
mkdirSync(outDir, { recursive: true });

const WIDTHS = [375, 768, 1024, 1440];
const PAGES = {
  superadmin: ["", "applicants", "recruitment", "onboarding", "org-chart", "dept-pos", "employees", "ess", "users", "audit", "settings", "profile"],
  admin: ["", "applicants", "recruitment", "onboarding", "org-chart", "dept-pos", "employees", "ess", "my-ess", "settings", "profile"],
  employee: ["", "ess", "onboarding", "settings", "profile", "my-requests"],
};
if (filterArg) {
  const [r, ps] = filterArg.split(":");
  for (const k of Object.keys(PAGES)) if (k !== r) delete PAGES[k];
  if (PAGES[r]) PAGES[r] = ps.split(",").map((s) => (s === "dashboard" ? "" : s));
}

function fakeUser(role) {
  const names = { superadmin: "Super Admin", admin: "Admin", employee: "Employee" };
  return {
    system_user_id: 1, username: "audit", email: "audit@example.com",
    full_name: `Audit ${names[role]} With A Fairly Long Name`,
    department_name: "Operations Department", employee_id: 1,
    status: "Active", role_id: role === "employee" ? 3 : role === "admin" ? 2 : 1,
    role: names[role], permissions: {}, last_login_at: null,
  };
}

const chromeExe =
  process.env.CHROME_PATH ||
  [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].find((p) => existsSync(p));
if (!chromeExe) throw new Error("No Chrome/Edge found; set CHROME_PATH");

const profileDir = resolve(outDir, `../.chrome-profile-${process.pid}`);
const chrome = spawn(chromeExe, [
  "--headless=new", "--disable-gpu", "--no-sandbox",
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`,
  "--window-size=1440,900", "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function wsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) return (await r.json()).webSocketDebuggerUrl;
    } catch {}
    await sleep(500);
  }
  throw new Error("Chrome CDP did not come up");
}

const ws = new WebSocket(await wsUrl());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0;
const pending = new Map();
const listeners = new Map(); // "sessionId|method" -> [resolve]
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) rej(new Error(JSON.stringify(msg.error))); else res(msg.result);
  } else if (msg.method) {
    const key = `${msg.sessionId || ""}|${msg.method}`;
    (listeners.get(key) || []).forEach((fn) => fn(msg.params));
    listeners.set(key, []);
  }
};
function send(method, params = {}, sessionId) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  return new Promise((res, rej) => pending.set(id, { res, rej }));
}
function onceEvent(sessionId, method, timeoutMs) {
  return new Promise((resolve) => {
    const key = `${sessionId}|${method}`;
    listeners.set(key, [...(listeners.get(key) || []), resolve]);
    setTimeout(() => resolve(null), timeoutMs);
  });
}

async function evalJs(sessionId, expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (r.exceptionDetails)
    throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text || "evaluate failed").slice(0, 300));
  return r.result.value;
}

async function newTab() {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  await send("Runtime.enable", {}, sessionId);
  return { targetId, sessionId };
}

async function gotoPage(sessionId, url) {
  const loaded = onceEvent(sessionId, "Page.loadEventFired", 20000);
  await send("Page.navigate", { url }, sessionId);
  await loaded;
  // Vite dev compiles modules lazily on first hit and the app shows a ~1.35s
  // preloader; wait until it unmounts so layout/screenshots are post-hydration.
  for (let i = 0; i < 50; i++) {
    try {
      const gone = await evalJs(sessionId, `!document.body || !document.body.innerText.includes("PREPARING YOUR WORKSPACE")`);
      if (gone) break;
    } catch {}
    await sleep(500);
  }
  await sleep(400); // settle data-fetch skeletons/API failures
}

const OVERFLOW_JS = `(() => {
  const iw = window.innerWidth;
  const wide = [];
  document.querySelectorAll("body *").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.right > iw + 1 && r.width > 0) wide.push(el.tagName.toLowerCase() + "." + String(el.className).slice(0, 60) + " right=" + Math.round(r.right));
  });
  return {
    pageOverflow: document.documentElement.scrollWidth > iw + 1,
    scrollWidth: document.documentElement.scrollWidth, innerWidth: iw,
    bodyTextLen: document.body.innerText.length,
    topWide: wide.slice(0, 6),
  };
})()`;

const results = [];
try {
  for (const [role, pages] of Object.entries(PAGES)) {
    const { targetId, sessionId } = await newTab();
    try {
      // seed auth once per role on the app origin (localStorage persists across navigations)
      await gotoPage(sessionId, base + "/");
      await evalJs(sessionId, `(() => {
        localStorage.setItem("oxford_hrms_token", "audit-token");
        localStorage.setItem("oxford_hrms_user", ${JSON.stringify(JSON.stringify(fakeUser(role)))});
        localStorage.setItem("oxford_hrms_login_at", String(Date.now()));
        localStorage.setItem("oxford_hrms_last_activity", String(Date.now()));
        return location.href;
      })()`);
      for (const page of pages) {
        const path = `/${role}${page ? `/${page}` : ""}`;
        for (const width of WIDTHS) {
          let rec = { role, page: page || "dashboard", path, width, status: "ok" };
          try {
            await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 }, sessionId);
            await gotoPage(sessionId, base + path);
            rec.finalUrl = await evalJs(sessionId, "location.href");
            Object.assign(rec, await evalJs(sessionId, OVERFLOW_JS));
            let finalPath = "";
            try { finalPath = new URL(rec.finalUrl).pathname; } catch {}
            rec.reached = finalPath === path || finalPath === path + "/";
            if (!rec.reached) rec.status = "unreachable-redirect";
            else if (rec.bodyTextLen < 80) rec.status = "blank-or-redirect";
            const shot = await send("Page.captureScreenshot", { format: "png" }, sessionId);
            writeFileSync(resolve(outDir, `${role}-${page || "dashboard"}-${width}.png`), Buffer.from(shot.data, "base64"));
          } catch (e) {
            rec.status = `error: ${e.message}`;
          }
          results.push(rec);
          writeFileSync(resolve(outDir, "../report-partial.json"), JSON.stringify(results, null, 2));
          console.log(`${rec.status === "ok" ? (rec.pageOverflow ? "OVERFLOW" : "ok      ") : rec.status} ${role}/${rec.page} @${width} textLen=${rec.bodyTextLen ?? "-"} sw=${rec.scrollWidth ?? "-"}`);
          await sleep(300);
        }
      }
    } finally {
      await send("Target.closeTarget", { targetId }).catch(() => {});
    }
  }
} finally {
  ws.close();
  chrome.kill();
}
const stamp = filterArg ? "report-partial.json" : "report.json";
writeFileSync(resolve(outDir, "../" + stamp), JSON.stringify(results, null, 2));
const bad = results.filter((r) => r.pageOverflow || r.status !== "ok");
console.log(`\nTOTAL ${results.length} | problems ${bad.length} | -> docs/responsive-audit/${stamp}`);
