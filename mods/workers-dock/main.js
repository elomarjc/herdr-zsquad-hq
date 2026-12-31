// Live Workers Dock — clean left-sidebar view showing ONLY what each worker is doing right now.
// Quota/usage/timers live exclusively in the anime-hq War Room console on the right.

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
const DOCK_OPEN_PX = 580;
const DOCK_MINI_PX = 32;

function stripAnsi(str = "") {
  return String(str)
    .replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "")
    .replace(/\x1b\][^\x07]*\x07/g, "");
}

function shortModel(modelStr = "") {
  if (!modelStr) return "";
  const s = String(modelStr).replace(/^auto\s*·\s*/i, "");
  const m = s.match(/(Helium|Neon|Sonnet|Opus|Flash|Pro|Carbon|Hydrogen)(?:\s+[\d.]+)?\s*·\s*(low|medium|high|xhigh)/i);
  if (m) {
    const tier = m[2].toLowerCase() === "medium" ? "med" : m[2].toLowerCase();
    return `${m[1]} · ${tier}`;
  }
  return s.length > 20 ? s.slice(0, 19) + "…" : s;
}

function shortAcc(email = "") {
  return String(email || "").split("@")[0];
}

function tidyLine(s) {
  return String(s || "")
    .replace(/^\[[\d:]+\]\s*/, "")
    .replace(/^⎿\s*/, "")
    .replace(/^[⡿⣟⣯⣷⣾⣽⣻⢿]\s*/, "")
    .replace(/Set-Location\s+"[^"]+";\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractLiveActivity(rawText, status) {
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
      if (/^\$OutputEncoding|try\s*\{\s*\$OutputEncoding/i.test(l)) return false;
      if (/^\{\{USER_HOME\}\}|^`\{\{USER_HOME\}\}/i.test(l)) return false;
      return true;
    });

  if (lines.length === 0) return [status === "idle" ? "Standing by" : "Working…"];

  // Prefer checklist progress + steps when a worker is executing a multi-step plan
  const stepIdx = lines.findLastIndex((l) => /^\d+\/\d+\s+steps|^[⡿⣟⣯⣷⣾⣽⣻⢿]\s+\d+\/\d+/i.test(l));
  if (stepIdx !== -1) {
    const out = [tidyLine(lines[stepIdx])];
    const checks = lines
      .slice(stepIdx + 1)
      .filter((l) => /^[✓●○]\s+/.test(l))
      .slice(0, 5)
      .map((l) => l.replace(/\s+/g, " ").trim());
    out.push(...checks);
    return out.slice(0, 6);
  }

  // Prefer active tool action / non-boilerplate tail lines
  const meaningful = lines
    .map((l) => tidyLine(l))
    .filter((l) => l.length > 2 && !/^Running command…/i.test(l));

  // Dedupe consecutive repeats
  const deduped = [];
  for (const ln of meaningful) {
    if (deduped[deduped.length - 1] !== ln) deduped.push(ln);
  }

  const tail = deduped.slice(-4);
  return tail.length ? tail : [status === "idle" ? "Standing by" : "Working…"];
}

function statusMeta(status) {
  if (status === "working") return { label: "LIVE", color: "#f59e0b", bg: "#f59e0b1f", ring: "#f59e0b55" };
  if (status === "blocked") return { label: "WAIT", color: "#ef4444", bg: "#ef44441f", ring: "#ef444466" };
  if (status === "done") return { label: "DONE", color: "#10b981", bg: "#10b9811f", ring: "#10b98144" };
  return { label: "IDLE", color: "#64748b", bg: "#64748b1a", ring: "#33415588" };
}

export default class WorkersDock extends View {
  init(_props, cx) {
    this.previews = new Map();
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
        run("layout.resize", { id: "workers-dock", px: this.collapsed ? DOCK_MINI_PX : DOCK_OPEN_PX });
      } catch {
        // ignore
      }
    }
    cx.notify();
  }

  toggleAutoSwitch(cx) {
    setShared("agy.autoSwitch", shared("agy.autoSwitch") !== true);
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
          if (parsed?.terminals) this.poolTerminals = parsed.terminals;
        }
      } catch {
        // ignore
      }

      if (this.collapsed) return;
      const list = agents();
      const curFocused = focused()?.terminal;
      await Promise.all(
        list.map(async (a) => {
          if (a.address === curFocused && a.status === "working") {
            this.previews.set(a.address, [
              "Active Commander tab",
              "Coordinating & tracking live workers",
            ]);
            return;
          }
          try {
            const res = await hc(["read", a.address]);
            if (res?.code === 0 && res.stdout) {
              this.previews.set(a.address, extractLiveActivity(res.stdout, a.status));
            }
          } catch {
            // keep previous preview
          }
        }),
      );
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
    const autoOn = shared("agy.autoSwitch") === true;

    const pill = (id, label, bg, fg, border, onClick, tip) =>
      h_flex()
        .id(id)
        .h(18)
        .px(7)
        .items_center()
        .rounded(5)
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
      .h(30)
      .px(12)
      .items_center()
      .justify_between()
      .gap(6)
      .flex_none()
      .child(
        h_flex()
          .items_center()
          .gap(7)
          .min_w(0)
          .child(
            div()
              .text_size(10)
              .font_bold()
              .text_color(t.dim)
              .child("WORKERS"),
          )
          .when(liveCount > 0, (el) =>
            el.child(div().text_size(10).font_semibold().text_color("#f59e0b").child(`${liveCount} live`)),
          )
          .when(waitCount > 0, (el) =>
            el.child(div().text_size(10).font_semibold().text_color("#ef4444").child(`${waitCount} wait`)),
          ),
      )
      .child(
        h_flex()
          .items_center()
          .gap(5)
          .flex_none()
          .child(
            pill(
              "wd-auto-switch",
              autoOn ? "Auto" : "Manual",
              autoOn ? "#064e3b88" : t.raised,
              autoOn ? "#6ee7b7" : t.dim,
              autoOn ? "#10b98166" : t.input,
              (_e, cx) => this.toggleAutoSwitch(cx),
              autoOn ? "Auto-switch ON (click to switch to Manual)" : "Auto-switch OFF (click to enable)",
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
              this.collapsed ? "Expand workers" : "Collapse workers",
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
      const name = meta?.account ? shortAcc(meta.account) : (a.tab_name || a.address);
      const model = shortModel(meta?.model);
      const lines = this.previews.get(a.address) ?? [
        isHere ? "Active Commander tab" : (a.status === "idle" ? "Standing by" : "Working…"),
      ];
      const borderColor = isHere ? "#38bdf877" : st.ring;

      return v_flex()
        .id(`wd-card-${a.address}`)
        .w_full()
        .flex_1()
        .min_h(92)
        .px(12)
        .py(10)
        .gap(8)
        .rounded(10)
        .border_1()
        .border_color(borderColor)
        .bg(isHere ? "#0f172a88" : t.raised)
        .overflow_hidden()
        .cursor_pointer()
        .tooltip(
          isHere
            ? `${name} (${a.address}) — current tab`
            : `Click to peek ${name} (${a.address}) · ↗ to jump`,
        )
        .on_click(() => {
          if (!isHere) this.peek(a);
        })
        // Top row: status dot, name, LIVE/DONE pill, Jump button
        .child(
          v_flex()
            .w_full()
            .gap(2)
            .flex_none()
            .child(
              h_flex()
                .w_full()
                .items_center()
                .justify_between()
                .gap(6)
                .child(
                  h_flex()
                    .flex_1()
                    .min_w(0)
                    .items_center()
                    .gap(6)
                    .child(div().size(6.5).rounded(99).bg(st.color).flex_none())
                    .child(
                      div()
                        .text_size(12)
                        .font_semibold()
                        .text_color(t.foreground)
                        .truncate()
                        .child(name),
                    )
                    .when(isHere, (el) =>
                      el.child(div().text_size(9.5).text_color("#7dd3fc").flex_none().child("here")),
                    ),
                )
                .child(
                  h_flex()
                    .items_center()
                    .gap(4)
                    .flex_none()
                    .child(
                      div()
                        .px(5)
                        .py(1.5)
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
                          .px(5)
                          .py(1)
                          .rounded(4)
                          .border_1()
                          .border_color(t.input)
                          .bg(t.background)
                          .text_size(9.5)
                          .font_semibold()
                          .text_color(t.muted)
                          .cursor_pointer()
                          .tooltip(`Jump directly to ${name} (${a.address})`)
                          .on_click((_e, cx) => {
                            cx.stop_propagation();
                            this.jumpTo(a);
                          })
                          .child("↗"),
                      ),
                    ),
                ),
            )
            // Subtle model line only (no usage %, no reset timers!)
            .when(Boolean(model), (el) =>
              el.child(
                div()
                  .pl(12.5)
                  .text_size(10)
                  .text_color(t.dim)
                  .truncate()
                  .child(model),
              ),
            ),
        )
        // Spacious live activity block
        .child(
          v_flex()
            .w_full()
            .flex_1()
            .min_h(0)
            .gap(3.5)
            .overflow_hidden()
            .children(
              lines.map((ln, idx) =>
                div()
                  .w_full()
                  .text_size(10.5)
                  .line_height(1.28)
                  .text_color(
                    ln.startsWith("✓")
                      ? "#6ee7b7"
                      : ln.startsWith("●")
                        ? "#fde68a"
                        : ln.startsWith("○")
                          ? t.dim
                          : idx === 0
                            ? (isHere ? "#bae6fd" : t.foreground)
                            : t.muted,
                  )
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
          .px(10)
          .pb(10)
          .gap(10)
          .overflow_hidden()
          .children(cards),
      );
  }
}
