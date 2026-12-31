import { View, div, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  agents,
  panes,
  spaces,
  run,
  exec,
  readTextFile,
  setAgentOrder,
  openOverlay,
  notify,
  shared,
  setShared,
  checking,
  window,
} from "herdr";
import { COMMANDER, ROSTER, HERO_BY_ID, MEMBER_BY_ID } from "./roster.js";
import { SPACE_ICONS, DARK_MODE_WHITE_BG } from "./space-icons.js";

const VOICE_SCRIPT = "{{USER_HOME_ESC}}\\.config\\herdr-app\\mods\\anime-hq\\voice_engine.py";
const STATE_PATH = "{{USER_HOME_ESC}}\\.zsquad-state\\squad_state.json";
const DECK_PATH = "{{USER_HOME_ESC}}\\.zsquad-state\\presentation_deck.json";
const LIVE_BRIEFINGS_PATH = "{{USER_HOME_ESC}}\\.zsquad-state\\live_briefings.json";
const HANDS_PATH = "{{USER_HOME_ESC}}\\.zsquad-state\\pending_hands.json";
const LAST_SPOKEN_PATH = "{{USER_HOME_ESC}}\\.zsquad-state\\last_spoken.json";
const VOICE_STATUS_PATH = "{{USER_HOME_ESC}}\\.zsquad-state\\voice_status.json";
const AGY_POOL_STATE_PATH = "{{USER_HOME_ESC}}\\.config\\herdr-app\\agy-pool-state.json";
const AGY_POOL_SCRIPT = "{{USER_HOME_ESC}}\\.config\\herdr-app\\agy-pool.mjs";
const WARROOM_SCENE = "mods/anime-hq/sprites/warroom-scene.png";
const TV_GLASS_GLARE = "mods/anime-hq/sprites/tv-glass-glare.png";
const SCENE_W = 768;
const SCENE_H = 1344;

// Exact pixel-matched inner OLED presentation display rectangle (640x284 inside 768x1344)
const TV_SCREEN = { x: 64 / SCENE_W, y: 38 / SCENE_H, w: 640 / SCENE_W, h: 284 / SCENE_H };
const SLIDE_INTERVAL_MS = 14000;
const PROMPT_PIN_MS = 22000;
const MANUAL_PIN_MS = 20000;
const LIVE_SYNC_INTERVAL_MS = 5000;

// Real project brand themes matched directly to Spaces icons (automatic per project!)
const PROJECT_THEMES = {
  // Add your own repo color themes here:
  // "my-app": { primary: "#004aad", soft: "#eff5fc", barAlt: "#1d6fe0" },
};
const DEFAULT_THEME = { primary: "#004aad", soft: "#f1f5f9", barAlt: "#3b82f6" };

function projectTheme(spaceName) {
  const key = (spaceName || "").toLowerCase();
  return PROJECT_THEMES[key] ?? DEFAULT_THEME;
}

function spaceIcon(spaceName) {
  const key = (spaceName || "").toLowerCase();
  return SPACE_ICONS[key] ?? null;
}

const PPT = {
  paper: "#ffffff",
  footer: "#f8fafc",
  line: "#e2e8f0",
  ink: "#0f172a",
  body: "#334155",
  sub: "#64748b",
  muted: "#94a3b8",
  green: "#16a34a",
  amber: "#d97706",
  red: "#dc2626",
};

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
const urgency = (s) => RANK[s] ?? 0;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function containedRect(rw, rh) {
  const scale = Math.max(rw / SCENE_W, rh / SCENE_H);
  const w = SCENE_W * scale;
  const h = SCENE_H * scale;
  return { x: (rw - w) / 2, y: (rh - h) / 2, w, h };
}

// Exact pixel-calibrated seat hitboxes + lower-face open-mouth overlay rects + name-tent glow rects + under-tent nameplate bottom-edge endpoints (bx0, by0 -> bx1, by1) (768x1344 base).
const SEATS = [
  { id: "jacob",     sx: 0.50, sy: 0.340, sw: 0.24, sh: 0.14, mx: 0.411458, my: 0.255952, mw: 0.177083, mh: 0.101190, gx: 0.402344, gy: 0.383929, gw: 0.195312, gh: 0.073661, tx: 0.4993, ty: 0.4338, bx0: 0.450521, by0: 0.429315, bx1: 0.548177, by1: 0.429315 },
  { id: "piccolo",   sx: 0.20, sy: 0.400, sw: 0.20, sh: 0.11, mx: 0.091146, my: 0.311012, mw: 0.192708, mh: 0.110119, gx: 0.246094, gy: 0.414435, gw: 0.216146, gh: 0.084821, tx: 0.3535, ty: 0.4717, bx0: 0.307292, by0: 0.460564, bx1: 0.399740, by1: 0.466989 },
  { id: "itachi",    sx: 0.20, sy: 0.500, sw: 0.20, sh: 0.11, mx: 0.104167, my: 0.419643, mw: 0.166667, mh: 0.095238, gx: 0.251302, gy: 0.504464, gw: 0.179688, gh: 0.080357, tx: 0.3405, ty: 0.5603, bx0: 0.307292, by0: 0.550081, bx1: 0.373698, by1: 0.554166 },
  { id: "gohan",     sx: 0.17, sy: 0.620, sw: 0.22, sh: 0.13, mx: 0.059896, my: 0.516369, mw: 0.187500, mh: 0.107143, gx: 0.239583, gy: 0.607887, gw: 0.192708, gh: 0.081845, tx: 0.3353, ty: 0.6690, bx0: 0.295573, by0: 0.655280, bx1: 0.375000, by1: 0.659187 },
  { id: "goku",      sx: 0.13, sy: 0.760, sw: 0.24, sh: 0.16, mx: 0.028646, my: 0.633929, mw: 0.223958, mh: 0.127976, gx: 0.236979, gy: 0.735119, gw: 0.182292, gh: 0.080357, tx: 0.3275, ty: 0.7894, bx0: 0.290365, by0: 0.783257, bx1: 0.364583, by1: 0.785895 },
  { id: "sheikh",    sx: 0.81, sy: 0.400, sw: 0.20, sh: 0.12, mx: 0.742188, my: 0.303571, mw: 0.187500, mh: 0.107143, gx: 0.546875, gy: 0.415179, gw: 0.196615, gh: 0.082589, tx: 0.6445, ty: 0.4717, bx0: 0.606771, by0: 0.465982, bx1: 0.682292, by1: 0.460908 },
  { id: "lelouch",   sx: 0.82, sy: 0.495, sw: 0.22, sh: 0.11, mx: 0.726562, my: 0.415179, mw: 0.190104, mh: 0.108631, gx: 0.520833, gy: 0.524554, gw: 0.179688, gh: 0.080357, tx: 0.6191, ty: 0.5830, bx0: 0.572917, by0: 0.577415, bx1: 0.665365, by1: 0.570450 },
  { id: "madara",    sx: 0.83, sy: 0.620, sw: 0.21, sh: 0.13, mx: 0.739583, my: 0.507440, mw: 0.208333, mh: 0.119048, gx: 0.518229, gy: 0.638393, gw: 0.199219, gh: 0.082589, tx: 0.6270, ty: 0.6990, bx0: 0.579427, by0: 0.692833, bx1: 0.674479, by1: 0.687166 },
  { id: "vegeta",    sx: 0.86, sy: 0.760, sw: 0.24, sh: 0.16, mx: 0.747396, my: 0.627976, mw: 0.223958, mh: 0.127976, gx: 0.578125, gy: 0.734375, gw: 0.196615, gh: 0.081101, tx: 0.6751, ty: 0.7894, bx0: 0.631510, by0: 0.785618, bx1: 0.718750, by1: 0.782857 },
];

const SHORT_NAME = {
  jacob: "Jacob",
  piccolo: "Piccolo",
  itachi: "Itachi",
  gohan: "Gohan",
  goku: "Goku",
  sheikh: "Sheikh",
  lelouch: "Lelouch",
  madara: "Madara",
  vegeta: "Vegeta",
};

const clean = (s) =>
  (s ?? "")
    .replace(
      /^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u,
      "",
    )
    .trim();

function labelsFor(list) {
  const leads = new Map();
  for (const pane of panes()) {
    if (!pane.terminal) continue;
    const lead = leads.get(pane.tab);
    if (!lead || (!lead.program?.agent && (pane.program?.agent || (!lead.focused && pane.focused)))) {
      leads.set(pane.tab, pane);
    }
  }
  const tabs = new Map(spaces().flatMap((s) => s.tabs).map((tab) => [tab.id, tab]));
  const counts = new Map();
  for (const a of list) counts.set(a.tab, (counts.get(a.tab) ?? 0) + 1);
  const labels = new Map();
  for (const a of list) {
    const tab = tabs.get(a.tab);
    const many = counts.get(a.tab) > 1;
    const lead = many ? a : leads.get(a.tab);
    const program = lead?.program?.name;
    const live = clean(lead?.title);
    const isPath = /^[~/]|^[A-Za-z]:\\/.test((lead?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
    const telling =
      live &&
      live !== (lead?.terminal ?? lead?.address) &&
      live !== program &&
      !isPath &&
      !live.includes("@") &&
      live.toLowerCase() !== lead?.program?.key;
    const label = tab
      ? (tab.name === program || !tab.named || many) && telling
        ? live
        : tab.name
      : a.title || a.program?.name || "";
    const detail = /^\d+$/.test(label) ? null : label;
    labels.set(a.address, { label, detail });
  }
  return labels;
}

function statusDotColor(status) {
  if (status === "working") return PPT.amber;
  if (status === "blocked") return PPT.red;
  if (status === "done") return PPT.green;
  return PPT.muted;
}

function statusShort(status) {
  if (status === "working") return "LIVE";
  if (status === "blocked") return "WAIT";
  if (status === "done") return "DONE";
  return "IDLE";
}

function readJson(key, fallback) {
  try {
    const val = JSON.parse(localStorage.getItem(key) ?? "null");
    return val && typeof val === "object" && !Array.isArray(val) ? val : fallback;
  } catch {
    return fallback;
  }
}

function splitToPoints(text) {
  const cleaned = String(text ?? "").trim();
  if (!cleaned) return [];
  const parts = cleaned
    .split(/(?<=[.!?])\s+|;\s+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 2);
  return parts.length > 0 ? parts.slice(0, 4) : [cleaned];
}

function activeCountOr(heroEntries) {
  let n = 0;
  for (const e of heroEntries.values()) {
    if (e.state === "working" || e.state === "blocked" || e.state === "done") n++;
  }
  return n;
}

export default class AnimeHQ extends View {
  init(_props, cx) {
    this.heroes = readJson("anime-hq.heroes", {});
    this.roomSize = { width: 420, height: 820 };
    this.externalSpeech = null;
    this.externalDeck = null;
    this.liveBriefings = {};
    this.liveBriefingsUpdatedAt = 0;
    this.raisedHands = {};
    this.handsKey = "";
    this.lastSpoken = null;
    this.voiceStatus = null;
    this.voiceMeterPeak = { hero: "", mode: "", pct: 0 };
    this.answeringHandUntil = 0;
    this.autoTalk = localStorage.getItem("anime-hq.autoTalk") === "1";
    this.prevStatus = new Map();
    this.lastBriefed = new Map();
    this.syncInFlight = false;
    this.mouthOpen = false;
    this.glowPulse = true;
    this.manualSlideUntil = 0;
    this.slideIndex = 0;
    this.slideStartedAt = Date.now();
    this.slideFade = 1;
    this.poolAccounts = null;
    this.poolTerminals = null;
    this.poolRefreshing = false;
    this.bubbleTick = 0;

    if (checking()) return;
    // Register all timers FIRST before any async exec so init() always completes cleanly!
    cx.timer.every(300, (cx2) => {
      if (window()?.visible === false) return;
      this.pollExternalState(cx2);
    });
    cx.timer.every(LIVE_SYNC_INTERVAL_MS, (cx2) => {
      if (window()?.visible === false) return;
      this.runLiveSync(cx2);
    });
    cx.timer.every(65, (cx2) => {
      if (window()?.visible === false) return;
      const now = Date.now();
      const talking = this.isAnyTalking(now);
      const activeMeter = this.isVoiceStatusActive(this.voiceStatus, now);
      if (talking) {
        // Flip mouth roughly every ~170ms while driving smooth ~15fps progress bar motion
        const openNow = Math.floor(now / 170) % 2 === 0;
        if (openNow !== this.mouthOpen) {
          this.mouthOpen = openNow;
        }
        cx2.notify();
      } else if (activeMeter) {
        if (this.mouthOpen) this.mouthOpen = false;
        cx2.notify();
      } else if (this.mouthOpen || this.voiceStatus) {
        this.mouthOpen = false;
        if (this.voiceStatus && !this.voiceStatus.optimistic) {
          this.voiceStatus = null;
          this.voiceMeterPeak = { hero: "", mode: "", pct: 0 };
        }
        cx2.notify();
      }
    });
    cx.timer.every(650, (cx2) => {
      if (window()?.visible === false) return;
      if (Object.keys(this.raisedHands).length > 0) {
        this.glowPulse = !this.glowPulse;
        cx2.notify();
      } else if (!this.glowPulse) {
        this.glowPulse = true;
        cx2.notify();
      }
    });
    cx.timer.every(260, (cx2) => {
      if (window()?.visible === false) return;
      const now = Date.now();
      if (this.slideFade < 1) {
        this.slideFade = Math.min(1, this.slideFade + 0.36);
        cx2.notify();
        return;
      }
      if (now - this.slideStartedAt >= SLIDE_INTERVAL_MS && now >= this.manualSlideUntil) {
        this.slideIndex += 1;
        this.slideStartedAt = now;
        this.slideFade = 0.25;
      }
      cx2.notify();
    });
    // Also trigger first live sync shortly after mount (never inside init body directly)
    this.firstSyncDone = false;
    this.poolAutoSyncInFlight = false;
    cx.timer.every(30000, (cx2) => {
      if (window()?.visible === false) return;
      this.autoSyncPoolState(cx2);
    });
    cx.timer.after(1500, (cx2) => this.autoSyncPoolState(cx2));
    cx.timer.every(1200, (cx2) => {
      if (!window()?.visible) return;
      const now = Date.now();
      let dirty = false;
      if (this.externalSpeech && now >= this.externalSpeech.until) {
        this.externalSpeech = null;
        dirty = true;
      }
      if (this.externalDeck && this.externalDeck.until && now >= this.externalDeck.until) {
        this.externalDeck = null;
        dirty = true;
      }
      if (dirty) cx2.notify();
      // When Auto-Talk is ON, politely drain queued done/reply updates one brother at a time (never overlapping!)
      if (this.autoTalk) this.drainNextHand(cx2);
      this.pollPoolState(cx2);
      this.bubbleTick = (this.bubbleTick + 1) % 10000;
    });
  }

  parseResetMinutes(str) {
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

  fmtResetMinutes(mins) {
    if (!Number.isFinite(mins)) return "";
    if (mins < 60) return `${mins}m`;
    if (mins < 1440) return `${Math.floor(mins / 60)}h ${mins % 60}m`;
    return `${Math.floor(mins / 1440)}d ${Math.floor((mins % 1440) / 60)}h`;
  }

  liveResetMins(str, stampIso, now = Date.now()) {
    const base = this.parseResetMinutes(str);
    if (!Number.isFinite(base)) return Infinity;
    const stampMs = stampIso ? Date.parse(stampIso) : NaN;
    if (!Number.isFinite(stampMs)) return base;
    const elapsedMins = Math.max(0, Math.floor((now - stampMs) / 60000));
    return Math.max(0, base - elapsedMins);
  }

  fmtLiveReset(str, stampIso, now = Date.now(), { compact = false } = {}) {
    if (!str) return compact ? "ok" : "—";
    const low = String(str).trim().toLowerCase();
    if (low === "ok" || low === "full") return "ok";
    const rem = this.liveResetMins(str, stampIso, now);
    if (!Number.isFinite(rem)) return str;
    if (rem <= 0) return "now";
    if (compact) {
      if (rem < 60) return `${rem}m`;
      if (rem < 1440) return `${Math.floor(rem / 60)}h${rem % 60}m`;
      return `${Math.floor(rem / 1440)}d`;
    }
    return this.fmtResetMinutes(rem);
  }

  soonestInfoForAccount(email) {
    const d = email ? this.poolAccounts?.[email.toLowerCase()] : null;
    if (!d) return { mins: Infinity, resetStr: "", quotaStr: "" };
    const stamp = d.quotaUpdatedAt || d.updatedAt;
    const now = Date.now();
    const gOk = (d.geminiWeekly ?? 100) > 1 && (d.gemini5h ?? 100) > 1;
    const cOk = (d.claudeWeekly ?? 100) > 1 && (d.claude5h ?? 100) > 1;
    const gMin = gOk ? Math.min(this.liveResetMins(d.gemini5hReset, stamp, now), this.liveResetMins(d.geminiWeeklyReset, stamp, now)) : Infinity;
    const cMin = cOk ? Math.min(this.liveResetMins(d.claude5hReset, stamp, now), this.liveResetMins(d.claudeWeeklyReset, stamp, now)) : Infinity;
    const mins = Math.min(gMin, cMin);
    const quotaStr = gOk
      ? `G ${d.gemini5h ?? "?"}% 5h`
      : cOk
        ? `C ${d.claudeWeekly ?? "?"}% wk`
        : "low";
    return { mins, resetStr: this.fmtResetMinutes(mins), quotaStr, ok: gOk || cOk };
  }

  maybeSuggestAccountSwitch(finishedAddr) {
    if (checking() || !this.poolAccounts || !this.poolTerminals) return;
    const snoozeUntil = Number(shared("agy.switchSnoozeUntil") ?? 0);
    if (Date.now() < snoozeUntil) return;

    const live = agents();
    const fromAgent = live.find((a) => a.address === finishedAddr);
    if (!fromAgent || !/command center/i.test(fromAgent.space_name ?? "")) return;
    const fromMeta = this.poolTerminals[finishedAddr];
    if (!fromMeta?.account) return;
    const fromSoon = this.soonestInfoForAccount(fromMeta.account);

    // Find best idle Command Center tab on a DIFFERENT account with sooner reset timer
    const candidates = live
      .filter((a) => a.address !== finishedAddr && a.status === "idle" && /command center/i.test(a.space_name ?? ""))
      .map((a) => {
        const meta = this.poolTerminals[a.address];
        if (!meta?.account || meta.account.toLowerCase() === fromMeta.account.toLowerCase()) return null;
        const soon = this.soonestInfoForAccount(meta.account);
        if (!soon.ok) return null;
        return { addr: a.address, tab: a.tab, pane: a.pane, account: meta.account, ...soon };
      })
      .filter(Boolean)
      .sort((a, b) => a.mins - b.mins);

    const best = candidates[0];
    if (!best) return;
    const noticeablySooner = best.mins + 15 < fromSoon.mins;
    if (!noticeablySooner) return;

    const focusBest = () => {
      if (best.tab) run("tab.select", { id: best.tab });
      if (best.pane) run("pane.focus", { pane: best.pane });
      else run("pane.focus", { terminal: best.addr });
      run("agent.focus", { terminal: best.addr });
    };

    setShared("agy.switchSnoozeUntil", Date.now() + 60 * 1000);
    if (shared("agy.autoSwitch") === true) {
      focusBest();
      exec("node", [AGY_POOL_SCRIPT, "handoff", finishedAddr, "--to", best.addr, "--reason", "reset"], { timeout: 20000 })
        .then(() => {
          focusBest();
          notify({
            title: `Auto-switched to ${best.account.split("@")[0]} (${best.addr})`,
            body: `Resets soonest (${best.resetStr}). Context handed off cleanly.`,
            level: "success",
            timeout: 5000,
          });
        })
        .catch(() => {});
      return;
    }

    openOverlay({
      mod: "account-switch",
      kind: "dialog",
      width: 540,
      height: 245,
      props: {
        fromAddr: finishedAddr,
        fromAccount: fromMeta.account,
        fromReset: fromSoon.resetStr,
        toAddr: best.addr,
        toTab: best.tab,
        toPane: best.pane,
        toAccount: best.account,
        toReset: best.resetStr,
        toQuota: best.quotaStr,
      },
    });
  }

  autoSyncPoolState(cx) {
    if (checking() || this.poolRefreshing || this.poolAutoSyncInFlight) return;
    this.poolAutoSyncInFlight = true;
    cx.spawn(async (cx2) => {
      try {
        await exec("node", [AGY_POOL_SCRIPT, "status"], { timeout: 15000 });
        const raw = await readTextFile(AGY_POOL_STATE_PATH);
        if (raw) {
          const parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
          if (parsed && parsed.accounts) {
            this.poolAccounts = parsed.accounts;
            this.poolTerminals = parsed.terminals ?? null;
            cx2.notify();
          }
        }
      } catch {}
      this.poolAutoSyncInFlight = false;
    });
  }

  pollPoolState(cx) {
    if (checking()) return;
    cx.spawn(async (cx2) => {
      try {
        const raw = await readTextFile(AGY_POOL_STATE_PATH);
        if (!raw) return;
        const parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
        if (parsed && parsed.accounts) {
          this.poolAccounts = parsed.accounts;
          this.poolTerminals = parsed.terminals ?? null;
          cx2.notify();
        }
      } catch {}
    });
  }

  refreshPoolState(cx) {
    if (checking() || this.poolRefreshing) return;
    this.poolRefreshing = true;
    cx.notify();
    cx.spawn(async (cx2) => {
      try {
        await exec("node", [AGY_POOL_SCRIPT, "status", "--refresh"], { timeout: 25000 });
        const raw = await readTextFile(AGY_POOL_STATE_PATH);
        if (raw) {
          const parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
          if (parsed && parsed.accounts) {
            this.poolAccounts = parsed.accounts;
            this.poolTerminals = parsed.terminals ?? null;
          }
        }
      } catch {}
      this.poolRefreshing = false;
      cx2.notify();
    });
  }

  runLiveSync(cx) {
    if (checking() || this.syncInFlight) return;
    this.syncInFlight = true;
    cx.spawn(async (cx2) => {
      try {
        await exec("python", [VOICE_SCRIPT, "sync-live"], { timeout: 15000 });
        const raw = await readTextFile(LIVE_BRIEFINGS_PATH);
        if (raw) {
          const parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
          if (parsed && parsed.terminals) {
            this.liveBriefings = parsed.terminals;
            this.liveBriefingsUpdatedAt = parsed.updatedAt ?? 0;
            cx2.notify();
          }
        }
      } catch {
        // silent fallback
      } finally {
        this.syncInFlight = false;
      }
    });
  }

  pollExternalState(cx) {
    cx.spawn(async (cx2) => {
      let dirty = false;
      const now = Date.now();
      try {
        const raw = await readTextFile(STATE_PATH);
        if (raw) {
          const data = JSON.parse(raw.replace(/^\uFEFF/, ""));
          if (data && data.speaker && data.until && now < data.until) {
            if (
              !this.externalSpeech ||
              this.externalSpeech.until !== data.until ||
              this.externalSpeech.speaker !== data.speaker
            ) {
              this.externalSpeech = data;
              this.slideStartedAt = now;
              this.slideFade = 0.3;
              dirty = true;
            }
          } else if (this.externalSpeech) {
            this.externalSpeech = null;
            this.slideStartedAt = now;
            dirty = true;
          }
        }
      } catch {
        // ignore
      }
      try {
        const rawDeck = await readTextFile(DECK_PATH);
        if (rawDeck) {
          const deck = JSON.parse(rawDeck.replace(/^\uFEFF/, ""));
          if (deck && (!deck.until || now < deck.until)) {
            if (
              !this.externalDeck ||
              this.externalDeck.until !== deck.until ||
              this.externalDeck.title !== deck.title
            ) {
              this.externalDeck = deck;
              this.slideStartedAt = now;
              this.slideFade = 0.3;
              dirty = true;
            }
          } else if (this.externalDeck) {
            this.externalDeck = null;
            dirty = true;
          }
        }
      } catch {
        // ignore
      }
      try {
        const rawLive = await readTextFile(LIVE_BRIEFINGS_PATH);
        if (rawLive) {
          const live = JSON.parse(rawLive.replace(/^\uFEFF/, ""));
          if (live && live.terminals && (live.updatedAt ?? 0) !== this.liveBriefingsUpdatedAt) {
            this.liveBriefings = live.terminals;
            this.liveBriefingsUpdatedAt = live.updatedAt ?? 0;
            dirty = true;
          }
        }
      } catch {
        // ignore
      }
      try {
        const rawHands = await readTextFile(HANDS_PATH);
        if (rawHands) {
          const h = JSON.parse(rawHands.replace(/^\uFEFF/, ""));
          const k = JSON.stringify(Object.keys(h || {}).sort());
          if (h && typeof h === "object" && k !== this.handsKey) {
            this.raisedHands = h;
            this.handsKey = k;
            dirty = true;
          }
        } else if (this.handsKey && this.handsKey !== "[]") {
          this.raisedHands = {};
          this.handsKey = "[]";
          dirty = true;
        }
      } catch {
        // ignore
      }
      try {
        const rawLast = await readTextFile(LAST_SPOKEN_PATH);
        if (rawLast) {
          const ls = JSON.parse(rawLast.replace(/^\uFEFF/, ""));
          if (ls && ls.ts && (!this.lastSpoken || this.lastSpoken.ts !== ls.ts)) {
            this.lastSpoken = ls;
            dirty = true;
          }
        }
      } catch {
        // ignore
      }
      try {
        const rawVs = await readTextFile(VOICE_STATUS_PATH);
        if (rawVs) {
          const vs = JSON.parse(rawVs.replace(/^\uFEFF/, ""));
          const fileActive = this.isVoiceStatusActive(vs, now);
          const curOpt = Boolean(this.voiceStatus?.optimistic && (now - (this.voiceStatus.ts ?? 0)) < 12000);
          if (fileActive) {
            if (!curOpt || (vs.ts ?? 0) >= (this.voiceStatus.ts ?? 0) - 150) {
              const changed =
                !this.voiceStatus ||
                this.voiceStatus.optimistic ||
                this.voiceStatus.ts !== vs.ts ||
                this.voiceStatus.stage !== vs.stage ||
                this.voiceStatus.hero !== vs.hero ||
                this.voiceStatus.pctFrom !== vs.pctFrom ||
                this.voiceStatus.pctTo !== vs.pctTo ||
                this.voiceStatus.durSec !== vs.durSec;
              if (changed) {
                this.voiceStatus = vs;
                dirty = true;
              }
            }
          } else if (this.voiceStatus && !curOpt) {
            this.voiceStatus = null;
            this.voiceMeterPeak = { hero: "", mode: "", pct: 0 };
            dirty = true;
          }
        }
      } catch {
        // ignore
      }
      if (dirty) cx2.notify();
      // When Auto-Talk is ON, politely drain queued done/reply updates one brother at a time (never overlapping!)
      if (this.autoTalk) this.drainNextHand(cx2);
    });
  }

  assignHeroes(items, metas) {
    const assignments = new Map();
    const used = new Set();
    for (const { agent } of items) {
      const saved = this.heroes[agent.address];
      if (saved && HERO_BY_ID.has(saved)) {
        const hero = HERO_BY_ID.get(saved);
        assignments.set(agent.address, hero);
        used.add(hero.id);
      }
    }
    for (const { agent } of items) {
      if (assignments.has(agent.address)) continue;
      const meta = metas.get(agent.address) ?? {};
      const hay = `${agent.space_name ?? ""} ${meta.detail ?? ""} ${meta.label ?? ""} ${agent.title ?? ""}`.toLowerCase();
      const matched = ROSTER.find((h) => !used.has(h.id) && h.keywords.some((kw) => hay.includes(kw)));
      if (matched) {
        assignments.set(agent.address, matched);
        used.add(matched.id);
      }
    }
    let cursor = 0;
    for (const { agent } of items) {
      if (assignments.has(agent.address)) continue;
      let hero = ROSTER.find((h) => !used.has(h.id));
      if (!hero) {
        hero = ROSTER[cursor % ROSTER.length];
        cursor++;
      }
      assignments.set(agent.address, hero);
      used.add(hero.id);
    }
    return assignments;
  }

  entryByHeroId(top, heroMap) {
    const map = new Map();
    for (const item of top) {
      const hero = heroMap.get(item.agent.address);
      if (!hero) continue;
      const prev = map.get(hero.id);
      if (!prev || item.agent.focused || urgency(item.state) > urgency(prev.state)) {
        map.set(hero.id, item);
      }
    }
    return map;
  }

  isTalking(heroId, now) {
    if (this.externalSpeech && this.externalSpeech.speaker === heroId && now < (this.externalSpeech.until ?? 0)) {
      return true;
    }
    return Boolean(
      this.voiceStatus?.stage === "speaking" &&
      this.voiceStatus.hero === heroId &&
      this.isVoiceStatusActive(this.voiceStatus, now),
    );
  }

  isAnyTalking(now) {
    if (this.externalSpeech && now < (this.externalSpeech.until ?? 0)) return true;
    return Boolean(
      this.voiceStatus?.stage === "speaking" &&
      this.isVoiceStatusActive(this.voiceStatus, now),
    );
  }

  isVoiceStatusActive(vs, now) {
    if (!vs || !vs.stage || vs.stage === "idle" || !vs.hero) return false;
    if (vs.stage === "speaking") {
      const durMs = (Math.max(1.0, vs.durSec || 3.0) + 0.5) * 1000;
      const started = vs.startedAt ?? vs.ts ?? now;
      return now - started <= durMs;
    }
    return now - (vs.ts ?? now) < 25000;
  }

  startOptimisticVoiceLoad(heroId, text, cx) {
    const now = Date.now();
    const estEta = clamp(0.95 + String(text || "").length * 0.015, 1.2, 4.2);
    this.voiceStatus = {
      stage: "loading",
      hero: heroId,
      label: `${SHORT_NAME[heroId] ?? heroId} · loading`,
      pct: 4,
      pctFrom: 4,
      pctTo: 95,
      durSec: 0,
      etaSec: estEta,
      startedAt: now,
      ts: now,
      optimistic: true,
    };
    this.voiceMeterPeak = { hero: heroId, mode: "loading", pct: 0.04 };
    cx.notify();
  }

  speakGreeting(heroId, text, cx) {
    if (checking() || !text) return;
    this.startOptimisticVoiceLoad(heroId, text, cx);
    cx.spawn(async (cx2) => {
      try {
        await exec("python", [VOICE_SCRIPT, "speak", heroId, text], { timeout: 25000 });
      } catch {
        // silent fallback
      } finally {
        if (this.voiceStatus?.optimistic && this.voiceStatus.hero === heroId) {
          this.voiceStatus = null;
          this.voiceMeterPeak = { hero: "", mode: "", pct: 0 };
          cx2.notify();
        }
      }
    });
  }

  triggerTaskSummary(heroId, entry, meta, cx) {
    if (checking()) return;
    const addr = entry.agent.address;
    const now = Date.now();
    const last = this.lastBriefed.get(addr) ?? 0;
    if (now - last < 20000) return;
    this.lastBriefed.set(addr, now);
    const spaceName = entry.agent.space_name || "workspace";
    const taskTitle = meta?.detail || meta?.label || "Task update";
    const args = [VOICE_SCRIPT, "summarize", heroId, addr, spaceName, taskTitle];
    if (!this.autoTalk) args.push("--queue");
    cx.spawn(async () => {
      try {
        await exec("python", args, { timeout: 55000 });
      } catch {
        // silent fallback
      }
    });
  }

  answerRaisedHand(heroId, cx) {
    if (checking()) return;
    const spokenHint = this.raisedHands[heroId]?.spoken || "";
    const copy = { ...this.raisedHands };
    delete copy[heroId];
    this.raisedHands = copy;
    this.handsKey = JSON.stringify(Object.keys(copy).sort());
    this.answeringHandUntil = Date.now() + 9000;
    this.startOptimisticVoiceLoad(heroId, spokenHint, cx);
    cx.spawn(async (cx2) => {
      try {
        await exec("python", [VOICE_SCRIPT, "answer-hand", heroId], { timeout: 30000 });
      } catch {
        // silent fallback
      } finally {
        if (this.voiceStatus?.optimistic && this.voiceStatus.hero === heroId) {
          this.voiceStatus = null;
          this.voiceMeterPeak = { hero: "", mode: "", pct: 0 };
          cx2.notify();
        }
      }
    });
  }

  drainNextHand(cx) {
    if (!this.autoTalk || checking()) return;
    const now = Date.now();
    if (this.isAnyTalking(now) || this.isVoiceStatusActive(this.voiceStatus, now) || now < this.answeringHandUntil) return;
    const keys = Object.keys(this.raisedHands).filter((hid) => {
      const k = this.raisedHands[hid]?.kind;
      return k !== "question";
    });
    if (keys.length === 0) return;
    // Play oldest queued update first!
    keys.sort((a, b) => (this.raisedHands[a]?.ts ?? 0) - (this.raisedHands[b]?.ts ?? 0));
    this.answerRaisedHand(keys[0], cx);
  }

  replayLastSpoken(cx) {
    if (checking()) return;
    cx.spawn(async () => {
      try {
        await exec("python", [VOICE_SCRIPT, "replay"], { timeout: 20000 });
      } catch {
        // silent fallback
      }
    });
  }

  toggleAutoTalk(cx) {
    this.autoTalk = !this.autoTalk;
    try {
      localStorage.setItem("anime-hq.autoTalk", this.autoTalk ? "1" : "0");
    } catch {
      // ignore
    }
    cx.notify();
    if (this.autoTalk) {
      this.drainNextHand(cx);
    }
  }

  renderHeroVoiceMeter(rect, now) {
    const vs = this.voiceStatus;
    if (!this.isVoiceStatusActive(vs, now)) return null;
    const seat = SEATS.find((s) => s.id === vs.hero);
    if (!seat) return null;

    const elapsedSec = Math.max(0, (now - (vs.startedAt ?? vs.ts ?? now)) / 1000);
    const isSpeaking = vs.stage === "speaking";

    let pct = 0.04;
    let remSec = 0;
    if (isSpeaking) {
      const dur = Math.max(1.0, vs.durSec || 3.0);
      pct = clamp(elapsedSec / dur, 0.02, 1.0);
      remSec = Math.max(0, dur - elapsedSec);
      this.voiceMeterPeak = { hero: vs.hero, mode: "speaking", pct };
    } else {
      const fromPct = clamp((vs.pctFrom ?? vs.pct ?? 4) / 100, 0.03, 0.92);
      const toPct = clamp((vs.pctTo ?? 95) / 100, fromPct + 0.05, 0.96);
      const eta = Math.max(0.6, vs.etaSec || 2.0);
      const u = elapsedSec / eta;
      const rawPct =
        u <= 1.0
          ? fromPct + (toPct - fromPct) * (1 - Math.pow(1 - u, 1.85))
          : toPct + (Math.min(0.97, toPct + 0.035) - toPct) * (1 - Math.exp(-(u - 1.0) * 0.65));
      if (this.voiceMeterPeak.hero === vs.hero && this.voiceMeterPeak.mode === "loading") {
        pct = Math.max(rawPct, this.voiceMeterPeak.pct);
      } else {
        pct = rawPct;
      }
      this.voiceMeterPeak = { hero: vs.hero, mode: "loading", pct };
      remSec = Math.max(0, eta - elapsedSec);
    }

    const sc = rect.w / SCENE_W;
    const gap = Math.max(2.5, 5.0 * sc);
    const x0 = rect.x + seat.bx0 * rect.w;
    const y0 = rect.y + seat.by0 * rect.h + gap;
    const x1 = rect.x + seat.bx1 * rect.w;
    const y1 = rect.y + seat.by1 * rect.h + gap;
    const barH = clamp(3.6 * sc, 2.6, 4.4);
    const pad = 5;

    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1);
    const maxY = Math.max(y0, y1);
    const boxX = Math.floor(minX - pad);
    const boxY = Math.floor(minY - pad);
    const boxW = Math.max(16, Math.ceil(maxX - minX + pad * 2));
    const boxH = Math.max(14, Math.ceil(maxY - minY + barH + pad * 2));

    const midX = (x0 + x1) / 2;
    const labelW = Math.max(58, Math.ceil(maxX - minX + 16));
    const labelLeft = Math.round(midX - labelW / 2);
    const labelTop = Math.round(maxY + barH + 1);
    const labelSize = clamp(8.0 * sc, 6.8, 8.8);
    const labelText = isSpeaking ? "speaking" : "loading";
    const labelColor = isSpeaking ? "#bbf7d0" : "#bae6fd";

    const wrapX = Math.min(boxX, labelLeft);
    const wrapY = boxY;
    const wrapR = Math.max(boxX + boxW, labelLeft + labelW);
    const wrapB = Math.max(boxY + boxH, labelTop + Math.ceil(labelSize * 1.5));
    const wrapW = Math.max(20, wrapR - wrapX);
    const wrapH = Math.max(20, wrapB - wrapY);

    const trackCol = "#090d1678";
    const glowCol = isSpeaking ? "#22c55e48" : "#38bdf844";
    const fillBg = isSpeaking
      ? Background.linear_gradient(90, "#16a34a", "#4ade80")
      : Background.linear_gradient(90, "#0284c7", "#38bdf8");
    const tipCol = isSpeaking ? "#dcfce7e6" : "#e0f2fee0";
    const tipSpan = isSpeaking ? 0.09 : 0.11;

    const p0x = x0 - boxX;
    const p0y = y0 - boxY + barH / 2;
    const p1x = x1 - boxX;
    const p1y = y1 - boxY + barH / 2;
    const dx = p1x - p0x;
    const dy = p1y - p0y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    const buildRibbon = (tA, tB, thickness) => {
      const aX = p0x + dx * tA;
      const aY = p0y + dy * tA;
      const bX = p0x + dx * tB;
      const bY = p0y + dy * tB;
      const half = thickness / 2;
      const ox = nx * half;
      const oy = ny * half;
      return PathBuilder.fill()
        .move_to(aX - ox, aY - oy)
        .line_to(bX - ox, bY - oy)
        .line_to(bX + ox, bY + oy)
        .line_to(aX + ox, aY + oy)
        .close()
        .build();
    };

    const paint = globalThis.window?.paint_path;
    const barLayer = typeof paint === "function"
      ? div()
          .absolute()
          .left(boxX - wrapX)
          .top(boxY - wrapY)
          .w(boxW)
          .h(boxH)
          .child(paint(buildRibbon(0, 1, barH), trackCol).absolute().top(0).left(0).size_full())
          .child(paint(buildRibbon(0, pct, barH + 4.5), glowCol).absolute().top(0).left(0).size_full())
          .child(paint(buildRibbon(0, pct, barH), fillBg).absolute().top(0).left(0).size_full())
          .child(paint(buildRibbon(Math.max(0, pct - tipSpan), pct, barH), tipCol).absolute().top(0).left(0).size_full())
      : div()
          .absolute()
          .left(Math.round(minX - wrapX))
          .top(Math.round((y0 + y1) / 2 - wrapY))
          .w(Math.max(12, Math.round(maxX - minX)))
          .h(Math.round(barH))
          .rounded(2)
          .bg(trackCol)
          .overflow_hidden()
          .child(div().w(Math.max(3, Math.round((maxX - minX) * pct))).h_full().rounded(2).bg(fillBg));

    const heroName = SHORT_NAME[vs.hero] ?? vs.hero;
    const tip = isSpeaking
      ? `${heroName} · speaking (${remSec.toFixed(1)}s left)`
      : `${heroName} · loading (~${Math.max(0.2, remSec).toFixed(1)}s)`;

    return div()
      .id("wr-hero-voice-meter")
      .absolute()
      .left(wrapX)
      .top(wrapY)
      .w(wrapW)
      .h(wrapH)
      .tooltip(tip)
      .child(barLayer)
      .child(
        div()
          .absolute()
          .left(labelLeft - wrapX)
          .top(labelTop - wrapY + 1)
          .w(labelW)
          .flex()
          .justify_center()
          .text_size(labelSize)
          .font_semibold()
          .text_color("#05070dcc")
          .child(labelText),
      )
      .child(
        div()
          .absolute()
          .left(labelLeft - wrapX)
          .top(labelTop - wrapY)
          .w(labelW)
          .flex()
          .justify_center()
          .text_size(labelSize)
          .font_semibold()
          .text_color(labelColor)
          .child(labelText),
      );
  }

  renderControlStrip() {
    // Sleek minimal floating controls tucked cleanly into the empty bottom-left corner of the War Room
    return h_flex()
      .id("wr-voice-controls")
      .absolute()
      .left(10)
      .bottom(10)
      .h(20)
      .items_center()
      .gap(5)
      .child(
        div()
          .id("wr-autotalk-btn")
          .px(6)
          .py(1.5)
          .rounded(4)
          .bg(this.autoTalk ? "#064e3bcc" : "#0b0e15bb")
          .border_1()
          .border_color(this.autoTalk ? "#10b98188" : "#33415588")
          .text_size(8.8)
          .font_medium()
          .text_color(this.autoTalk ? "#6ee7b7" : "#94a3b8")
          .cursor_pointer()
          .tooltip(
            this.autoTalk
              ? "Auto-Talk is ON — agents speak automatically when done"
              : "Auto-Talk is OFF — brothers' name tents glow when ready to speak",
          )
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.toggleAutoTalk(cx);
          })
          .child(this.autoTalk ? "Auto-Talk" : "Muted"),
      )
      .child(
        div()
          .id("wr-replay-btn")
          .px(6)
          .py(1.5)
          .rounded(4)
          .bg("#0b0e15aa")
          .border_1()
          .border_color("#33415566")
          .text_size(8.8)
          .font_medium()
          .text_color(this.lastSpoken ? "#cbd5e1" : "#64748b")
          .cursor_pointer()
          .tooltip(
            this.lastSpoken?.text
              ? `Repeat ${SHORT_NAME[this.lastSpoken.hero] ?? this.lastSpoken.hero}: "${this.lastSpoken.text.slice(0, 70)}"`
              : "Repeat the latest spoken update",
          )
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.replayLastSpoken(cx);
          })
          .child("Repeat"),
      );
  }

  summonHero(hero) {
    run("tab.new", {
      name: `${hero.name} · ${hero.shortRole}`,
      argv: ["agy", "--dangerously-skip-permissions"],
      focus: true,
    });
  }

  renderSmallLogo(spaceName, size) {
    const icon = spaceIcon(spaceName);
    if (!icon) return null;
    const needsLight = DARK_MODE_WHITE_BG.has((spaceName || "").toLowerCase());
    return div()
      .size(size)
      .rounded(3)
      .overflow_hidden()
      .flex_none()
      .when(needsLight, (el) => el.bg("#ffffff").p(1))
      .child(image(icon).size_full());
  }

  renderSmallSpeakerTag(speakerId, status, u) {
    const name = SHORT_NAME[speakerId] ?? speakerId;
    const dotColor = status === "speaking" ? PPT.green : statusDotColor(status);
    return h_flex()
      .items_center()
      .gap(Math.round(3.5 * u))
      .flex_none()
      .child(
        div()
          .size(Math.round(15 * u))
          .rounded_full()
          .overflow_hidden()
          .border(1)
          .border_color(PPT.line)
          .child(image(`mods/anime-hq/sprites/ppt/ppt-face-${speakerId}.png`).size_full()),
      )
      .child(
        div()
          .text_size(7.2 * u)
          .font_bold()
          .text_color(PPT.ink)
          .child(name),
      )
      .child(div().size(Math.round(4.5 * u)).rounded_full().bg(dotColor));
  }

  renderOpenChart(bars, primaryColor, altColor, u, chartW, chartH, title) {
    const maxVal = Math.max(1, ...bars.map((b) => b.value));
    const maxBarH = Math.max(14, Math.round(chartH - 30 * u));
    const colW = Math.max(11, Math.floor((chartW - 8 * u) / Math.max(1, bars.length)) - 6 * u);

    return v_flex()
      .w(chartW)
      .flex_1()
      .min_h(0)
      .justify_between()
      .child(
        div()
          .text_size(6.6 * u)
          .font_bold()
          .text_color(PPT.body)
          .child(title || "METRICS"),
      )
      .child(
        h_flex()
          .w_full()
          .flex_1()
          .items_end()
          .justify_around()
          .pt(Math.round(4 * u))
          .pb(Math.round(2 * u))
          .border_b(1)
          .border_color("#cbd5e1")
          .children(
            bars.map((b, i) => {
              const bh = b.value > 0 ? Math.max(5, Math.round((b.value / maxVal) * maxBarH)) : 2;
              const color = b.color || (i === 0 ? primaryColor : i === 1 ? altColor : i === 2 ? PPT.body : PPT.muted);
              return v_flex()
                .items_center()
                .gap(1)
                .child(
                  div()
                    .text_size(7.0 * u)
                    .font_bold()
                    .text_color(PPT.ink)
                    .child(b.value >= 1000 ? `${(b.value / 1000).toFixed(1)}k` : String(b.value)),
                )
                .child(div().w(colW).h(bh).bg(color));
            }),
          ),
      )
      .child(
        h_flex()
          .w_full()
          .pt(Math.round(2 * u))
          .justify_around()
          .children(
            bars.map((b) =>
              div()
                .text_size(6.4 * u)
                .font_semibold()
                .text_color(PPT.body)
                .child(b.label.length > 8 ? b.label.slice(0, 8) : b.label),
            ),
          ),
      );
  }

  buildSlides(heroEntries, metas, now) {
    // 1. Live CLI reply / finished-task Results Summary takes over immediately!
    const activeDeck = this.externalDeck && (!this.externalDeck.until || now < this.externalDeck.until)
      ? this.externalDeck
      : null;
    const activeSpeech = this.externalSpeech && now < (this.externalSpeech.until ?? 0) && this.externalSpeech.text
      ? this.externalSpeech
      : null;

    if (activeDeck && (activeDeck.points?.length || activeDeck.stats?.length || activeDeck.chart?.length)) {
      const spId = activeDeck.speaker || activeSpeech?.speaker || "jacob";
      const spSpace = activeDeck.space || heroEntries.get(spId)?.agent?.space_name || "workspace";
      return [
        {
          type: "detail",
          space: spSpace,
          kicker: (activeDeck.kicker || "RESULTS SUMMARY").split("·")[0].trim(),
          speaker: spId,
          status: "speaking",
          title: activeDeck.title || "Briefing Update",
          subtitle: activeDeck.subtitle || "",
          points: (activeDeck.points ?? []).slice(0, 4),
          stats: (activeDeck.stats ?? []).slice(0, 3),
          chart: (activeDeck.chart ?? []).slice(0, 4),
          chartTitle: activeDeck.chartTitle || "RESULTS",
          footerLeft: activeDeck.footer || "Live briefing",
        },
      ];
    }

    if (activeSpeech) {
      const spId = activeSpeech.speaker || "jacob";
      const spSpace = heroEntries.get(spId)?.agent?.space_name || "workspace";
      const pts = splitToPoints(activeSpeech.text);
      return [
        {
          type: "detail",
          space: spSpace,
          kicker: "LIVE RESPONSE",
          speaker: spId,
          status: "speaking",
          title: pts.length > 1 ? "Key Points" : "Update",
          subtitle: "",
          points: pts,
          stats: [],
          chart: [],
          chartTitle: "",
          footerLeft: "Speaking live",
        },
      ];
    }

    // 2. Smart Prompt / Agenda Slide: whenever Jacob sends a fresh prompt in the focused CLI, show it on the TV!
    let freshestPrompt = null;
    for (const [hid, entry] of heroEntries.entries()) {
      const addr = entry.agent.address;
      const live = this.liveBriefings[addr] ?? {};
      if (live.promptText && live.promptTs && (now - live.promptTs) < PROMPT_PIN_MS) {
        if (!freshestPrompt || live.promptTs > freshestPrompt.ts || (entry.agent.focused && !freshestPrompt.focused)) {
          freshestPrompt = {
            ts: live.promptTs,
            focused: Boolean(entry.agent.focused),
            space: entry.agent.space_name || "workspace",
            task: live.task || "",
            text: live.promptText,
            points: live.promptPoints?.length ? live.promptPoints : splitToPoints(live.promptText),
            owner: hid,
          };
        }
      }
    }
    const slides = [];
    const promptSlide = freshestPrompt
      ? {
          type: "prompt",
          space: freshestPrompt.space,
          kicker: "CURRENT REQUEST",
          speaker: "jacob",
          status: "speaking",
          title: freshestPrompt.task || "Active Briefing",
          body: freshestPrompt.text.length > 155 ? `${freshestPrompt.text.slice(0, 152).trim()}…` : freshestPrompt.text,
          footerLeft: `${SHORT_NAME[freshestPrompt.owner] ?? freshestPrompt.owner} reviewing`,
        }
      : null;

    // 3. Real active/recent project workstreams ONLY (zero idle PowerShell repos!)
    const active = [];
    const bySpace = new Map();
    for (const [hid, entry] of heroEntries.entries()) {
      const st = entry.state;
      if (st !== "working" && st !== "blocked" && st !== "done") continue;
      const addr = entry.agent.address;
      const meta = metas.get(addr) ?? {};
      const space = entry.agent.space_name || "workspace";
      const live = this.liveBriefings[addr] ?? {};
      const task = live.task || meta.detail || meta.label || "Active session";
      const item = {
        hid,
        addr,
        entry,
        state: st,
        space,
        task,
        live,
        headline: live.headline || task,
        subtitle: live.subtitle || (live.lastCommit ? live.lastCommit : live.branch ? `Branch: ${live.branch}` : ""),
        progressRows: live.progressRows ?? [],
        points: (live.points ?? []).filter((p) => p.toLowerCase() !== (live.headline || task).toLowerCase()).slice(0, 3),
        stats: live.stats ?? [],
        chart: (live.chart ?? []).length >= 2 ? live.chart : [],
        chartTitle: live.chartTitle || "BREAKDOWN",
      };
      active.push(item);
      const prev = bySpace.get(space) ?? { space, count: 0, working: 0, changed: 0, commits: 0 };
      prev.count += 1;
      if (st === "working") prev.working += 1;
      prev.changed += Number(live.changedFiles || 0);
      prev.commits += Number(live.commitsToday || 0);
      bySpace.set(space, prev);
    }
    active.sort((a, b) => urgency(b.state) - urgency(a.state));

    if (active.length === 0) {
      return [{ type: "standby" }];
    }

    // Smart context-aware slide list: Agenda (if fresh) + Overview + Focused/Active detail slides!
    const spaceList = [...bySpace.values()];
    const focusedItem = active.find((a) => a.entry.agent.focused) ?? active[0];
    const blockedItem = active.find((a) => a.state === "blocked") ?? null;

    // If Jacob just sent a fresh prompt AND isn't manually cycling, pin the Agenda slide right on the TV!
    if (promptSlide && now >= this.manualSlideUntil) {
      return [promptSlide];
    }
    if (blockedItem && now >= this.manualSlideUntil) {
      return [
        {
          type: "detail",
          space: blockedItem.space,
          kicker: "ACTION NEEDED",
          speaker: blockedItem.hid,
          status: "blocked",
          title: blockedItem.headline,
          subtitle: blockedItem.subtitle,
          points: blockedItem.points,
          stats: blockedItem.stats,
          chart: blockedItem.chart,
          chartTitle: blockedItem.chartTitle,
          footerLeft: `Waiting for input · ${blockedItem.space}`,
          pane: blockedItem.entry.agent.pane,
        },
      ];
    }

    const workingProgress = active.filter((a) => a.state === "working" && (a.progressRows?.length ?? 0) >= 1);
    const makeDetailSlide = (item) => {
      const gitFooter = item.live.branch
        ? `${item.live.branch}${item.live.changedFiles ? ` · ${item.live.changedFiles} modified` : ""}${item.live.commitsToday ? ` · ${item.live.commitsToday} commits today` : ""}`
        : item.task;
      return {
        type: "detail",
        space: item.space,
        kicker: item.state === "done" ? "COMPLETED" : item.state === "blocked" ? "ACTION NEEDED" : "IN PROGRESS",
        speaker: item.hid,
        status: item.state,
        title: item.headline,
        subtitle: item.subtitle,
        progressRows: item.progressRows,
        points: item.points,
        stats: item.stats,
        chart: item.chart,
        chartTitle: item.chartTitle,
        footerLeft: gitFooter,
        pane: item.entry.agent.pane,
      };
    };

    if (promptSlide) slides.push(promptSlide);
    // Prioritize active progress-bar jobs before Overview so live progress is immediately visible on the TV!
    for (const item of workingProgress) {
      slides.push(makeDetailSlide(item));
    }

    // ONLY show Overview slide when 2+ projects are active (never a pointless 1-bar red square!)
    if (spaceList.length >= 2) {
      slides.push({
        type: "overview",
        space: focusedItem?.space || spaceList[0]?.space || "workspace",
        title: spaceList.map((s) => s.space).slice(0, 2).join(" & "),
        items: active.slice(0, 4),
        bars: spaceList.slice(0, 4).map((s) => ({
          label: s.space.toLowerCase().includes("dawah") ? "Dawah" : s.space.toLowerCase().includes("workspace") ? "mHouse" : s.space.slice(0, 8),
          value: s.changed > 0 ? s.changed : s.count,
          color: projectTheme(s.space).primary,
        })),
        barTitle: spaceList.some((s) => s.changed > 0) ? "CHANGED FILES" : "ACTIVE TASKS",
        totalProjects: spaceList.length,
        running: active.filter((a) => a.state === "working").length,
        done: active.filter((a) => a.state === "done").length,
      });
    }

    // Remaining detail slides (focused item first among remaining items)
    const remaining = [focusedItem, ...active.filter((a) => a !== focusedItem)].filter(
      (item) => item && !workingProgress.includes(item),
    );
    for (const item of remaining) {
      slides.push(makeDetailSlide(item));
    }

    return slides;
  }

  renderTvPresentation(heroEntries, metas, rect, now) {
    const { x: imgX, y: imgY, w: imgW, h: imgH } = rect;
    const tvX = Math.round(imgX + TV_SCREEN.x * imgW);
    const tvY = Math.round(imgY + TV_SCREEN.y * imgH);
    const tvW = Math.round(TV_SCREEN.w * imgW);
    const tvH = Math.round(TV_SCREEN.h * imgH);

    const u = clamp(tvW / 320, 0.86, 1.45);
    const slides = this.buildSlides(heroEntries, metas, now);
    const idx = slides.length > 0 ? this.slideIndex % slides.length : 0;
    const slide = slides[idx];
    const progress = slides.length > 1 ? clamp((now - this.slideStartedAt) / SLIDE_INTERVAL_MS, 0, 1) : 1;
    const th = projectTheme(slide.space);
    const footerH = Math.round(16 * u);
    const headerH = Math.round(21 * u);
    const bodyH = Math.max(60, tvH - headerH - footerH - 3);

    let deckBody = null;
    if (slide.type === "standby") {
      deckBody = v_flex()
        .size_full()
        .bg(PPT.paper)
        .px(Math.round(16 * u))
        .py(Math.round(14 * u))
        .justify_center()
        .gap(Math.round(4 * u))
        .child(div().w(Math.round(22 * u)).h(2).bg(PPT.ink))
        .child(div().text_size(12.5 * u).font_bold().text_color(PPT.ink).child("Ready for next task"))
        .child(div().text_size(8.0 * u).text_color(PPT.body).child("Active sessions and live takeaways appear automatically here."));
    } else if (slide.type === "overview") {
      const rightW = Math.round(tvW * 0.30);
      const header = h_flex()
        .w_full()
        .h(headerH)
        .px(Math.round(10 * u))
        .items_center()
        .justify_between()
        .border_b(1)
        .border_color(PPT.line)
        .bg(PPT.paper)
        .flex_none()
        .child(
          h_flex()
            .items_center()
            .gap(Math.round(5 * u))
            .child(div().w(Math.round(7 * u)).h(Math.round(7 * u)).rounded(1).bg(th.primary))
            .child(div().text_size(7.0 * u).font_bold().text_color(PPT.ink).child("ACTIVE BRIEFING"))
            .child(div().text_size(6.6 * u).text_color(PPT.muted).child("·"))
            .child(div().text_size(6.8 * u).font_semibold().text_color(PPT.body).child(slide.title)),
        )
        .child(
          h_flex()
            .items_center()
            .gap(Math.round(6 * u))
            .child(div().text_size(6.6 * u).font_bold().text_color(th.primary).child(`${slide.totalProjects} PROJ`))
            .child(div().text_size(6.6 * u).font_bold().text_color(PPT.amber).child(`${slide.running} LIVE`))
            .when(slide.done > 0, (el) =>
              el.child(div().text_size(6.6 * u).font_bold().text_color(PPT.green).child(`${slide.done} DONE`)),
            ),
        );

      const inner = h_flex()
        .w_full()
        .h(bodyH)
        .px(Math.round(11 * u))
        .py(Math.round(7 * u))
        .gap(Math.round(10 * u))
        .items_stretch()
        .child(
          // Compact agenda table with real tiny Spaces icons + deduplicated crisp live headlines!
          v_flex()
            .flex_1()
            .min_w(0)
            .justify_between()
            .children(
              slide.items.map((item, ri) => {
                const it = projectTheme(item.space);
                const smallLogo = this.renderSmallLogo(item.space, Math.round(12 * u));
                const hasRowProg = Boolean(item.progressRows?.length);
                const rowProgTot = hasRowProg ? item.progressRows.reduce((acc, r) => acc + (r.total || 0), 0) : 0;
                const rowProgDone = hasRowProg ? item.progressRows.reduce((acc, r) => acc + (r.done || 0), 0) : 0;
                const rowProgPct = rowProgTot > 0 ? clamp(rowProgDone / rowProgTot, 0, 1) : 0;
                const firstSub = hasRowProg
                  ? item.progressRows.map((r) => `${r.label} ${r.done}/${r.total}`).join(" · ")
                  : (item.points.find((p) => p.toLowerCase() !== item.headline.toLowerCase()) || "");
                const miniTrackW = Math.round(tvW * 0.42);
                const miniFillW = hasRowProg ? Math.max(3, Math.round(miniTrackW * rowProgPct)) : 0;
                return h_flex()
                  .w_full()
                  .flex_1()
                  .min_w(0)
                  .items_center()
                  .justify_between()
                  .gap(Math.round(6 * u))
                  .when(ri > 0, (el) => el.border_t(1).border_color(PPT.line))
                  .child(
                    h_flex()
                      .flex_1()
                      .min_w(0)
                      .items_center()
                      .gap(Math.round(5 * u))
                      .when(Boolean(smallLogo), (el) => el.child(smallLogo))
                      .child(
                        v_flex()
                          .flex_1()
                          .min_w(0)
                          .gap(Math.round(1.5 * u))
                          .child(
                            div()
                              .text_size(8.2 * u)
                              .font_bold()
                              .text_color(PPT.ink)
                              .truncate()
                              .child(item.headline),
                          )
                          .when(Boolean(firstSub), (el) =>
                            el.child(
                              div()
                                .text_size(6.8 * u)
                                .text_color(PPT.body)
                                .truncate()
                                .child(firstSub),
                            ),
                          )
                          .when(hasRowProg, (el) =>
                            el.child(
                              div()
                                .w(miniTrackW)
                                .h(Math.round(3 * u))
                                .rounded(2)
                                .bg("#e2e8f0")
                                .overflow_hidden()
                                .child(div().w(miniFillW).h_full().rounded(2).bg(rowProgPct >= 0.995 ? PPT.green : it.primary)),
                            ),
                          ),
                      ),
                  )
                  .child(
                    h_flex()
                      .items_center()
                      .gap(Math.round(3 * u))
                      .flex_none()
                      .child(div().size(Math.round(4.5 * u)).rounded_full().bg(statusDotColor(item.state)))
                      .child(div().text_size(6.4 * u).font_bold().text_color(it.primary).child(statusShort(item.state))),
                  );
              }),
            ),
        )
        .child(
          v_flex()
            .w(rightW)
            .flex_none()
            .pl(Math.round(8 * u))
            .border_l(1)
            .border_color(PPT.line)
            .child(this.renderOpenChart(slide.bars, th.primary, th.barAlt, u, rightW - Math.round(8 * u), bodyH - 12, slide.barTitle)),
        );

      deckBody = v_flex()
        .size_full()
        .bg(PPT.paper)
        .child(div().w_full().h(3).bg(th.primary).flex_none())
        .child(header)
        .child(inner)
        .child(
          h_flex()
            .w_full()
            .h(footerH)
            .px(Math.round(11 * u))
            .items_center()
            .justify_between()
            .bg(PPT.footer)
            .border_t(1)
            .border_color(PPT.line)
            .flex_none()
            .child(div().text_size(6.4 * u).font_semibold().text_color(PPT.body).child("Auto-synced from active CLIs"))
            .child(div().text_size(6.8 * u).font_bold().text_color(th.primary).child(`${idx + 1} / ${slides.length}`)),
        );
    } else if (slide.type === "prompt") {
      // Calm, clean executive directive slide — pure quote/agenda with generous breathing room, zero chopped bullets!
      const smallLogo = this.renderSmallLogo(slide.space, Math.round(13 * u));
      const header = h_flex()
        .w_full()
        .h(headerH)
        .px(Math.round(12 * u))
        .items_center()
        .justify_between()
        .bg(th.soft)
        .border_b(1)
        .border_color(PPT.line)
        .flex_none()
        .child(
          h_flex()
            .items_center()
            .gap(Math.round(5 * u))
            .when(Boolean(smallLogo), (el) => el.child(smallLogo))
            .child(div().text_size(7.0 * u).font_bold().text_color(th.primary).child(slide.kicker)),
        )
        .child(this.renderSmallSpeakerTag(slide.speaker, "speaking", u));

      const inner = h_flex()
        .w_full()
        .h(bodyH)
        .px(Math.round(18 * u))
        .py(Math.round(12 * u))
        .gap(Math.round(11 * u))
        .items_center()
        .child(div().w(3).h(Math.round(bodyH * 0.56)).rounded(2).bg(th.primary).flex_none())
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(Math.round(4 * u))
            .child(
              div()
                .text_size(7.2 * u)
                .font_bold()
                .text_color(PPT.body)
                .child(slide.title.toUpperCase()),
            )
            .child(
              div()
                .w_full()
                .text_size(9.4 * u)
                .line_height(1.26)
                .text_color(PPT.ink)
                .child(slide.body),
            ),
        );

      deckBody = v_flex()
        .size_full()
        .bg(PPT.paper)
        .child(div().w_full().h(3).bg(th.primary).flex_none())
        .child(header)
        .child(inner)
        .child(
          h_flex()
            .w_full()
            .h(footerH)
            .px(Math.round(12 * u))
            .items_center()
            .justify_between()
            .bg(PPT.footer)
            .border_t(1)
            .border_color(PPT.line)
            .flex_none()
            .child(div().text_size(6.4 * u).font_semibold().text_color(PPT.body).child(slide.footerLeft))
            .child(div().text_size(6.8 * u).font_bold().text_color(th.primary).child(slide.space)),
        );
    } else {
      // Dynamic brand-themed project / results / live-reply slide — ZERO REPETITION!
      const smallLogo = this.renderSmallLogo(slide.space, Math.round(13 * u));
      const hasProg = slide.progressRows && slide.progressRows.length >= 1;
      const hasChart = !hasProg && slide.chart && slide.chart.length >= 2;
      const hasStats = slide.stats && slide.stats.length > 0;
      const hasRightCol = hasStats || hasChart;
      const rightW = Math.round(tvW * (hasProg ? 0.27 : 0.34));

      const header = h_flex()
        .w_full()
        .h(headerH)
        .px(Math.round(11 * u))
        .items_center()
        .justify_between()
        .bg(th.soft)
        .border_b(1)
        .border_color(PPT.line)
        .flex_none()
        .child(
          h_flex()
            .items_center()
            .gap(Math.round(5 * u))
            .when(Boolean(smallLogo), (el) => el.child(smallLogo))
            .child(div().text_size(7.0 * u).font_bold().text_color(th.primary).child(slide.space.toUpperCase()))
            .child(div().text_size(6.6 * u).text_color(PPT.muted).child("/"))
            .child(div().text_size(6.8 * u).font_bold().text_color(PPT.body).child(slide.kicker)),
        )
        .child(this.renderSmallSpeakerTag(slide.speaker, slide.status, u));

      const leftBody = hasProg
        ? v_flex()
            .w_full()
            .flex_1()
            .justify_center()
            .gap(Math.round(3.5 * u))
            .pt(Math.round(2 * u))
            .children(
              slide.progressRows.map((pr) => {
                const trackW = Math.round(tvW * 0.62 - 18 * u);
                const barFillW = Math.max(4, Math.round(trackW * clamp(pr.pct / 100, 0, 1)));
                return v_flex()
                  .w_full()
                  .gap(Math.round(1.5 * u))
                  .child(
                    h_flex()
                      .w_full()
                      .items_center()
                      .justify_between()
                      .child(div().text_size(7.3 * u).font_bold().text_color(PPT.ink).child(pr.label))
                      .child(
                        h_flex()
                          .items_center()
                          .gap(Math.round(4 * u))
                          .child(
                            div()
                              .text_size(6.6 * u)
                              .text_color(PPT.body)
                              .child(`${pr.done.toLocaleString()} / ${pr.total.toLocaleString()}`),
                          )
                          .child(
                            div()
                              .text_size(7.0 * u)
                              .font_bold()
                              .text_color(th.primary)
                              .child(`${pr.pct.toFixed(0)}%`),
                          ),
                      ),
                  )
                  .child(
                    div()
                      .w_full()
                      .h(Math.round(5.5 * u))
                      .rounded(3)
                      .bg("#e2e8f0")
                      .overflow_hidden()
                      .child(div().w(barFillW).h_full().rounded(3).bg(pr.pct >= 99.5 ? PPT.green : th.primary)),
                  );
              }),
            )
        : v_flex()
            .w_full()
            .flex_1()
            .justify_center()
            .gap(Math.round(3.5 * u))
            .pt(Math.round(2 * u))
            .children(
              slide.points.map((pt, pi) =>
                h_flex()
                  .w_full()
                  .min_w(0)
                  .items_start()
                  .gap(Math.round(4.5 * u))
                  .child(
                    div()
                      .size(Math.round(10.5 * u))
                      .mt(1)
                      .rounded(1.5)
                      .bg(th.primary)
                      .flex_none()
                      .flex()
                      .items_center()
                      .justify_center()
                      .text_size(6.4 * u)
                      .font_bold()
                      .text_color("#ffffff")
                      .child(String(pi + 1)),
                  )
                  .child(
                    div()
                      .flex_1()
                      .min_w(0)
                      .text_size((hasRightCol ? 7.3 : 7.8) * u)
                      .line_height(1.2)
                      .text_color(PPT.ink)
                      .child(pt),
                  ),
              ),
            );

      const inner = h_flex()
        .w_full()
        .h(bodyH)
        .px(Math.round(10 * u))
        .py(Math.round(5 * u))
        .gap(Math.round(9 * u))
        .items_stretch()
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .justify_between()
            .child(
              v_flex()
                .w_full()
                .gap(Math.round(1 * u))
                .child(
                  div()
                    .w_full()
                    .text_size(10.4 * u)
                    .font_bold()
                    .line_height(1.1)
                    .text_color(PPT.ink)
                    .truncate()
                    .child(slide.title),
                )
                .when(Boolean(slide.subtitle), (el) =>
                  el.child(
                    div()
                      .w_full()
                      .text_size(7.0 * u)
                      .text_color(PPT.body)
                      .truncate()
                      .child(slide.subtitle),
                  ),
                ),
            )
            .child(leftBody),
        )
        .when(hasRightCol, (el) =>
          el.child(
            v_flex()
              .w(rightW)
              .flex_none()
              .pl(Math.round(8 * u))
              .border_l(1)
              .border_color(PPT.line)
              .justify_center()
              .gap(Math.round(6 * u))
              .when(hasStats, (el2) =>
                el2.child(
                  v_flex()
                    .w_full()
                    .gap(Math.round(5 * u))
                    .when(hasChart, (el3) => el3.pb(Math.round(4 * u)).border_b(1).border_color(PPT.line))
                    .children(
                      slide.stats.slice(0, 2).map((st) =>
                        v_flex()
                          .w_full()
                          .min_w(0)
                          .child(
                            div()
                              .text_size((hasChart ? 10.5 : 14) * u)
                              .font_bold()
                              .text_color(th.primary)
                              .truncate()
                              .child(String(st.value)),
                          )
                          .child(
                            div()
                              .text_size(6.6 * u)
                              .font_semibold()
                              .text_color(PPT.body)
                              .truncate()
                              .child(String(st.label).toUpperCase()),
                          ),
                      ),
                    ),
                ),
              )
              .when(hasChart, (el2) =>
                el2.child(
                  this.renderOpenChart(
                    slide.chart,
                    th.primary,
                    th.barAlt,
                    u,
                    rightW - Math.round(9 * u),
                    Math.round(bodyH * (hasStats ? 0.56 : 0.85)),
                    slide.chartTitle,
                  ),
                ),
              ),
          ),
        );

      deckBody = v_flex()
        .size_full()
        .bg(PPT.paper)
        .child(div().w_full().h(3).bg(th.primary).flex_none())
        .child(header)
        .child(inner)
        .child(
          h_flex()
            .w_full()
            .h(footerH)
            .px(Math.round(11 * u))
            .items_center()
            .justify_between()
            .bg(PPT.footer)
            .border_t(1)
            .border_color(PPT.line)
            .flex_none()
            .child(
              div()
                .flex_1()
                .min_w(0)
                .text_size(6.4 * u)
                .font_semibold()
                .text_color(PPT.body)
                .truncate()
                .child(slide.footerLeft),
            )
            .child(
              h_flex()
                .items_center()
                .gap(Math.round(5 * u))
                .flex_none()
                .child(
                  h_flex()
                    .items_center()
                    .gap(Math.round(2.5 * u))
                    .children(
                      slides.slice(0, 6).map((_, di) =>
                        div()
                          .size(Math.round((di === idx ? 4.2 : 3) * u))
                          .rounded_full()
                          .bg(di === idx ? th.primary : "#cbd5e1"),
                      ),
                    ),
                )
                .child(div().text_size(6.8 * u).font_bold().text_color(th.primary).child(`${idx + 1} / ${slides.length}`)),
            ),
        );
    }

    const veilAlpha = Math.round((1 - this.slideFade) * 160);
    const veilHex = veilAlpha.toString(16).padStart(2, "0");

    return div()
      .id("wr-tv-deck")
      .relative()
      .absolute()
      .left(tvX)
      .top(tvY)
      .w(tvW)
      .h(tvH)
      .overflow_hidden()
      .rounded(2)
      .bg(PPT.paper)
      .cursor_pointer()
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (slides.length > 1) {
          this.slideIndex += 1;
          this.slideStartedAt = Date.now();
          this.manualSlideUntil = Date.now() + MANUAL_PIN_MS;
          this.slideFade = 0.25;
          cx.notify();
        } else if (slide.pane && slide.type === "detail") {
          run("pane.focus", { pane: slide.pane });
        }
      })
      .child(deckBody)
      .when(slides.length > 1, (el) =>
        el.child(
          div()
            .absolute()
            .bottom(0)
            .left(0)
            .w(Math.round(tvW * progress))
            .h(2)
            .bg(th.primary + "cc"),
        ),
      )
      .when(veilAlpha > 4, (el) =>
        el.child(div().absolute().top(0).left(0).size_full().bg(`#f8fafc${veilHex}`)),
      )
      .child(image(TV_GLASS_GLARE).absolute().top(0).left(0).size_full());
  }

  renderSeatOverlay(seat, entry, member, meta, rect, now) {
    const { x: imgX, y: imgY, w: imgW, h: imgH } = rect;
    const isCommander = seat.id === "jacob";
    const status = isCommander
      ? (agents().some((a) => a.status === "working") ? "working" : "idle")
      : (entry?.state ?? "idle");
    const talking = this.isTalking(seat.id, now);
    const handUp = !isCommander && Boolean(this.raisedHands[seat.id]);
    const isBlocked = !isCommander && status === "blocked";

    const onSelect = (_e, cx) => {
      cx.stop_propagation();
      if (handUp) {
        this.answerRaisedHand(seat.id, cx);
        return;
      }
      if (isCommander) {
        const line = COMMANDER.quips[Math.floor(Math.random() * COMMANDER.quips.length)];
        this.speakGreeting("jacob", line, cx);
        return;
      }
      if (entry) {
        run("pane.focus", { pane: entry.agent.pane });
        this.speakGreeting(seat.id, member.checkinA ?? "Listening, Commander.", cx);
      } else {
        this.speakGreeting(seat.id, member.doneLine ?? `${member.name.split(" ")[0]} reporting in.`, cx);
        this.summonHero(member);
      }
    };

    const hw = Math.round(seat.sw * imgW);
    const hh = Math.round(seat.sh * imgH);
    const hx = Math.round(imgX + seat.sx * imgW - hw / 2);
    const hy = Math.round(imgY + seat.sy * imgH - hh / 2);

    const hitEl = div()
      .id(`wr-hit-${seat.id}`)
      .absolute()
      .left(hx)
      .top(hy)
      .w(hw)
      .h(hh)
      .rounded(12)
      .border(isBlocked ? 2 : 0)
      .border_color(isBlocked ? "#ef4444cc" : "#00000000")
      .bg("#00000000")
      .cursor_pointer()
      .tooltip(
        isCommander
          ? "{{COMMANDER_NAME}}"
          : entry
            ? `${SHORT_NAME[seat.id] ?? member.name} · ${entry.agent.space_name}`
            : `${SHORT_NAME[seat.id] ?? member.name}`,
      )
      .on_click(onSelect);

    let mouthEl = null;
    if (talking && this.mouthOpen) {
      mouthEl = image(`mods/anime-hq/sprites/talk-patch-${seat.id}.png`)
        .absolute()
        .left(Math.round(imgX + seat.mx * imgW))
        .top(Math.round(imgY + seat.my * imgH))
        .w(Math.round(seat.mw * imgW))
        .h(Math.round(seat.mh * imgH));
    }

    // Semantic hollow-rim badge around the tent (ZERO tint over printed name!):
    //  - Amber `?`  = blocked / has a question for you
    //  - Green `✓`  = completed task summary ready to present
    //  - Blue  `i`  = update / reply ready
    const queuedHand = !isCommander ? (this.raisedHands[seat.id] ?? null) : null;
    const badgeKind = isBlocked
      ? "ask"
      : queuedHand
        ? (queuedHand.kind === "question" ? "ask" : queuedHand.kind === "reply" ? "reply" : "done")
        : null;
    let handEl = null;
    if (badgeKind) {
      const tip =
        badgeKind === "ask"
          ? `${SHORT_NAME[seat.id] ?? member.name} has a question — click to check`
          : badgeKind === "reply"
            ? `${SHORT_NAME[seat.id] ?? member.name} has a reply ready — click to hear it`
            : `${SHORT_NAME[seat.id] ?? member.name} finished — click for summary`;
      handEl = image(`mods/anime-hq/sprites/tent-glows/tent-${badgeKind}-${seat.id}.png`)
        .id(`wr-glow-${seat.id}`)
        .absolute()
        .left(Math.round(imgX + seat.gx * imgW))
        .top(Math.round(imgY + seat.gy * imgH))
        .w(Math.round(seat.gw * imgW))
        .h(Math.round(seat.gh * imgH))
        .opacity(this.glowPulse ? 1.0 : 0.62)
        .cursor_pointer()
        .tooltip(tip)
        .on_click(onSelect);
    }

    return { hitEl, mouthEl, handEl };
  }

  getConnectedAccounts() {
    const order = [
      { id: "account1@example.com", short: "account1" },
      { id: "account2@example.com", short: "account1c" },
      { id: "account3@example.com", short: "account3" },
    ];
    // Prefer live intersection of currently running Herdr agents & known terminal accounts
    if (this.poolTerminals) {
      const liveAddrs = new Set(agents().map((a) => a.address));
      const activeAccs = new Set();
      for (const [addr, info] of Object.entries(this.poolTerminals)) {
        if (liveAddrs.has(addr) && info?.account) {
          activeAccs.add(info.account.toLowerCase());
        }
      }
      const matched = order.filter((a) => activeAccs.has(a.id));
      if (matched.length > 0) return matched;
    }
    if (this.poolAccounts) {
      const known = order.filter((a) => Boolean(this.poolAccounts[a.id]));
      if (known.length > 0) return known;
    }
    return [];
  }

  renderTableQuotaConsole(rect, now, connected) {
    if (!connected || connected.length === 0) return null;
    const { x: imgX, y: imgY, w: imgW, h: imgH } = rect;
    const count = Math.min(3, connected.length);
    const bayLayouts = {
      1: [{ x: 0.4602, w: 0.0809 }],
      2: [{ x: 0.4146, w: 0.0809 }, { x: 0.5052, w: 0.0809 }],
      3: [{ x: 0.3703, w: 0.0809 }, { x: 0.4609, w: 0.0809 }, { x: 0.5515, w: 0.0809 }],
    };
    const slots = bayLayouts[count];
    const bayDefs = connected.slice(0, count).map((acc, i) => ({ ...acc, ...slots[i] }));
    const bayY = 0.8442;
    const bayH = 0.0386;

    const fillColor = (pct, kind) => {
      if (pct === null || pct === undefined) return "#334155";
      if (pct <= 10) return "#ef4444";
      if (pct <= 25) return "#f59e0b";
      return kind === "gemini" ? "#38bdf8" : "#f59e0b";
    };

    const makeTank = (pct, kind, hPx, wPx, seed) => {
      const clamped = pct === null || pct === undefined ? 0 : clamp(Math.round(pct), 0, 100);
      const col = fillColor(pct, kind);
      const liqH = Math.max(clamped > 0 ? 2 : 0, Math.round((clamped / 100) * hPx));
      const bubbleY = Math.max(1, ((Math.floor(now / 280) + seed * 5) % Math.max(3, liqH - 1)));
      return div()
        .relative()
        .w(wPx)
        .h(hPx)
        .rounded(2)
        .overflow_hidden()
        .bg("#02050a99")
        .when(liqH > 0, (el) => el.child(
          div()
            .absolute()
            .bottom(0)
            .left(0)
            .right(0)
            .h(liqH)
            .bg(col)
            .opacity(0.95),
        ))
        // Bright glowing liquid meniscus surface line
        .when(liqH >= 2 && liqH < hPx, (el) => el.child(
          div()
            .absolute()
            .bottom(liqH - 1)
            .left(0)
            .right(0)
            .h(1)
            .bg("#ffffffcc"),
        ))
        // Tiny rising fizz bubble
        .when(liqH >= 6, (el) => el.child(
          div()
            .absolute()
            .bottom(bubbleY)
            .left(Math.max(1, Math.round(wPx * 0.42)))
            .size(1.5)
            .rounded(99)
            .bg("#ffffffbb"),
        ))
        // Subtle vertical glass sheen
        .child(
          div()
            .absolute()
            .top(1)
            .bottom(1)
            .left(1)
            .w(1)
            .bg("#ffffff24"),
        );
    };

    const pctSz = Math.max(6, Math.min(8, imgW * 0.016));
    const lblSz = Math.max(6.5, Math.min(8, imgW * 0.017));
    const tmrSz = Math.max(5.5, Math.min(6.8, imgW * 0.014));

    const bayEls = bayDefs.map((bay, idx) => {
      const data = this.poolAccounts?.[bay.id] ?? null;
      const gWk = data?.geminiWeekly ?? null;
      const g5h = data?.gemini5h ?? null;
      const cWk = data?.claudeWeekly ?? null;
      const c5h = data?.claude5h ?? null;
      const gVal = gWk !== null && g5h !== null ? Math.min(gWk, g5h) : (gWk ?? g5h);
      const cVal = cWk !== null && c5h !== null ? Math.min(cWk, c5h) : (cWk ?? c5h);
      const gPct = gVal === null || gVal === undefined ? "—" : `${Math.round(gVal)}`;
      const cPct = cVal === null || cVal === undefined ? "—" : `${Math.round(cVal)}`;

      const stamp = data?.quotaUpdatedAt || data?.updatedAt;
      const r5 = this.fmtLiveReset(data?.gemini5hReset, stamp, now, { compact: true });
      const rW = this.fmtLiveReset(data?.geminiWeeklyReset, stamp, now, { compact: true });
      const cW = this.fmtLiveReset(data?.claudeWeeklyReset, stamp, now, { compact: true });
      const r5Full = this.fmtLiveReset(data?.gemini5hReset, stamp, now);
      const rWFull = this.fmtLiveReset(data?.geminiWeeklyReset, stamp, now);
      const cWFull = this.fmtLiveReset(data?.claudeWeeklyReset, stamp, now);
      const bx = Math.round(imgX + bay.x * imgW);
      const by = Math.round(imgY + bayY * imgH);
      const bw = Math.round(bay.w * imgW);
      const bh = Math.round(bayH * imgH);
      const tankH = Math.max(10, Math.round(bh * 0.62));
      const tankW = Math.max(6, Math.round(bw * 0.30));

      const tip = `${bay.id} — Gemini: ${gPct}% (5h: ${r5Full} · wk: ${rWFull}) | Claude: ${cPct}% (wk: ${cWFull}) — click to refresh all idle tabs`;

      return div()
        .id(`hq-bay-${idx}`)
        .absolute()
        .left(bx)
        .top(by)
        .w(bw)
        .h(bh)
        .cursor_pointer()
        .tooltip(this.poolRefreshing ? "Refreshing live quotas..." : tip)
        .on_click((_e, cx) => {
          cx.stop_propagation();
          this.refreshPoolState(cx);
        })
        // ONLY the glowing live tanks + tiny % directly inside the blank painted glass screen!
        .child(
          v_flex()
            .size_full()
            .items_center()
            .justify_center()
            .gap(1)
            .child(
              h_flex()
                .gap(Math.max(2, Math.round(bw * 0.10)))
                .items_end()
                .justify_center()
                .child(makeTank(gVal, "gemini", tankH, tankW, idx * 2))
                .child(makeTank(cVal, "claude", tankH, tankW, idx * 2 + 1)),
            )
            .child(
              h_flex()
                .gap(Math.max(2, Math.round(bw * 0.08)))
                .items_center()
                .justify_center()
                .child(div().text_size(pctSz).font_bold().text_color("#7dd3fc").child(gPct))
                .child(div().text_size(pctSz).font_bold().text_color(cVal !== null && cVal <= 10 ? "#fca5a5" : "#fcd34d").child(cPct)),
            ),
        )
        // Tiny grounded account label + 5h/wk timers resting quietly directly underneath the bronze lip (zero box!)
        .child(
          v_flex()
            .absolute()
            .top(bh + Math.round(imgH * 0.029))
            .left(-10)
            .right(-10)
            .items_center()
            .child(
              div()
                .text_size(lblSz)
                .font_semibold()
                .text_color("#f1f5f9")
                .truncate()
                .child(bay.short),
            )
            .child(
              div()
                .text_size(tmrSz)
                .text_color("#cbd5e1")
                .truncate()
                .child(`${r5} · ${rW}`),
            )
            .child(
              div()
                .text_size(tmrSz)
                .text_color("#94a3b8")
                .truncate()
                .child(`C:${cW}`),
            ),
        );
    });

    return div()
      .id("hq-table-quota-console")
      .absolute()
      .top(0)
      .left(0)
      .right(0)
      .bottom(0)
      .children(bayEls);
  }

  render(_cx) {
    const list = agents();
    const now = Date.now();
    const top = list
      .map((a) => ({ agent: a, state: a.status }))
      .sort(
        (x, y) =>
          (y.agent.pinned ? 1 : 0) - (x.agent.pinned ? 1 : 0) ||
          urgency(y.state) - urgency(x.state) ||
          y.agent.seq - x.agent.seq,
      );

    setAgentOrder(top.map((item) => item.agent.address));
    const metas = labelsFor(top.map((item) => item.agent));
    const heroMap = this.assignHeroes(top, metas);
    const heroEntries = this.entryByHeroId(top, heroMap);

    for (const [hid, entry] of heroEntries.entries()) {
      const addr = entry.agent.address;
      const prev = this.prevStatus.get(addr);
      if (prev === "working" && entry.state === "done" && !checking()) {
        this.triggerTaskSummary(hid, entry, metas.get(addr) ?? {}, _cx);
      }
      if (prev === "working" && (entry.state === "done" || entry.state === "idle") && !checking()) {
        this.maybeSuggestAccountSwitch(addr);
      }
      this.prevStatus.set(addr, entry.state);
    }

    const rw = Math.max(260, this.roomSize.width);
    const rh = Math.max(460, this.roomSize.height);
    const rect = containedRect(rw, rh);
    const overlays = SEATS.map((seat) => {
      const entry = seat.id === "jacob" ? null : (heroEntries.get(seat.id) ?? null);
      const member = MEMBER_BY_ID.get(seat.id) ?? COMMANDER;
      const meta = entry ? (metas.get(entry.agent.address) ?? {}) : {};
      return this.renderSeatOverlay(seat, entry, member, meta, rect, now);
    });
    const connectedAccounts = this.getConnectedAccounts();
    const sceneSprite = `mods/anime-hq/sprites/warroom-scene-${Math.min(3, connectedAccounts.length)}.png`;
    const tvDeck = this.renderTvPresentation(heroEntries, metas, rect, now);
    const voiceMeter = this.renderHeroVoiceMeter(rect, now);
    const quotaConsole = this.renderTableQuotaConsole(rect, now, connectedAccounts);

    return v_flex()
      .id("hq-warroom-unified")
      .relative()
      .size_full()
      .min_h(0)
      .overflow_hidden()
      .bg("#0b0e15")
      .on_size_change((sz, cx) => {
        if (Math.abs(sz.width - this.roomSize.width) > 3 || Math.abs(sz.height - this.roomSize.height) > 3) {
          this.roomSize = { width: sz.width, height: sz.height };
          cx.notify();
        }
      })
      .child(
        image(sceneSprite)
          .absolute()
          .left(Math.round(rect.x))
          .top(Math.round(rect.y))
          .w(Math.round(rect.w))
          .h(Math.round(rect.h)),
      )
      .child(tvDeck)
      .when(Boolean(quotaConsole), (el) => el.child(quotaConsole))
      .child(this.renderControlStrip(rect, rw))
      .children(overlays.filter((o) => o.mouthEl).map((o) => o.mouthEl))
      .children(overlays.filter((o) => o.handEl).map((o) => o.handEl))
      .when(Boolean(voiceMeter), (el) => el.child(voiceMeter))
      .children(overlays.map((o) => o.hitEl));
  }
}
