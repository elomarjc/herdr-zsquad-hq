// Single unified top bar for anime-hq layout (replaces both sheet-tabs and sheet-pane header).
// Also pops the small `switch-toast` right in the top-right corner of the TERMINAL (never over Z-Squad).

import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, panes, focused, run, shared, setShared, openOverlay, theme, layout, window, home, checking } from "herdr";

const stop = (_e, cx) => cx.stop_propagation();
const TOAST_W = 284;
const TOAST_H = 62;

function findNode(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const ch of node.children ?? []) {
    const hit = findNode(ch, id);
    if (hit) return hit;
  }
  return null;
}

function shortPath(p = "") {
  if (!p) return "";
  const h = home() || "";
  if (h && p.toLowerCase().startsWith(h.toLowerCase())) {
    return "~" + p.slice(h.length);
  }
  return p;
}

export default class AnimeTopbar extends View {
  init() {
    this.workWidth = 0;
    this.lastHintKey = "";
  }

  maybeShowTerminalToast(root, sidebar, hint, foc) {
    if (checking()) return;
    if (!hint || !hint.name || (hint.until && Date.now() >= hint.until) || hint.addr === foc?.terminal) {
      return;
    }
    const key = `${hint.addr}:${hint.until ?? ""}`;
    if (key === this.lastHintKey) return;
    this.lastHintKey = key;

    const sidebarW = sidebar?.hidden ? 0 : (sidebar?.size?.px ?? 268);
    const panel = findNode(root, "panel");
    const panelW = panel && !panel.hidden ? (panel?.size?.px ?? 368) : 0;
    const hq = findNode(root, "anime-hq");
    const hqW = hq && !hq.hidden ? (hq?.size?.px ?? 338) : 0;
    const termW = Math.max(TOAST_W + 24, (this.workWidth || 960) - panelW - hqW);
    const x = Math.max(sidebarW + 12, Math.round(sidebarW + termW - TOAST_W - 18));
    const y = 44;

    openOverlay({
      mod: "switch-toast",
      kind: "window",
      key: "agy-switch-toast",
      frame: "none",
      width: TOAST_W,
      height: TOAST_H,
      at: { x, y },
      props: {
        tab: hint.tab,
        pane: hint.pane,
        addr: hint.addr,
        name: hint.name,
        resetStr: hint.resetStr,
        quotaStr: hint.quotaStr,
        title: `Switch to ${hint.name}?`,
        body: `Resets in ${hint.resetStr}${hint.quotaStr ? ` (${hint.quotaStr})` : ""} · Click to switch`,
        timeout: 12000,
      },
    });
    setShared("agy.switchHint", null);
  }

  render() {
    const t = theme();
    const w = window();
    const root = layout();
    const sidebar = findNode(root, "sidebar");
    const panel = findNode(root, "panel");
    const body = findNode(root, "panel-body");
    const shownPanel = panel && !panel.hidden ? body?.active ?? null : null;
    const enabled = shared("workspace.panels") ?? ["files", "changes"];
    const windows = w?.platform === "windows";

    const activeSpace = spaces().find((s) => s.active) ?? null;
    const activeTab = activeSpace?.tabs?.find((tab) => tab.active) ?? null;
    const foc = focused();
    const allPanes = panes();
    const activePane =
      (foc?.pane ? allPanes.find((p) => p.pane === foc.pane) : null) ??
      (activeTab ? allPanes.find((p) => p.tab === activeTab.id && p.program?.agent) : null) ??
      (activeTab ? allPanes.find((p) => p.tab === activeTab.id) : null);

    this.maybeShowTerminalToast(root, sidebar, shared("agy.switchHint"), foc);

    const program = activePane?.program ?? null;
    const tabLabel = activeTab?.name || program?.name || "Terminal";
    const cwd = shortPath(activePane?.cwd || foc?.cwd || activeSpace?.folder || "");

    const captionSize = windows ? 28 : 22;
    const winIcon = (name) => svg(`mods/tabs/win-${name}.svg`).size(windows ? 15 : 13);

    const iconBtn = (id, icon, label, onClick, active = false, size = 26) =>
      div()
        .id(id)
        .size(size)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(6)
        .bg(active ? (t.selected ?? t.raised) : "#00000000")
        .text_color(active ? t.foreground : t.muted)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .accessibility_label(label)
        .tooltip(label)
        .on_mouse_down("left", stop)
        .on_click(onClick)
        .child(icon);

    const togglePanel = (value) => {
      if (shownPanel === value) {
        run("layout.hide", { id: "panel" });
      } else {
        run("layout.select", { stack: "panel-body", child: value });
        run("layout.show", { id: "panel" });
      }
    };

    return h_flex()
      .id("anime-topbar")
      .size_full()
      .px(12)
      .items_center()
      .justify_between()
      .gap(8)
      .bg(t.chrome ?? t.background)
      .on_size_change((sz) => {
        if (Math.abs(sz.width - this.workWidth) > 2) this.workWidth = sz.width;
      })
      .when(Boolean(sidebar?.hidden), (el) =>
        el.child(
          iconBtn(
            "tb-restore-sidebar",
            svg("mods/workspace-chrome/sidebar.svg").size(15),
            "Show sidebar",
            () => run("layout.show", { id: "sidebar" }),
          ),
        ),
      )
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
                .child(program.tint ? svg(program.icon).size(14).text_color(t.foreground) : image(program.icon).size(14)),
            ),
          )
          .child(
            div()
              .text_size(12)
              .font_semibold()
              .text_color(t.foreground)
              .flex_none()
              .child(tabLabel),
          )
          .when(Boolean(activeSpace?.name), (el) =>
            el.child(
              div()
                .text_size(11)
                .text_color(t.dim)
                .flex_none()
                .child(`· ${activeSpace.name}`),
            ),
          )
          .when(Boolean(cwd), (el) =>
            el.child(
              div()
                .flex_1()
                .min_w(0)
                .text_size(11)
                .text_color(t.dim)
                .truncate()
                .child(cwd),
            ),
          ),
      )
      .child(
        h_flex()
          .items_center()
          .gap(4)
          .flex_none()
          .when(enabled.includes("files"), (el) =>
            el.child(
              iconBtn(
                "tb-files",
                svg("mods/files/file.svg").size(14),
                "Files",
                () => togglePanel("files"),
                shownPanel === "files",
              ),
            ),
          )
          .when(enabled.includes("changes"), (el) =>
            el.child(
              iconBtn(
                "tb-changes",
                svg("mods/changes/changes.svg").size(14),
                "Changes",
                () => togglePanel("changes"),
                shownPanel === "changes",
              ),
            ),
          )
          .when(Boolean(w?.buttons), (el) =>
            el.child(
              h_flex()
                .ml(10)
                .gap(4)
                .flex_none()
                .child(iconBtn("tb-min", winIcon("min"), "Minimize", () => run("window.minimize"), false, captionSize))
                .child(
                  iconBtn(
                    "tb-max",
                    winIcon(w.maximized ? "restore" : "max"),
                    w.maximized ? "Restore" : "Maximize",
                    () => run("window.maximize"),
                    false,
                    captionSize,
                  ),
                )
                .child(iconBtn("tb-close", winIcon("close"), "Close window", () => run("window.close"), false, captionSize)),
            ),
          ),
      );
  }
}
