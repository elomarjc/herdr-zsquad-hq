// Left-sidebar vertical tabs — exact visual match to sheet-tabs, with + new tab button,
// direct click-to-switch (no reply preview / no peek popup), and smart auto-focus when a
// background tab finishes replying.

import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  spaces,
  panes,
  agents,
  focused,
  run,
  openOverlay,
  readTextFile,
  shared,
  setShared,
  theme,
  checking,
  window,
} from "herdr";

const POOL_STATE_PATH = "{{USER_HOME_ESC}}\\.config\\herdr-app\\agy-pool-state.json";
const DOCK_OPEN_PX = 196;
const DOCK_MINI_PX = 30;
const ROW_H = 34;

function shortModel(modelStr = "") {
  if (!modelStr) return "";
  const s = String(modelStr).replace(/^auto\s*·\s*/i, "");
  const m = s.match(/(Helium|Neon|Sonnet|Opus|Flash|Pro|Carbon|Hydrogen)(?:\s+[\d.]+)?\s*·\s*(low|medium|high|xhigh)/i);
  if (m) {
    const tier = m[2].toLowerCase() === "medium" ? "med" : m[2].toLowerCase();
    return `${m[1]} ${tier}`;
  }
  return s.length > 14 ? s.slice(0, 13) + "…" : s;
}

const stop = (_e, cx) => cx.stop_propagation();

export default class WorkersDock extends View {
  init(_props, cx) {
    this.poolTerminals = null;
    this.prevStatus = new Map();
    this.width = 268;
    this.collapsed = shared("workersDock.collapsed") === true;
    this.autoFocus = shared("workersDock.autoFocus") !== false;

    if (checking()) return;
    cx.timer.every(1500, (cx2) => {
      if (window()?.visible === false) return;
      this.pollPoolMeta(cx2);
    });
    cx.spawn(async (cx2) => {
      await this.fetchPoolMeta();
      cx2.notify();
    });
  }

  async fetchPoolMeta() {
    try {
      const raw = await readTextFile(POOL_STATE_PATH);
      if (raw) {
        const parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
        if (parsed?.terminals) this.poolTerminals = parsed.terminals;
      }
    } catch {
      // ignore
    }
  }

  pollPoolMeta(cx) {
    cx.spawn(async (cx2) => {
      await this.fetchPoolMeta();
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

  toggleAutoFocus(cx) {
    this.autoFocus = !this.autoFocus;
    setShared("workersDock.autoFocus", this.autoFocus);
    cx.notify();
  }

  switchToTab(tab, lead) {
    run("tab.select", { id: tab.id });
    if (lead?.pane) run("pane.focus", { pane: lead.pane });
    else if (lead?.terminal) run("pane.focus", { terminal: lead.terminal });
    if (lead?.terminal && lead?.program?.agent) {
      run("agent.focus", { terminal: lead.terminal });
    }
  }

  checkAutoFocusOnFinish() {
    if (checking()) return;
    const live = agents();
    const cur = focused();
    const curAgent = cur?.terminal ? live.find((a) => a.address === cur.terminal) : null;
    const curBusy = curAgent?.status === "working";

    let jumpTarget = null;
    for (const a of live) {
      const prev = this.prevStatus.get(a.address);
      const justFinished = prev === "working" && (a.status === "done" || a.status === "blocked");
      if (justFinished && this.autoFocus && !curBusy && a.address !== cur?.terminal) {
        jumpTarget = a;
      }
      this.prevStatus.set(a.address, a.status);
    }

    if (jumpTarget) {
      if (jumpTarget.tab) run("tab.select", { id: jumpTarget.tab });
      if (jumpTarget.pane) run("pane.focus", { pane: jumpTarget.pane });
      else run("pane.focus", { terminal: jumpTarget.address });
      run("agent.focus", { terminal: jumpTarget.address });
    }
  }

  render() {
    this.checkAutoFocusOnFinish();

    const t = theme();
    const allSpaces = spaces();
    const activeSpace = allSpaces.find((s) => s.active) ?? allSpaces[0] ?? null;
    const allPanes = panes();
    const liveAgents = agents();
    const agentByTerm = new Map(liveAgents.map((a) => [a.address, a]));

    const tabs = activeSpace?.tabs ?? [];
    const leadForTab = (tabId) => {
      const tabPanes = allPanes.filter((p) => p.tab === tabId && p.terminal);
      return tabPanes.find((p) => p.program?.agent) ?? tabPanes.find((p) => p.focused) ?? tabPanes[0] ?? null;
    };

    const headerBtn = (id, label, active, onClick, tip) =>
      div()
        .id(id)
        .px(5)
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
      .px(10)
      .items_center()
      .justify_between()
      .flex_none()
      .child(
        div()
          .text_size(10)
          .font_semibold()
          .text_color(t.dim)
          .child("TABS"),
      )
      .child(
        h_flex()
          .items_center()
          .gap(4)
          .child(
            headerBtn(
              "wd-autofocus",
              this.autoFocus ? "Auto-focus" : "Manual",
              this.autoFocus,
              (_e, cx) => this.toggleAutoFocus(cx),
              "Automatically switch to a tab when its reply finishes",
            ),
          )
          .child(
            div()
              .id("wd-tab-new")
              .size(22)
              .flex_none()
              .flex()
              .items_center()
              .justify_center()
              .rounded(5)
              .text_color(t.muted)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .tooltip("New tab")
              .on_mouse_down("left", stop)
              .on_click(() => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }))
              .child(svg("mods/workspace-chrome/plus.svg").size(14)),
          )
          .child(
            div()
              .id("wd-collapse")
              .px(4)
              .py(2)
              .rounded(4)
              .text_size(11)
              .text_color(t.dim)
              .cursor_pointer()
              .hover((s) => s.text_color(t.foreground))
              .tooltip(this.collapsed ? "Show tabs" : "Hide tabs")
              .on_click((_e, cx) => this.toggleCollapse(cx))
              .child(this.collapsed ? "+" : "–"),
          ),
      );

    const rail = this.width < 90;

    if (rail) {
      const railPalette = [
        { fg: "#c4b5fd", bg: "#4c1d9566" },
        { fg: "#6ee7b7", bg: "#064e3b66" },
        { fg: "#7dd3fc", bg: "#0c4a6e66" },
        { fg: "#fcd34d", bg: "#78350f66" },
      ];
      const badgeFor = (name = "", idx = 0) => {
        const pal = railPalette[idx % railPalette.length];
        const parts = name.trim().split(/[\s._-]+/).filter(Boolean);
        const raw = parts.length >= 2 ? parts[0][0] + parts[1][0] : name.replace(/[^a-zA-Z0-9]/g, "");
        return { text: (raw.slice(0, 2) || "T").toUpperCase(), ...pal };
      };

      const railItems = tabs.map((tab, idx) => {
        const lead = leadForTab(tab.id);
        const ag = lead?.terminal ? agentByTerm.get(lead.terminal) : null;
        const status = ag?.status ?? tab.status ?? "idle";
        const program = lead?.program ?? null;
        const meta = lead?.terminal ? this.poolTerminals?.[lead.terminal] : null;
        const model = shortModel(meta?.model);
        const label = tab.name || program?.name || "Terminal";
        const active = Boolean(tab.active);
        const badge = badgeFor(label, idx);
        const dotColor =
          status === "working"
            ? (t.working ?? "#f59e0b")
            : status === "blocked"
              ? (t.blocked ?? "#ef4444")
              : status === "done"
                ? (t.done ?? "#10b981")
                : null;

        return div()
          .id(`wd-rail-tab-${tab.id}`)
          .relative()
          .size(28)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .rounded(7)
          .border_1()
          .border_color(active ? badge.fg : "#00000000")
          .bg(active ? badge.bg : t.raised)
          .cursor_pointer()
          .hover((s) => s.bg(badge.bg))
          .tooltip(model ? `${label} · ${model}` : label)
          .on_click(() => this.switchToTab(tab, lead))
          .on_mouse_down("right", (_e, cx) => {
            cx.stop_propagation();
            if (activeSpace) {
              openOverlay({
                mod: "menu",
                kind: "popup",
                width: 200,
                props: { tab: "tab", target: { id: tab.id, space: activeSpace.id } },
              });
            }
          })
          .child(
            div()
              .text_size(9.5)
              .font_bold()
              .text_color(active ? badge.fg : t.muted)
              .child(badge.text),
          )
          .when(Boolean(dotColor), (el) =>
            el.child(
              div()
                .absolute()
                .right(-1)
                .bottom(-1)
                .size(6.5)
                .rounded(99)
                .border_1()
                .border_color(t.chrome ?? t.background)
                .bg(dotColor),
            ),
          );
      });

      return v_flex()
        .id("workers-dock")
        .size_full()
        .min_h(0)
        .py(4)
        .gap(4)
        .items_center()
        .justify_end()
        .bg(t.chrome ?? t.background)
        .on_size_change((sz, cx) => {
          if (Math.abs(sz.width - this.width) > 4) {
            this.width = sz.width;
            cx.notify();
          }
        })
        .child(
          div()
            .id("wd-rail-new")
            .size(26)
            .flex_none()
            .flex()
            .items_center()
            .justify_center()
            .rounded(6)
            .text_color(t.muted)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip("New tab")
            .on_mouse_down("left", stop)
            .on_click(() => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }))
            .child(svg("mods/workspace-chrome/plus.svg").size(14)),
        )
        .children(railItems);
    }

    if (this.collapsed) {
      return v_flex()
        .id("workers-dock")
        .size_full()
        .bg(t.chrome ?? t.background)
        .justify_center()
        .on_size_change((sz, cx) => {
          if (Math.abs(sz.width - this.width) > 4) {
            this.width = sz.width;
            cx.notify();
          }
        })
        .child(header);
    }

    const rows = tabs.map((tab) => {
      const lead = leadForTab(tab.id);
      const ag = lead?.terminal ? agentByTerm.get(lead.terminal) : null;
      const status = ag?.status ?? tab.status ?? "idle";
      const program = lead?.program ?? null;
      const meta = lead?.terminal ? this.poolTerminals?.[lead.terminal] : null;
      const model = shortModel(meta?.model);
      const label = tab.name || program?.name || "Terminal";
      const active = Boolean(tab.active);
      const ink = active ? t.foreground : t.muted;

      return h_flex()
        .id(`wd-tab-${tab.id}`)
        .w_full()
        .h(ROW_H)
        .px(10)
        .gap(7)
        .items_center()
        .justify_between()
        .rounded(7)
        .bg(active ? (t.selected ?? t.raised) : "#00000000")
        .text_size(12)
        .text_color(ink)
        .cursor_pointer()
        .hover((s) => s.bg(active ? (t.selected ?? t.raised) : t.hover).text_color(t.foreground))
        .on_click(() => this.switchToTab(tab, lead))
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          if (activeSpace) {
            openOverlay({
              mod: "menu",
              kind: "popup",
              width: 200,
              props: { tab: "tab", target: { id: tab.id, space: activeSpace.id } },
            });
          }
        })
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .items_center()
            .gap(7)
            .when(Boolean(program?.icon), (el) =>
              el.child(
                div()
                  .flex_none()
                  .opacity(active ? 1 : 0.7)
                  .child(program.tint ? svg(program.icon).size(14).text_color(ink) : image(program.icon).size(14)),
              ),
            )
            .child(
              div()
                .flex_none()
                .font_medium()
                .text_color(ink)
                .truncate()
                .child(label),
            )
            .when(Boolean(model), (el) =>
              el.child(
                div()
                  .flex_1()
                  .min_w(0)
                  .text_size(9.5)
                  .text_color(t.dim)
                  .truncate()
                  .child(model),
              ),
            ),
        )
        .child(
          h_flex()
            .items_center()
            .gap(6)
            .flex_none()
            .when(status === "working", (el) =>
              el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)),
            )
            .when(status === "blocked" || status === "done", (el) =>
              el.child(div().size(6).rounded(99).bg(t[status] ?? (status === "blocked" ? "#ef4444" : "#10b981"))),
            )
            .when(active, (el) =>
              el.child(
                div()
                  .id(`wd-close-${tab.id}`)
                  .flex_none()
                  .text_color(t.dim)
                  .hover((s) => s.text_color(t.foreground))
                  .tooltip("Close tab")
                  .on_mouse_down("left", stop)
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    run("tab.close", { id: tab.id });
                  })
                  .child(svg("mods/pane/close.svg").size(12)),
              ),
            ),
        );
    });

    return v_flex()
      .id("workers-dock")
      .size_full()
      .min_h(0)
      .bg(t.chrome ?? t.background)
      .on_size_change((sz, cx) => {
        if (Math.abs(sz.width - this.width) > 4) {
          this.width = sz.width;
          cx.notify();
        }
      })
      .child(header)
      .child(
        v_flex()
          .id("wd-tab-list")
          .w_full()
          .flex_1()
          .min_h(0)
          .px(6)
          .pb(6)
          .gap(2)
          .overflow_y_scroll()
          .children(rows),
      );
  }
}
