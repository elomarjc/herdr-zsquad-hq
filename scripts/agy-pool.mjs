#!/usr/bin/env node
/**
 * agy-pool: Coordinate multiple already-signed-in Antigravity CLI tabs in Herdr
 * using ONLY official `hc` + `agy` commands (no credential/keyring manipulation).
 *
 * Model policy:
 *   - Default:        Gemini Helium (High)       (gemini-helium-high)
 *   - Step-up:        Gemini Neon (Medium/High)  (gemini-4-neon-medium / gemini-4-neon-high)
 *   - Claude fallback: Claude Sonnet 5.5 (Medium) (claude-sonnet-5-5-medium)
 *   - Account order:  account1 -> account1c -> account3
 *
 * Usage:
 *   agy-pool status [--refresh]
 *   agy-pool best
 *   agy-pool model <terminal> <helium|neon-medium|neon-high|sonnet-medium|model-id>
 *   agy-pool handoff <fromTerminal> [--to <targetTerminal>] [--task "<note>"] [--step-up] [--dry-run]
 *   agy-pool watch [--interval 30] [--auto-handoff]
 */

import fs from "node:fs";
import path from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const HC = "{{USER_HOME_ESC}}\\AppData\\Local\\Programs\\herdr-core\\herdr-core.exe";
const HERDR_APP = "{{USER_HOME_ESC}}\\AppData\\Local\\Programs\\herdr-app\\herdr-app.exe";
const AGY = "{{USER_HOME_ESC}}\\AppData\\Local\\agy\\bin\\agy.EXE";
const HERDR_DIR = "{{USER_HOME_ESC}}\\.config\\herdr-app";
const STATE_PATH = path.join(HERDR_DIR, "agy-pool-state.json");
const LAST_HANDOFF_PATH = path.join(HERDR_DIR, "agy-pool-last-handoff.txt");

const ACCOUNT_ORDER = [
  "account1@example.com",
  "account2@example.com",
  "account3@example.com",
];

const MODEL_ALIASES = {
  helium: { id: "gemini-helium-high", label: "Gemini Helium (High)", pool: "gemini" },
  "helium-high": { id: "gemini-helium-high", label: "Gemini Helium (High)", pool: "gemini" },
  "neon-medium": { id: "gemini-4-neon-medium", label: "Gemini Neon (Medium)", pool: "gemini" },
  "neon-high": { id: "gemini-4-neon-high", label: "Gemini Neon (High)", pool: "gemini" },
  "sonnet-medium": { id: "claude-sonnet-5-5-medium", label: "Claude Sonnet 5.5 (Medium)", pool: "claude" },
  claude: { id: "claude-sonnet-5-5-medium", label: "Claude Sonnet 5.5 (Medium)", pool: "claude" },
};

const SELF_ADDR = process.env.HC_TERMINAL_ID || "";
const QUOTA_REGEX = /quota limit reached/i;
const EMAIL_REGEX = /([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i;
const LOW_POOL_PCT = 1; // treat <= 1% remaining as exhausted

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function stripAnsi(str = "") {
  return String(str)
    .replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "")
    .replace(/\x1b\][^\x07]*\x07/g, "");
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
  } catch {
    return { terminals: {}, handledQuotaAt: {} };
  }
}

function saveState(state) {
  try {
    fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), "utf8");
  } catch (err) {
    console.error(`Warning: failed to save state: ${err.message}`);
  }
}

async function hcAsync(args) {
  const { stdout } = await execFileAsync(HC, args, {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
  return stdout;
}

/**
 * Type a literal slash command (/usage, /model ..., /clear) using `hc keys`
 * so `hc` never wraps it in `<hc from="...">...</hc>` when run from an agent tab.
 */
async function sendSlashCommand(addr, cmd) {
  const keyArgs = [
    "keys",
    addr,
    ...Array.from(cmd).map((ch) => (ch === " " ? "space" : ch)),
    "enter",
  ];
  return hcAsync(keyArgs);
}

function hcSync(args) {
  return execFileSync(HC, args, {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
}

function getDefaultOsLogin() {
  try {
    const out = execFileSync(AGY, ["login", "--status"], { encoding: "utf8" });
    const m = out.match(EMAIL_REGEX);
    return m ? m[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

function formatResetIso(iso) {
  if (!iso) return null;
  const ms = Date.parse(iso) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "now";
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h`;
}

function shortenRefreshText(txt) {
  if (!txt) return null;
  const d = txt.match(/(\d+)\s*d/i);
  const h = txt.match(/(\d+)\s*h/i);
  const m = txt.match(/(\d+)\s*m/i);
  const parts = [];
  if (d) parts.push(`${d[1]}d`);
  if (h) parts.push(`${h[1]}h`);
  if (!d && m) parts.push(`${m[1]}m`);
  return parts.length ? parts.join(" ") : txt.trim();
}

function getDefaultOsUsage() {
  try {
    const out = execFileSync(AGY, ["usage", "--json"], { encoding: "utf8" });
    const data = JSON.parse(out);
    const groups = data?.command?.data?.groups || [];
    const parsed = {
      geminiWeekly: null,
      gemini5h: null,
      geminiWeeklyReset: null,
      gemini5hReset: null,
      claudeWeekly: null,
      claude5h: null,
      claudeWeeklyReset: null,
      claude5hReset: null,
    };
    for (const g of groups) {
      const isGemini = /gemini/i.test(g.name || "");
      const isClaude = /claude|gpt/i.test(g.name || "");
      for (const b of g.buckets || []) {
        const pct = typeof b.remaining_fraction === "number" ? Math.round(b.remaining_fraction * 1000) / 10 : null;
        const rst = b.reset_time || null;
        if (isGemini && b.window === "weekly") { parsed.geminiWeekly = pct; parsed.geminiWeeklyReset = rst; }
        if (isGemini && b.window === "5h") { parsed.gemini5h = pct; parsed.gemini5hReset = rst; }
        if (isClaude && b.window === "weekly") { parsed.claudeWeekly = pct; parsed.claudeWeeklyReset = rst; }
        if (isClaude && b.window === "5h") { parsed.claude5h = pct; parsed.claude5hReset = rst; }
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseUsageBlock(text) {
  const clean = stripAnsi(text);
  const res = {
    account: null,
    geminiWeekly: null,
    gemini5h: null,
    geminiWeeklyReset: null,
    gemini5hReset: null,
    claudeWeekly: null,
    claude5h: null,
    claudeWeeklyReset: null,
    claude5hReset: null,
  };

  const accMatch = clean.match(/Account:\s*([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i);
  if (accMatch) {
    res.account = accMatch[1].toLowerCase();
  } else {
    const bannerMatch = clean.match(/▀▀▀▀▀▀\s+([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i);
    if (bannerMatch) res.account = bannerMatch[1].toLowerCase();
  }

  // Extract LAST (most recent) section-based /usage readout in terminal scrollback
  const lastMatchIndex = (str, re) => {
    const flags = re.flags.includes("g") ? re.flags : `${re.flags}g`;
    let last = -1;
    for (const m of str.matchAll(new RegExp(re.source, flags))) last = m.index ?? -1;
    return last;
  };
  const geminiIdx = lastMatchIndex(clean, /GEMINI MODELS/i);
  const claudeIdx = lastMatchIndex(clean, /CLAUDE AND GPT MODELS/i);

  const extractPct = (section, labelRegex) => {
    const m = section.match(new RegExp(`${labelRegex.source}[\\s\\S]{0,260}?(\\d{1,3}(?:\\.\\d+)?)%`, "i"));
    return m ? parseFloat(m[1]) : null;
  };
  const extractReset = (section, labelRegex) => {
    const m = section.match(new RegExp(`${labelRegex.source}[\\s\\S]{0,360}?Refreshes in\\s+([^\\r\\n]+)`, "i"));
    if (m) return shortenRefreshText(m[1]);
    if (new RegExp(`${labelRegex.source}[\\s\\S]{0,320}?Quota available`, "i").test(section)) return "ok";
    return null;
  };

  if (geminiIdx !== -1) {
    const end = claudeIdx > geminiIdx ? claudeIdx : geminiIdx + 900;
    const sec = clean.slice(geminiIdx, end);
    res.geminiWeekly = extractPct(sec, /Weekly Limit Remaining/);
    res.gemini5h = extractPct(sec, /Five Hour Limit Remaining/);
    res.geminiWeeklyReset = extractReset(sec, /Weekly Limit Remaining/);
    res.gemini5hReset = extractReset(sec, /Five Hour Limit Remaining/);
  }
  if (claudeIdx !== -1) {
    const sec = clean.slice(claudeIdx, claudeIdx + 900);
    res.claudeWeekly = extractPct(sec, /Weekly Limit Remaining/);
    res.claude5h = extractPct(sec, /Five Hour Limit Remaining/);
    res.claudeWeeklyReset = extractReset(sec, /Weekly Limit Remaining/);
    res.claude5hReset = extractReset(sec, /Five Hour Limit Remaining/);
  }

  return res;
}

function parseStatusBarModel(text) {
  const lines = stripAnsi(text)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 12); i--) {
    const l = lines[i];
    if (/(Gemini|Claude|Orchestrator)\s.*·\s*(low|medium|high|xhigh)/i.test(l)) {
      const m = l.match(/((?:auto\s*·\s*)?(?:Orchestrator\s*·\s*)?(?:Gemini|Claude)[^·\n]+·\s*(?:low|medium|high|xhigh))/i);
      if (m) return m[1].trim();
    }
  }
  return null;
}

function poolOfModel(modelStr = "") {
  if (/claude/i.test(modelStr)) return "claude";
  if (/gemini|orchestrator/i.test(modelStr)) return "gemini";
  return "unknown";
}

function isQuotaOverlay(text) {
  const tail = stripAnsi(text).split(/\r?\n/).slice(-30).join("\n");
  return QUOTA_REGEX.test(tail);
}

function isUsageOverlay(text) {
  const tail = stripAnsi(text).split(/\r?\n/).slice(-25).join("\n");
  return /esc Close/i.test(tail) && (/CLAUDE AND GPT MODELS|GEMINI MODELS/i.test(tail) || /Upgrade to AI Ultra/i.test(tail));
}

function poolAvailable(weekly, fiveH) {
  if (weekly === null && fiveH === null) return null; // unknown
  if (weekly !== null && weekly <= LOW_POOL_PCT) return false;
  if (fiveH !== null && fiveH <= LOW_POOL_PCT) return false;
  return true;
}

function listLiveAgyTerminals() {
  const raw = hcSync(["ls", "--json"]);
  const data = JSON.parse(raw);
  return (data.terminals || []).filter(
    (t) => t.state === "live" && t.agent === "antigravity",
  );
}

function parseResetMinutes(str) {
  if (!str) return Infinity;
  const s = String(str).trim().toLowerCase();
  if (s === "ok" || s === "full") return Infinity;
  if (s === "now") return 0;
  let mins = 0;
  const d = s.match(/(\d+)\s*d/);
  const h = s.match(/(\d+)\s*h/);
  const m = s.match(/(\d+)\s*m/);
  if (d) mins += parseInt(d[1], 10) * 1440;
  if (h) mins += parseInt(h[1], 10) * 60;
  if (m) mins += parseInt(m[1], 10);
  return mins > 0 ? mins : Infinity;
}

/**
 * Soonest-reset score (lower = use FIRST so expiring quota isn't wasted!).
 * Untouched ("ok") pools return Infinity so expiring active timers go first.
 */
function soonestResetScore(info) {
  const gOk = poolAvailable(info.geminiWeekly, info.gemini5h) !== false;
  const cOk = poolAvailable(info.claudeWeekly, info.claude5h) !== false;
  const times = [];
  if (gOk) {
    times.push(parseResetMinutes(info.gemini5hReset));
    times.push(parseResetMinutes(info.geminiWeeklyReset));
  }
  if (cOk) {
    times.push(parseResetMinutes(info.claude5hReset));
    times.push(parseResetMinutes(info.claudeWeeklyReset));
  }
  return times.length ? Math.min(...times) : Infinity;
}

function accountRank(email) {
  if (!email) return 999;
  const idx = ACCOUNT_ORDER.indexOf(email.toLowerCase());
  return idx === -1 ? 100 : idx;
}

async function inspectTerminal(t, state, { refresh = false } = {}) {
  let screen = "";
  try {
    screen = await hcAsync(["read", t.address]);
  } catch {
    return null;
  }

  const prev = state.terminals[t.address] || {};
  let parsed = parseUsageBlock(screen);
  let quotaHit = isQuotaOverlay(screen);
  const model = parseStatusBarModel(screen) || prev.model || null;

  // Optionally open /usage on idle tabs (never self, never working) to refresh real quotas
  if (refresh && t.address !== SELF_ADDR && t.status === "idle" && !quotaHit) {
    const hadOverlay = isUsageOverlay(screen);
    try {
      if (hadOverlay) {
        await hcAsync(["keys", t.address, "esc"]);
        await sleep(300);
      }
      await sendSlashCommand(t.address, "/usage");
      await sleep(1600);
      const usageScreen = await hcAsync(["read", t.address]);
      const fresh = parseUsageBlock(usageScreen);
      parsed = {
        account: fresh.account || parsed.account,
        geminiWeekly: fresh.geminiWeekly ?? parsed.geminiWeekly,
        gemini5h: fresh.gemini5h ?? parsed.gemini5h,
        geminiWeeklyReset: fresh.geminiWeeklyReset ?? parsed.geminiWeeklyReset,
        gemini5hReset: fresh.gemini5hReset ?? parsed.gemini5hReset,
        claudeWeekly: fresh.claudeWeekly ?? parsed.claudeWeekly,
        claude5h: fresh.claude5h ?? parsed.claude5h,
        claudeWeeklyReset: fresh.claudeWeeklyReset ?? parsed.claudeWeeklyReset,
        claude5hReset: fresh.claude5hReset ?? parsed.claude5hReset,
      };
      // Close /usage cleanly
      await hcAsync(["keys", t.address, "esc"]);
      await sleep(250);
    } catch {
      // Leave cached values if refresh fails
    }
  }

  const info = {
    address: t.address,
    where: t.where || t.address,
    cwd: t.cwd || "",
    status: t.status || "unknown",
    account: parsed.account || prev.account || null,
    model,
    pool: poolOfModel(model || ""),
    quotaHit,
    geminiWeekly: parsed.geminiWeekly ?? prev.geminiWeekly ?? null,
    gemini5h: parsed.gemini5h ?? prev.gemini5h ?? null,
    geminiWeeklyReset: parsed.geminiWeeklyReset ?? prev.geminiWeeklyReset ?? null,
    gemini5hReset: parsed.gemini5hReset ?? prev.gemini5hReset ?? null,
    claudeWeekly: parsed.claudeWeekly ?? prev.claudeWeekly ?? null,
    claude5h: parsed.claude5h ?? prev.claude5h ?? null,
    claudeWeeklyReset: parsed.claudeWeeklyReset ?? prev.claudeWeeklyReset ?? null,
    claude5hReset: parsed.claude5hReset ?? prev.claude5hReset ?? null,
    updatedAt: new Date().toISOString(),
  };

  state.terminals[t.address] = info;
  return info;
}

function fmtPct(v) {
  return v === null || v === undefined ? "?" : `${v}%`;
}

function extractContextTail(screen, maxLines = 22) {
  const lines = stripAnsi(screen)
    .split(/\r?\n/)
    .map((l) => l.trimEnd());

  // Drop bottom quota dialog / input box / footer
  const cutIdx = lines.findIndex((l) => QUOTA_REGEX.test(l));
  const usable = cutIdx !== -1 ? lines.slice(0, cutIdx) : lines;

  // Strip trailing horizontal borders, prompts, shortcuts
  while (usable.length > 0) {
    const last = usable[usable.length - 1].trim();
    if (!last || /^[─>?\s]+$/.test(last) || /for shortcuts|Keyboard:|esc Close/i.test(last)) {
      usable.pop();
    } else {
      break;
    }
  }

  return usable.slice(-maxLines).join("\n").trim();
}

function resolveModelSpec(input) {
  const key = String(input || "").toLowerCase();
  if (MODEL_ALIASES[key]) return MODEL_ALIASES[key];
  return {
    id: input,
    label: input,
    pool: poolOfModel(input),
  };
}

function modelMatchesSpec(modelStr, spec) {
  if (!modelStr || !spec) return false;
  if (spec.pool === "claude") return /claude/i.test(modelStr);
  if (spec.id === "gemini-helium-high") return /helium.*high/i.test(modelStr);
  if (spec.id === "gemini-4-neon-medium") return /neon.*medium/i.test(modelStr);
  if (spec.id === "gemini-4-neon-high") return /neon.*high/i.test(modelStr);
  return new RegExp(spec.id, "i").test(modelStr);
}

async function focusHerdrTerminal(addr) {
  if (!addr || !fs.existsSync(HERDR_APP)) return false;
  let spaceId = null;
  let tabId = null;
  let paneId = null;
  try {
    const { stdout } = await execFileAsync(HERDR_APP, ["ls"], { encoding: "utf8", timeout: 5000 });
    const data = JSON.parse(stdout);
    for (const sp of data.spaces || []) {
      for (const tab of sp.tabs || []) {
        for (const term of tab.terminals || []) {
          if (term.terminal === addr) {
            spaceId = sp.id || null;
            tabId = tab.id || null;
            paneId = term.pane || null;
            break;
          }
        }
        if (tabId) break;
      }
      if (tabId) break;
    }
  } catch {
    // Fallback to direct terminal focus below
  }

  let focusedAny = false;
  const tryDo = async (args) => {
    try {
      await execFileAsync(HERDR_APP, ["do", ...args], { encoding: "utf8", timeout: 5000 });
      focusedAny = true;
    } catch {
      // ignore individual command failure
    }
  };

  if (spaceId) await tryDo(["space.select", "--id", spaceId]);
  if (tabId) await tryDo(["tab.select", "--id", tabId]);
  if (paneId) await tryDo(["pane.focus", "--pane", paneId]);
  else await tryDo(["pane.focus", "--terminal", addr]);
  if (!focusedAny) await tryDo(["agent.focus", "--terminal", addr]);
  return focusedAny;
}

async function switchModelOnTerminal(addr, specInput) {
  const spec = resolveModelSpec(specInput);
  if (addr === SELF_ADDR) {
    throw new Error(`Refusing to type /model into self (${addr}). Run /model manually in this tab.`);
  }

  const screen = await hcAsync(["read", addr]);
  if (isQuotaOverlay(screen) || isUsageOverlay(screen)) {
    await hcAsync(["keys", addr, "esc"]);
    await sleep(350);
  }

  await sendSlashCommand(addr, `/model ${spec.id}`);
  await sleep(1400);

  const after = await hcAsync(["read", addr]);
  const newModel = parseStatusBarModel(after);
  const confirmed =
    modelMatchesSpec(newModel, spec) ||
    new RegExp(spec.id, "i").test(stripAnsi(after).slice(-400));

  if (!confirmed) {
    // If /model opened a picker overlay instead of switching directly, dismiss safely
    if (/esc Close|enter Select/i.test(stripAnsi(after).slice(-300))) {
      await hcAsync(["keys", addr, "esc"]);
    }
    return { ok: false, target: spec, observedModel: newModel };
  }

  return { ok: true, target: spec, observedModel: newModel };
}

function pickNextAccountTarget(source, allInfos) {
  const srcAcc = source.account ? source.account.toLowerCase() : null;
  const candidates = allInfos.filter((t) => {
    if (t.address === source.address || t.address === SELF_ADDR) return false;
    if (t.quotaHit) return false;
    if (t.status !== "idle") return false;
    if (srcAcc && t.account && t.account.toLowerCase() === srcAcc) return false;

    const gOk = poolAvailable(t.geminiWeekly, t.gemini5h);
    const cOk = poolAvailable(t.claudeWeekly, t.claude5h);
    if (gOk === false && cOk === false) return false;
    return true;
  });

  // Prioritize the account whose active quota timer resets the SOONEST
  // so expiring free usage is burned before it resets!
  candidates.sort((a, b) => {
    const sa = soonestResetScore(a);
    const sb = soonestResetScore(b);
    if (sa !== sb) return sa - sb;
    return accountRank(a.account) - accountRank(b.account);
  });
  return candidates[0] || null;
}

function recommendModelForAccount(info, { stepUp = false } = {}) {
  const gOk = poolAvailable(info.geminiWeekly, info.gemini5h);
  const cOk = poolAvailable(info.claudeWeekly, info.claude5h);
  if (gOk !== false) {
    return stepUp ? MODEL_ALIASES["neon-medium"] : MODEL_ALIASES.helium;
  }
  if (cOk !== false) {
    return MODEL_ALIASES["sonnet-medium"];
  }
  return null;
}

function buildHandoffPrompt(source, contextTail, { extraTask = "", targetModel = null, reason = "auto" } = {}) {
  const modelLine = targetModel
    ? `Use ${targetModel.label} (switch via /model only if needed).`
    : `Default to Gemini Helium (High), step up to standalone Gemini Neon (Medium/High) only for hard bugs/deep audits, or fall back to Claude Sonnet 5.5 (Medium) if Gemini quota hits 0%.`;

  const reasonLine =
    reason === "quota" || (reason === "auto" && source.quotaHit)
      ? `Previous account/session hit quota limit. Please continue this work seamlessly in:`
      : `Switching to the soonest-resetting account so expiring quota isn't wasted. Please continue this work seamlessly in:`;

  const lines = [
    `[AGY-POOL HANDOFF from ${source.address} (${source.where}${source.account ? ` | ${source.account}` : ""})]`,
    reasonLine,
    `  Workspace folder: ${source.cwd}`,
    modelLine,
    ``,
  ];

  if (extraTask) {
    lines.push(`Additional instruction from Commander {{COMMANDER_NAME}}:`, extraTask, ``);
  }

  lines.push(
    `Recent context from the previous terminal:`,
    `---`,
    contextTail || "(No recent transcript lines captured — inspect git status and recent files in the workspace folder.)",
    `---`,
    `Verify the current state on disk in ${source.cwd} and continue where the previous session left off.`,
  );

  return lines.join("\n");
}

async function cmdStatus(args) {
  const refresh = args.includes("--refresh");
  const state = loadState();
  const osEmail = getDefaultOsLogin();
  const osUsage = getDefaultOsUsage();
  const live = listLiveAgyTerminals();

  console.log("\nAGY Multi-Account Pool Status");
  console.log("=============================");
  console.log(`OS default login: ${osEmail || "unknown"}`);
  if (osUsage) {
    console.log(
      `OS login quota:   Gemini ${fmtPct(osUsage.geminiWeekly)} wk / ${fmtPct(osUsage.gemini5h)} 5h  |  Claude ${fmtPct(osUsage.claudeWeekly)} wk / ${fmtPct(osUsage.claude5h)} 5h`,
    );
  }
  console.log(`Model policy:     Default=Gemini Helium (High) | Step-up=Gemini Neon (Medium/High) | Fallback=Claude Sonnet 5.5 (Medium)\n`);

  if (live.length === 0) {
    console.log("No live Antigravity terminals found.");
    return;
  }

  const infos = [];
  for (const t of live) {
    const info = await inspectTerminal(t, state, { refresh });
    if (!info) continue;
    // Prefer live OS default usage whenever this tab matches OS default login (avoids stale 100% screen reads)
    if (info.account && osEmail && info.account === osEmail && osUsage) {
      info.geminiWeekly = osUsage.geminiWeekly ?? info.geminiWeekly;
      info.gemini5h = osUsage.gemini5h ?? info.gemini5h;
      info.geminiWeeklyReset = formatResetIso(osUsage.geminiWeeklyReset) ?? info.geminiWeeklyReset;
      info.gemini5hReset = formatResetIso(osUsage.gemini5hReset) ?? info.gemini5hReset;
      info.claudeWeekly = osUsage.claudeWeekly ?? info.claudeWeekly;
      info.claude5h = osUsage.claude5h ?? info.claude5h;
      info.claudeWeeklyReset = formatResetIso(osUsage.claudeWeeklyReset) ?? info.claudeWeeklyReset;
      info.claude5hReset = formatResetIso(osUsage.claude5hReset) ?? info.claude5hReset;
      info.quotaRefreshed = true;
      state.terminals[t.address] = info;
    } else if (refresh && t.address !== SELF_ADDR && t.status === "idle" && !info.quotaHit) {
      info.quotaRefreshed = true;
    }
    infos.push(info);
  }

  // Persist aggregated per-account summary for the anime-hq tabletop console
  state.accounts = state.accounts || {};
  for (const acc of ACCOUNT_ORDER) {
    const match = infos
      .filter((x) => x.account && x.account.toLowerCase() === acc)
      .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))[0];
    if (match) {
      const prevAcc = state.accounts[acc] || {};
      const valuesChanged =
        prevAcc.gemini5h !== match.gemini5h ||
        prevAcc.geminiWeekly !== match.geminiWeekly ||
        prevAcc.claudeWeekly !== match.claudeWeekly ||
        prevAcc.gemini5hReset !== match.gemini5hReset ||
        prevAcc.geminiWeeklyReset !== match.geminiWeeklyReset;
      const quotaUpdatedAt =
        match.quotaRefreshed || valuesChanged || !prevAcc.quotaUpdatedAt
          ? new Date().toISOString()
          : prevAcc.quotaUpdatedAt;
      state.accounts[acc] = {
        label: acc.split("@")[0],
        geminiWeekly: match.geminiWeekly,
        gemini5h: match.gemini5h,
        geminiWeeklyReset: match.geminiWeeklyReset,
        gemini5hReset: match.gemini5hReset,
        claudeWeekly: match.claudeWeekly,
        claude5h: match.claude5h,
        claudeWeeklyReset: match.claudeWeeklyReset,
        claude5hReset: match.claude5hReset,
        quotaUpdatedAt,
        updatedAt: match.updatedAt,
      };
    }
  }
  state.updatedAt = new Date().toISOString();

  saveState(state);

  const seenAccounts = new Set();
  for (const i of infos) {
    if (i.account) seenAccounts.add(i.account.toLowerCase());
    const flag = i.quotaHit ? "QUOTA HIT" : i.status;
    const selfTag = i.address === SELF_ADDR ? " (this tab)" : "";
    console.log(
      `• ${i.address.padEnd(4)} [${flag.padEnd(9)}] ${i.where}${selfTag}`,
    );
    console.log(
      `    Account: ${i.account || "unknown (run with --refresh when idle)"} | Model: ${i.model || "unknown"}`,
    );
    console.log(
      `    Quota:   Gemini ${fmtPct(i.geminiWeekly)} wk / ${fmtPct(i.gemini5h)} 5h  |  Claude ${fmtPct(i.claudeWeekly)} wk / ${fmtPct(i.claude5h)} 5h`,
    );
  }

  const missing = ACCOUNT_ORDER.filter((acc) => !seenAccounts.has(acc));
  if (missing.length > 0) {
    console.log(`\nMissing warm tab(s): ${missing.join(", ")}`);
    console.log(`Tip: Log into a missing account with \`agy login\`, open a tab with \`agy\`, then re-run \`agy-pool status --refresh\`.`);
  }
  console.log("");
}

async function cmdModel(args) {
  const [addr, modelArg] = args;
  if (!addr || !modelArg) {
    console.error("Usage: agy-pool model <terminal> <helium|neon-medium|neon-high|sonnet-medium|model-id>");
    process.exit(1);
  }
  const res = await switchModelOnTerminal(addr, modelArg);
  if (res.ok) {
    console.log(`Switched ${addr} -> ${res.target.label} (status bar: ${res.observedModel || "updated"})`);
  } else {
    console.log(
      `Could not auto-confirm model switch on ${addr} to ${res.target.label} (status bar: ${res.observedModel || "unchanged"}). Use /model manually inside ${addr}.`,
    );
    process.exit(1);
  }
}

async function cmdHandoff(args) {
  const fromAddr = args.find((a) => !a.startsWith("--"));
  if (!fromAddr) {
    console.error("Usage: agy-pool handoff <fromTerminal> [--to <targetTerminal>] [--task \"<note>\"] [--step-up] [--dry-run]");
    process.exit(1);
  }
  const dryRun = args.includes("--dry-run");
  const stepUp = args.includes("--step-up");
  const noFocus = args.includes("--no-focus");
  const toIdx = args.indexOf("--to");
  const explicitTo = toIdx !== -1 ? args[toIdx + 1] : null;
  const taskIdx = args.indexOf("--task");
  const extraTask = taskIdx !== -1 ? args[taskIdx + 1] : "";
  const reasonIdx = args.indexOf("--reason");
  const reason = reasonIdx !== -1 ? args[reasonIdx + 1] : "auto";

  const state = loadState();
  const live = listLiveAgyTerminals();
  const infos = [];
  for (const t of live) {
    const info = await inspectTerminal(t, state, { refresh: false });
    if (info) infos.push(info);
  }
  saveState(state);

  const source = infos.find((i) => i.address === fromAddr);
  if (!source) {
    console.error(`Live Antigravity terminal not found: ${fromAddr}`);
    process.exit(1);
  }

  // Step 1: If no explicit --to was given, check if the OTHER model pool on the SAME account is still available
  if (!explicitTo) {
    const gOk = poolAvailable(source.geminiWeekly, source.gemini5h);
    const cOk = poolAvailable(source.claudeWeekly, source.claude5h);
    if (source.pool === "gemini" && cOk === true) {
      console.log(`Same-account fallback available on ${source.address} (${source.account || "?"}): Claude Sonnet 5.5 (Medium).`);
      if (dryRun) {
        console.log(`[dry-run] Would run: agy-pool model ${source.address} sonnet-medium`);
        return;
      }
      const sw = await switchModelOnTerminal(source.address, "sonnet-medium");
      if (sw.ok) {
        console.log(`Switched ${source.address} to Claude Sonnet 5.5 (Medium). Send "continue" in ${source.address} to resume.`);
        return;
      }
      console.log(`Model switch did not auto-confirm; proceeding to account handoff.`);
    } else if (source.pool === "claude" && gOk === true) {
      const targetKey = stepUp ? "neon-medium" : "helium";
      console.log(`Same-account fallback available on ${source.address} (${source.account || "?"}): ${MODEL_ALIASES[targetKey].label}.`);
      if (dryRun) {
        console.log(`[dry-run] Would run: agy-pool model ${source.address} ${targetKey}`);
        return;
      }
      const sw = await switchModelOnTerminal(source.address, targetKey);
      if (sw.ok) {
        console.log(`Switched ${source.address} to ${MODEL_ALIASES[targetKey].label}. Send "continue" in ${source.address} to resume.`);
        return;
      }
    }
  }

  // Step 2: Pick target warm tab on another account
  const target = explicitTo
    ? infos.find((i) => i.address === explicitTo)
    : pickNextAccountTarget(source, infos);

  if (!target) {
    console.error("No eligible idle warm tab found on another account with remaining quota.");
    console.error("Open/sign into another account tab (account1 / account1c / account3) or specify --to <terminal>.");
    process.exit(1);
  }

  const rawScreen = await hcAsync(["read", source.address]);
  const contextTail = extractContextTail(rawScreen);
  const targetModel = recommendModelForAccount(target, { stepUp });
  const prompt = buildHandoffPrompt(source, contextTail, { extraTask, targetModel, reason });

  fs.writeFileSync(LAST_HANDOFF_PATH, prompt, "utf8");

  if (dryRun) {
    console.log(`\n[dry-run] Would hand off ${source.address} (${source.account || "?"}) -> ${target.address} (${target.account || "?"})`);
    console.log(`Recommended target model: ${targetModel ? targetModel.label : "none"}\n`);
    console.log(prompt);
    return;
  }

  if (targetModel && target.address !== SELF_ADDR && target.status === "idle" && !modelMatchesSpec(target.model, targetModel)) {
    const sw = await switchModelOnTerminal(target.address, targetModel.id).catch(() => ({ ok: false }));
    if (sw.ok) {
      console.log(`Set target ${target.address} model -> ${targetModel.label}`);
    }
  }

  await hcAsync(["send", target.address, prompt]);
  if (!noFocus) {
    const focused = await focusHerdrTerminal(target.address);
    if (focused) console.log(`Focused tab -> ${target.address}`);
  }
  console.log(`Handoff sent: ${source.address} (${source.where}) -> ${target.address} (${target.where} | ${target.account || "unknown"})`);
  console.log(`Saved copy: ${LAST_HANDOFF_PATH}`);
}

async function cmdWatch(args) {
  const autoHandoff = args.includes("--auto-handoff");
  const intIdx = args.indexOf("--interval");
  const intervalSec = Math.max(5, parseInt(intIdx !== -1 ? args[intIdx + 1] : "30", 10) || 30);

  console.log(`Watching live AGY tabs every ${intervalSec}s (auto-handoff: ${autoHandoff ? "ON" : "OFF / notify only"})...`);
  console.log(`Press Ctrl+C to stop.\n`);

  const seenQuota = new Set();

  while (true) {
    try {
      const state = loadState();
      const live = listLiveAgyTerminals();
      const infos = [];
      for (const t of live) {
        const info = await inspectTerminal(t, state, { refresh: false });
        if (info) infos.push(info);
      }
      saveState(state);

      for (const info of infos) {
        const key = `${info.address}:${info.quotaHit}`;
        if (!info.quotaHit) {
          seenQuota.delete(`${info.address}:true`);
          continue;
        }
        if (seenQuota.has(key)) continue;
        seenQuota.add(key);

        const ts = new Date().toLocaleTimeString();
        console.log(`[${ts}] QUOTA LIMIT HIT on ${info.address} (${info.where} | ${info.account || "?"} | ${info.model || "?"})`);

        if (!autoHandoff) {
          console.log(`  -> Recommended: agy-pool handoff ${info.address}`);
          continue;
        }

        if (info.address === SELF_ADDR) {
          console.log(`  -> Skipping auto-action on self (${info.address}).`);
          continue;
        }

        // First try switching model pool on the same account, else hand off to another warm tab
        try {
          await cmdHandoff([info.address]);
        } catch (err) {
          console.error(`  -> Auto-handoff failed for ${info.address}: ${err.message}`);
        }
      }
    } catch (err) {
      console.error(`Watch loop error: ${err.message}`);
    }

    await sleep(intervalSec * 1000);
  }
}

async function cmdBest() {
  const state = loadState();
  const entries = [];
  for (const acc of ACCOUNT_ORDER) {
    const d = state.accounts?.[acc];
    if (!d) continue;
    const gOk = poolAvailable(d.geminiWeekly, d.gemini5h) !== false;
    const cOk = poolAvailable(d.claudeWeekly, d.claude5h) !== false;
    const gMin = gOk ? Math.min(parseResetMinutes(d.gemini5hReset), parseResetMinutes(d.geminiWeeklyReset)) : Infinity;
    const cMin = cOk ? Math.min(parseResetMinutes(d.claude5hReset), parseResetMinutes(d.claudeWeeklyReset)) : Infinity;
    const bestPool = Math.min(gMin, cMin);
    entries.push({ acc, d, gOk, cOk, gMin, cMin, score: bestPool });
  }
  entries.sort((a, b) => a.score - b.score);

  console.log("\nSoonest-Reset Account Priority");
  console.log("==============================");
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const tag = i === 0 ? "★ USE FIRST" : `  #${i + 1}`;
    const gSoon = e.gMin < Infinity ? `G resets in ${e.gMin < 60 ? `${e.gMin}m` : e.gMin < 1440 ? `${Math.floor(e.gMin / 60)}h ${e.gMin % 60}m` : `${Math.floor(e.gMin / 1440)}d ${Math.floor((e.gMin % 1440) / 60)}h`}` : "G untouched";
    const cSoon = e.cMin < Infinity ? `C resets in ${e.cMin < 60 ? `${e.cMin}m` : e.cMin < 1440 ? `${Math.floor(e.cMin / 60)}h ${e.cMin % 60}m` : `${Math.floor(e.cMin / 1440)}d ${Math.floor((e.cMin % 1440) / 60)}h`}` : "C untouched";
    console.log(`${tag}  ${e.acc.padEnd(24)} | G ${fmtPct(e.d.gemini5h)} 5h / ${fmtPct(e.d.geminiWeekly)} wk | C ${fmtPct(e.d.claudeWeekly)} wk`);
    console.log(`            -> ${gSoon}  |  ${cSoon}`);
  }
  if (entries.length > 0) {
    const top = entries[0];
    const rec = top.gOk ? "Gemini Helium (High)" : "Claude Sonnet 5.5 (Medium)";
    console.log(`\nRecommended right now: ${top.acc} -> ${rec}\n`);
  }
}

async function cmdCompactResume(args) {
  const fromAddr = args.find((a) => !a.startsWith("--"));
  const toIdx = args.indexOf("--to");
  const toAddr = toIdx !== -1 ? args[toIdx + 1] : null;
  if (!fromAddr || !toAddr) {
    console.error("Usage: agy-pool compact-resume <fromTerminal> --to <targetTerminal>");
    process.exit(1);
  }

  console.log(`Compacting ${fromAddr} before opening /resume on ${toAddr}...`);
  await sendSlashCommand(fromAddr, "/compact");

  await sleep(1500);
  for (let i = 0; i < 34; i++) {
    try {
      const data = JSON.parse(await hcAsync(["ls", "--json"]));
      const t = (data.terminals || []).find((x) => x.address === fromAddr);
      if (!t || t.status === "idle" || t.status === "done") break;
    } catch {
      break;
    }
    await sleep(1000);
  }

  const focused = await focusHerdrTerminal(toAddr);
  if (focused) console.log(`Focused tab -> ${toAddr}`);
  await sendSlashCommand(toAddr, "/resume");
  console.log(`Opened /resume picker on ${toAddr}. Select the compacted conversation to continue.`);
}

async function main() {
  const [cmd = "status", ...rest] = process.argv.slice(2);
  if (cmd === "status") await cmdStatus(rest);
  else if (cmd === "best") await cmdBest();
  else if (cmd === "model") await cmdModel(rest);
  else if (cmd === "handoff") await cmdHandoff(rest);
  else if (cmd === "compact-resume") await cmdCompactResume(rest);
  else if (cmd === "watch") await cmdWatch(rest);
  else {
    console.error("Usage: agy-pool <status|best|model|handoff|compact-resume|watch> [options]");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`agy-pool error: ${err.message}`);
  process.exit(1);
});
