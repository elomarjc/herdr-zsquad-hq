// Live Workers Dock — sits in the left sidebar under Spaces / GitHub Repos in anime-hq.json.
// Shows stacked vertical cards for every live agent terminal with account quota, reset timer,
// model, live multi-line activity preview from `hc read`, 1-click Peek, and Jump.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  agents,
  focused,
  hc,
  run,
  readTextFile,
  shared,
  setShared,
  theme,
  checking,
  window,
} from "herdr";

const POOL_STATE_PATH = "{{USER_HOME_ESC}}\\.config\\herdr-app\\agy-pool-state.json";
const POLL_MS = 2500;

function stripAnsi(str = "") {
  return String(str)
    .replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "")
    .replace(/\x1b\][^\x07]*\x07/g, "");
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

function fmtMins(mins) {
  if (!Number.isFinite(mins)) return "";
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ${mins % 60}m`;
  return `${Math.floor(mins / 1440)}d ${Math.floor((mins % 1440) / 60)}h`;
}

function shortModel(modelStr = "") {
  if (!modelStr) return "";
  const s = String(modelStr).replace(/^auto\s*·\s*/i, "");
  const m = s.match(/(Helium|Neon|Sonnet|Opus|Flash|Pro|Carbon|Hydrogen)(?:\s+[\d.]+)?\s*·\s*(low|medium|high|xhigh)/i);
  if (m) {
    const tier = m[2].toLowerCase() === "medium" ? "med" : m[2].toLowerCase();
    return `${m[1]} ${tier}`;
  }
  return s.length > 16 ? s.slice(0, 15) + "…" : s;
}

function shortAcc(email = "") {
  return String(email || "").split("@")[0];
}

function extractLivePreview(rawText, status) {
  const clean = stripAnsi(rawText || "");
  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => {
      if (/^[─━═╭╮╰╯│┌┐└┘_>?\s]+$/.test(l)) return false;
      if (/for shortcuts|esc to cancel|Auto mode:|shift\+tab to cycle|ctrl\+o to expand/i.test(l)) return false;
      if (/^(?:auto\s*·\s*)?(?:Gemini|Claude|Orchestrator)\s.*·\s*(?:low|medium|high|xhigh)\s*$/i.test(l)) return false;
      if (/^▸?\s*Thought for/i.test(l)) return false;
      if (/^[▄▀█\s]+$/.test(l)) return false;
      if (/^Tip:\s*Press esc/i.test(l)) return false;
      return true;
    });

  if (lines.length === 0) return [status === "idle" ? "Ready" : "Waiting…"];

  const cleanLine = (s) =>
    String(s || "")
      .replace(/^[●•▸>]\s*/, "")
      .replace(/^⎿\s*/, "")
      .replace(/^[⡿⣟⣯⣷⣾⣽⣻⢿]\s*/, "")
      .trim();

  // Prefer live checklist step + active bullet lines when present
  const stepIdx = lines.findLastIndex((l) => /^\d+\/\d+\s+steps|^[⡿⣟⣯⣷⣾⣽⣻⢿]\s+\d+\/\d+/i.test(l));
  if (stepIdx !== -1) {
    const picked = [cleanLine(lines[stepIdx])];
    const checkLines = lines
      .slice(stepIdx + 1)
      .filter((l) => /^[✓●○]\s+/.test(l))
      .slice(0, 4);
    for (const cl of checkLines) picked.push(cl);
    if (picked.length < 3) {
      const activeBullet = lines.findLast((l) => /^●\s+\S/.test(l) && !/^●\s+(Ran|Explored|Edited|Wrote|Read|Searched)\b/i.test(l));
      if (activeBullet) picked.push(activeBullet);
    }
    return picked.slice(0, 4);
  }

  const tail = lines.slice(-3).map(cleanLine).filter(Boolean);
  return tail.length ? tail : [status === "idle" ? "Ready" : "Waiting…"];
}

function statusMeta(status) {
  if (status === "working") return { label: "LIVE", color: "#f59e0b", bg: "#f59e0b22" };
  if (status === "blocked") return { label: "WAIT", color: "#ef4444", bg: "#ef444422" };
  if (status === "done") return { label: "DONE", color: "#10b981", bg: "#10b98122" };
  return { label: "IDLE", color: "#64748b", bg: "#64748b1c" };
}

export default class WorkersDock extends View {
  init(_props, cx) {
    this.previews = new Map();
    this.poolAccounts = null;
    this.poolTerminals = null;
    this.polling = false;
    this.collapsed = shared("workersDock.collapsed") === true;

    if (checking()) return;
    cx.timer.every(POLL_MS, (cx2) => {
      if (window()?.visible === false) return;
      this.refresh(cx2);
    });
    cx.spawn(async (cx2) => {
      await this.fetchAll();
      cx2.notify();
    });
  }

  toggleCollapse(cx) {
    this.collapsed = !this.collapsed;
    setShared("workersDock.collapsed", this.collapsed);
    if (!checking()) {
      try {
        run("layout.resize", { id: "workers-dock", px: this.collapsed ? 30 : 340 });
      } catch {
        // ignore
      }
    }
    cx.notify();
  }

  toggleAutoSwitch(cx) {
    const next = shared("agy.autoSwitch") !== true;
    setShared("agy.autoSwitch", next);
    cx.notify();
  }

  async fetchAll() {
    if (this.polling) return;
    this.polling = true;
    try {
      try {
        const raw = await readTextFile(POOL_STATE_PATH);
        if (raw) {
          const parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
          if (parsed && typeof parsed === "object") {
            this.poolAccounts = parsed.accounts ?? this.poolAccounts;
            this.poolTerminals = parsed.terminals ?? this.poolTerminals;
          }
        }
      } catch {
        // ignore
      }

      const list = agents();
      const curFocused = focused()?.terminal;
      if (!this.collapsed) {
        await Promise.all(
          list.map(async (a) => {
            if (a.address === curFocused && a.status === "working") {
              this.previews.set(a.address, [
                "Active Commander tab",
                "Delegating & tracking workers",
              ]);
              return;
            }
            try {
              const res = await hc(["read", a.address]);
              if (res?.code === 0 && res.stdout) {
                this.previews.set(a.address, extractLivePreview(res.stdout, a.status));
              }
            } catch {
              // keep previous preview
            }
          }),
        );
      }
    } finally {
      this.polling = false;
    }
  }

  refresh(cx) {
    cx.spawn(async (cx2) => {
      await this.fetchAll();
      cx2.notify();
    });
  }

  accountStats(email) {
    if (!email || !this.poolAccounts) return null;
    const d = this.poolAccounts[email.toLowerCase()];
    if (!d) return null;
    const gOk = (d.geminiWeekly ?? 100) > 1 && (d.gemini5h ?? 100) > 1;
    const cOk = (d.claudeWeekly ?? 100) > 1 && (d.claude5h ?? 100) > 1;
    const gMin = gOk ? Math.min(parseResetMinutes(d.gemini5hReset), parseResetMinutes(d.geminiWeeklyReset)) : Infinity;
    const cMin = cOk ? Math.min(parseResetMinutes(d.claude5hReset), parseResetMinutes(d.claudeWeeklyReset)) : Infinity;
    const mins = Math.min(gMin, cMin);
    const pct = gOk
      ? `G ${Math.round(d.gemini5h ?? d.geminiWeekly ?? 0)}%`
      : cOk
        ? `C ${Math.round(d.claudeWeekly ?? 0)}%`
        : "low";
    return { pct, reset: fmtMins(mins), mins, ok: gOk || cOk };
  }

  bestAccountBadge() {
    if (!this.poolAccounts) return null;
    const scored = Object.entries(this.poolAccounts)
      .map(([email]) => {
        const s = this.accountStats(email);
        return s && s.ok ? { email, ...s } : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.mins - b.mins);
    return scored[0] ?? null;
  }

  jumpTo(a) {
    if (a.tab) run("tab.select", { id: a.tab });
    if (a.pane) run("pane.focus", { pane: a.pane });
    else run("pane.focus", { terminal: a.address });
    run("agent.focus", { terminal: a.address });
  }

  peek(a) {
    run("terminal.peek", { terminal: a.address });
  }

  render() {
    const t = theme();
    const list = agents();
    const curFocused = focused()?.terminal ?? null;
    const liveCount = list.filter((a) => a.status === "working").length;
    const waitCount = list.filter((a) => a.status === "blocked").length;
    const best = this.bestAccountBadge();
    const autoOn = shared("agy.autoSwitch") === true;

    const pill = (id, label, bg, fg, border, onClick, tip) =>
      h_flex()
        .id(id)
        .h(18)
        .px(6)
        .items_center()
        .rounded(4)
        .border_1()
        .border_color(border)
        .bg(bg)
        .text_size(9.5)
        .font_semibold()
        .text_color(fg)
        .cursor_pointer()
        .when(Boolean(tip), (el) => el.tooltip(tip))
        .on_click(onClick)
        .child(label);

    const header = h_flex()
      .w_full()
      .h(26)
      .px(10)
      .items_center()
      .justify_between()
      .gap(6)
      .flex_none()
      .child(
        h_flex()
          .items_center()
          .gap(6)
          .min_w(0)
          .child(
            div()
              .text_size(10)
              .font_bold()
              .text_color(t.dim)
              .child(`WORKERS · ${list.length}`),
          )
          .when(liveCount > 0, (el) =>
            el.child(div().text_size(9.5).font_semibold().text_color("#f59e0b").child(`${liveCount} live`)),
          )
          .when(waitCount > 0, (el) =>
            el.child(div().text_size(9.5).font_semibold().text_color("#ef4444").child(`${waitCount} wait`)),
          ),
      )
      .child(
        h_flex()
          .items_center()
          .gap(4)
          .flex_none()
          .child(
            pill(
              "wd-auto-switch",
              autoOn ? "Auto ON" : "Auto OFF",
              autoOn ? "#064e3b" : t.raised,
              autoOn ? "#6ee7b7" : t.muted,
              autoOn ? "#10b981" : t.input,
              (_e, cx) => this.toggleAutoSwitch(cx),
              "Automatically switch to the soonest-resetting account when a Command Center turn finishes",
            ),
          )
          .child(
            pill(
              "wd-collapse",
              this.collapsed ? "+" : "–",
              t.raised,
              t.muted,
              t.input,
              (_e, cx) => this.toggleCollapse(cx),
              this.collapsed ? "Expand worker cards" : "Collapse worker cards",
            ),
          ),
      );

    if (this.collapsed) {
      return v_flex()
        .id("workers-dock")
        .size_full()
        .bg(t.chrome ?? t.background)
        .justify_center()
        .child(header);
    }

    const cards = list.map((a) => {
      const isHere = a.address === curFocused;
      const meta = this.poolTerminals?.[a.address] ?? null;
      const st = statusMeta(a.status);
      const acc = meta?.account ? shortAcc(meta.account) : (a.tab_name || a.address);
      const q = meta?.account ? this.accountStats(meta.account) : null;
      const mod = shortModel(meta?.model);
      const lines = this.previews.get(a.address) ?? [
        isHere ? "Active Commander tab" : (a.status === "idle" ? "Ready" : "Loading…"),
      ];
      const isBest = Boolean(best && meta?.account && best.email.toLowerCase() === meta.account.toLowerCase());
      const borderColor = isHere
        ? "#38bdf899"
        : a.status === "working"
          ? "#f59e0b66"
          : a.status === "blocked"
            ? "#ef444488"
            : t.input;

      const subParts = [];
      if (q) subParts.push(q.reset ? `${q.pct} · ${q.reset}` : q.pct);
      if (mod) subParts.push(mod);

      return v_flex()
        .id(`wd-card-${a.address}`)
        .w_full()
        .flex_none()
        .px(9)
        .py(7)
        .gap(4)
        .rounded(8)
        .border_1()
        .border_color(borderColor)
        .bg(isHere ? "#0f172a99" : t.raised)
        .overflow_hidden()
        .cursor_pointer()
        .tooltip(
          isHere
            ? `${acc} (${a.address}) — current tab`
            : `Click to peek ${acc} (${a.address}) · click ↗ to jump`,
        )
        .on_click(() => {
          if (!isHere) this.peek(a);
        })
        // Row 1: status dot + account + addr + badge + Jump
        .child(
          h_flex()
            .w_full()
            .items_center()
            .justify_between()
            .gap(4)
            .child(
              h_flex()
                .flex_1()
                .min_w(0)
                .items_center()
                .gap(5)
                .child(div().size(6).rounded(99).bg(st.color).flex_none())
                .child(
                  div()
                    .text_size(11.5)
                    .font_semibold()
                    .text_color(t.foreground)
                    .truncate()
                    .child(`${isBest ? "★ " : ""}${acc}${isHere ? " · here" : ""}`),
                )
                .child(div().text_size(9.5).text_color(t.dim).flex_none().child(a.address)),
            )
            .child(
              h_flex()
                .items_center()
                .gap(3)
                .flex_none()
                .child(
                  div()
                    .px(4)
                    .py(1)
                    .rounded(4)
                    .bg(st.bg)
                    .text_size(8.5)
                    .font_bold()
                    .text_color(st.color)
                    .child(st.label),
                )
                .when(!isHere, (el) =>
                  el.child(
                    div()
                      .id(`wd-jump-${a.address}`)
                      .px(4)
                      .py(1)
                      .rounded(4)
                      .border_1()
                      .border_color(t.input)
                      .bg(t.background)
                      .text_size(9)
                      .font_semibold()
                      .text_color(t.muted)
                      .cursor_pointer()
                      .tooltip(`Jump directly to ${acc} (${a.address})`)
                      .on_click((_e, cx) => {
                        cx.stop_propagation();
                        this.jumpTo(a);
                      })
                      .child("↗"),
                  ),
                ),
            ),
        )
        // Row 2: quota + reset timer + model
        .when(subParts.length > 0, (el) =>
          el.child(
            div()
              .w_full()
              .text_size(9.5)
              .font_medium()
              .text_color(isBest ? "#6ee7b7" : t.dim)
              .truncate()
              .child(subParts.join(" · ")),
          ),
        )
        // Row 3: live multi-line preview from `hc read`
        .child(
          v_flex()
            .w_full()
            .gap(1.5)
            .pt(1)
            .children(
              lines.map((ln, idx) =>
                div()
                  .w_full()
                  .text_size(10)
                  .text_color(
                    ln.startsWith("✓")
                      ? "#6ee7b7"
                      : ln.startsWith("●")
                        ? "#fde68a"
                        : idx === 0
                          ? (isHere ? "#bae6fd" : t.muted)
                          : t.dim,
                  )
                  .truncate()
                  .child(ln),
              ),
            ),
        );
    });

    return v_flex()
      .id("workers-dock")
      .size_full()
      .min_h(0)
      .bg(t.chrome ?? t.background)
      .child(header)
      .child(
        v_flex()
          .w_full()
          .flex_1()
          .min_h(0)
          .px(8)
          .pb(8)
          .gap(7)
          .overflow_hidden()
          .children(cards),
      );
  }
}
