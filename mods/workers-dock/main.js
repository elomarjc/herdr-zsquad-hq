// Live Workers Dock — clean, scrollable terminal reply mirror in the left sidebar.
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
    return `${m[1]} ${tier}`;
  }
  return s.length > 16 ? s.slice(0, 15) + "…" : s;
}

function shortAcc(email = "") {
  return String(email || "").split("@")[0];
}

function detectRepo(text = "") {
  const m = String(text).match(/Desktop[\\/]Github[\\/]([A-Za-z0-9._-]+)/i);
  return m ? m[1] : null;
}

/**
 * Extract the actual latest assistant reply (verbatim paragraphs/bullets!) from `hc read`,
 * matching what the user sees inside the terminal itself. Falls back to active checklist/step
 * lines while the agent is still running tools.
 */
function extractTerminalReply(rawText, status) {
  const clean = stripAnsi(rawText || "");
  const allLines = clean.split(/\r?\n/).map((l) => l.trimEnd());

  // Capture any running background task hint from the bottom bar before stripping
  const bgMatch = allLines.findLast((l) => /●\s*\[\d+:\d+:\d+\].*\brunning\b/i.test(l));
  const bgLine = bgMatch ? bgMatch.trim().replace(/^●\s*/, "").slice(0, 68) : "";

  // Drop bottom input box, shortcut bar, and status bar (search from bottom for the box divider above `>`)
  let cut = allLines.length;
  for (let i = allLines.length - 1; i >= Math.max(0, allLines.length - 12); i--) {
    if (/^[─━]{10,}$/.test(allLines[i].trim())) {
      cut = i;
    } else if (/^\s*>\s*$/.test(allLines[i]) || /for shortcuts|esc to cancel|Auto mode:/i.test(allLines[i])) {
      cut = Math.min(cut, i);
    }
  }
  const body = allLines.slice(0, cut);

  // Strip trailing empty lines
  while (body.length > 0 && !body[body.length - 1].trim()) body.pop();
  if (body.length === 0) return { paragraphs: [status === "idle" ? "Ready." : "Working…"], bgLine, repo: null };

  // Check if there is an active checklist at the bottom (`N/M steps ...`)
  const stepIdx = body.findLastIndex((l) => /^\s*[⡿⣟⣯⣷⣾⣽⣻⢿]?\s*\d+\/\d+\s+steps/i.test(l));
  const lastToolIdx = body.findLastIndex((l) =>
    /^\s*(?:[●○]\s+(?:Ran|Explored|Edited|Wrote|Read|Searched|Running|Thought|Killed|Created)|[▸○]\s*Thought for|>\s+\S)/.test(l),
  );

  let selected = [];
  if (stepIdx !== -1 && stepIdx >= lastToolIdx) {
    selected = body
      .slice(stepIdx)
      .map((l) => l.trim().replace(/^[⡿⣟⣯⣷⣾⣽⣻⢿]\s*/, "").replace(/^⎿\s*/, ""))
      .filter((l) => l && !/ctrl\+o to expand/i.test(l));
  } else {
    // Walk back from end to the line right after the last tool/thought/prompt marker
    let start = lastToolIdx === -1 ? Math.max(0, body.length - 12) : lastToolIdx + 1;
    // Skip any blank or continuation lines of the tool call header (lines still indented inside a wrapped tool summary)
    while (start < body.length && (!body[start].trim() || /ctrl\+o to expand|\brunning\b/i.test(body[start]))) {
      start++;
    }
    selected = body.slice(start).map((l) => l.trim());
  }

  // Filter out pure border/logo noise
  selected = selected.filter((l) => {
    if (/^[─━═╭╮╰╯│┌┐└┘▄▀█\s]+$/.test(l)) return false;
    if (/ctrl\+o to expand|shift\+tab to cycle|Tip:\s*Press esc/i.test(l)) return false;
    return true;
  });

  // Group wrapped terminal lines into clean paragraphs while keeping bullet lines separate
  const paragraphs = [];
  let cur = "";
  const flush = () => {
    if (cur.trim()) paragraphs.push(cur.trim());
    cur = "";
  };
  for (const ln of selected) {
    if (!ln) {
      flush();
      continue;
    }
    if (/^(?:[•✓●○-]\s+|\d+\.\s+)/.test(ln)) {
      flush();
      paragraphs.push(ln);
      continue;
    }
    cur = cur ? `${cur} ${ln}` : ln;
  }
  flush();

  const repo = detectRepo(clean.slice(-2500));
  if (paragraphs.length === 0) {
    return {
      paragraphs: [status === "working" ? "Working…" : status === "idle" ? "Ready." : "Waiting…"],
      bgLine,
      repo,
    };
  }
  return { paragraphs, bgLine, repo };
}

function statusDotColor(status) {
  if (status === "working") return "#f59e0b";
  if (status === "blocked") return "#ef4444";
  if (status === "done") return "#10b981";
  return "#64748b";
}

export default class WorkersDock extends View {
  init(_props, cx) {
    this.views = new Map();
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
          if (a.address === curFocused) {
            this.views.set(a.address, {
              paragraphs: [a.status === "working" ? "Replying in this tab…" : "Current active tab."],
              bgLine: "",
              repo: null,
            });
            return;
          }
          try {
            const res = await hc(["read", a.address]);
            if (res?.code === 0 && res.stdout) {
              this.views.set(a.address, extractTerminalReply(res.stdout, a.status));
            }
          } catch {
            // keep previous view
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
    const autoOn = shared("agy.autoSwitch") === true;

    const headerBtn = (id, label, active, onClick, tip) =>
      div()
        .id(id)
        .px(6)
        .py(2)
        .rounded(4)
        .text_size(9.5)
        .font_medium()
        .text_color(active ? "#6ee7b7" : t.dim)
        .bg(active ? "#064e3b66" : "#00000000")
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .when(Boolean(tip), (el) => el.tooltip(tip))
        .on_click(onClick)
        .child(label);

    const header = h_flex()
      .w_full()
      .h(28)
      .px(12)
      .items_center()
      .justify_between()
      .flex_none()
      .child(
        div()
          .text_size(10)
          .font_semibold()
          .text_color(t.dim)
          .child("WORKERS"),
      )
      .child(
        h_flex()
          .items_center()
          .gap(4)
          .child(
            headerBtn(
              "wd-auto-switch",
              autoOn ? "Auto-switch" : "Manual",
              autoOn,
              (_e, cx) => this.toggleAutoSwitch(cx),
              "Toggle automatic account switching when a turn finishes",
            ),
          )
          .child(
            headerBtn(
              "wd-collapse",
              this.collapsed ? "Show" : "Hide",
              false,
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
      const name = meta?.account ? shortAcc(meta.account) : (a.tab_name || a.address);
      const model = shortModel(meta?.model);
      const dotCol = statusDotColor(a.status);
      const view = this.views.get(a.address) ?? {
        paragraphs: [isHere ? "Current active tab." : (a.status === "idle" ? "Ready." : "Working…")],
        bgLine: "",
        repo: null,
      };
      const isOwnRepo = a.space_name && !/command center/i.test(a.space_name);
      const repoLabel = isOwnRepo ? a.space_name : (view.repo || null);

      return v_flex()
        .id(`wd-card-${a.address}`)
        .w_full()
        .flex_1()
        .min_h(96)
        .px(11)
        .py(9)
        .gap(6)
        .rounded(8)
        .border_1()
        .border_color(isHere ? "#38bdf866" : a.status === "working" ? "#f59e0b55" : t.input)
        .bg(isHere ? "#0f172a77" : t.raised)
        .overflow_hidden()
        .cursor_pointer()
        .tooltip(isHere ? `${name} — current tab` : `Click to peek ${name} · Open to jump`)
        .on_click(() => {
          if (!isHere) this.peek(a);
        })
        // Single crisp header line: dot + name + inline model + optional Open action
        .child(
          h_flex()
            .w_full()
            .items_center()
            .justify_between()
            .gap(6)
            .flex_none()
            .child(
              h_flex()
                .flex_1()
                .min_w(0)
                .items_center()
                .gap(5)
                .child(div().size(6).rounded(99).bg(dotCol).flex_none())
                .child(
                  div()
                    .text_size(11.5)
                    .font_semibold()
                    .text_color(t.foreground)
                    .flex_none()
                    .child(name),
                )
                .when(Boolean(model), (el) =>
                  el.child(
                    div()
                      .text_size(9.5)
                      .text_color(t.dim)
                      .truncate()
                      .child(model),
                  ),
                ),
            )
            .when(!isHere, (el) =>
              el.child(
                div()
                  .id(`wd-jump-${a.address}`)
                  .text_size(9.5)
                  .font_medium()
                  .text_color(t.dim)
                  .cursor_pointer()
                  .flex_none()
                  .hover((s) => s.text_color(t.foreground))
                  .tooltip(`Switch to ${name}`)
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    this.jumpTo(a);
                  })
                  .child("Open"),
              ),
            ),
        )
        // Subtle active repo indicator when working inside a repo from Command Center
        .when(Boolean(repoLabel), (el) =>
          el.child(
            div()
              .text_size(9.5)
              .font_medium()
              .text_color("#7dd3fc")
              .flex_none()
              .child(repoLabel),
          ),
        )
        // Scrollable verbatim terminal reply body — ZERO clipping!
        .child(
          v_flex()
            .id(`wd-body-${a.address}`)
            .w_full()
            .flex_1()
            .min_h(0)
            .gap(4)
            .overflow_y_scroll()
            .children(
              view.paragraphs.map((p) =>
                div()
                  .w_full()
                  .text_size(10.5)
                  .line_height(1.36)
                  .text_color(
                    p.startsWith("✓")
                      ? "#6ee7b7"
                      : p.startsWith("●")
                        ? "#fde68a"
                        : t.muted,
                  )
                  .child(p),
              ),
            )
            .when(Boolean(view.bgLine), (el) =>
              el.child(
                div()
                  .w_full()
                  .pt(2)
                  .text_size(9.5)
                  .text_color("#f59e0b")
                  .truncate()
                  .child(`Running: ${view.bgLine}`),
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
          .gap(9)
          .overflow_hidden()
          .children(cards),
      );
  }
}
