// Single unified top bar for anime-hq layout (replaces both sheet-tabs and sheet-pane header).
// Shows program icon + active account/tab + space + cwd, plus Files/Changes & window buttons.

import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, panes, focused, run, shared, setShared, theme, layout, window, home } from "herdr";

const stop = (_e, cx) => cx.stop_propagation();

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
  init() {}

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

    const program = activePane?.program ?? null;
    const tabLabel = activeTab?.name || program?.name || "Terminal";
    const cwd = shortPath(activePane?.cwd || foc?.cwd || activeSpace?.folder || "");

    const rawHint = shared("agy.switchHint");
    const hint =
      rawHint && rawHint.name && (!rawHint.until || Date.now() < rawHint.until) && rawHint.addr !== foc?.terminal
        ? rawHint
        : null;
    const switchPill = hint
      ? h_flex()
          .id("tb-switch-hint")
          .h(22)
          .px(8)
          .gap(6)
          .flex_none()
          .items_center()
          .rounded(6)
          .border_1()
          .border_color("#10b98166")
          .bg("#064e3b88")
          .text_size(10.5)
          .font_medium()
          .text_color("#a7f3d0")
          .cursor_pointer()
          .hover((s) => s.bg("#065f46bb"))
          .tooltip(`${hint.name} resets sooner (${hint.resetStr}${hint.quotaStr ? ` · ${hint.quotaStr}` : ""}) — click to switch`)
          .on_mouse_down("left", stop)
          .on_click(() => {
            setShared("agy.switchHint", null);
            if (hint.tab) run("tab.select", { id: hint.tab });
            if (hint.pane) run("pane.focus", { pane: hint.pane });
            else if (hint.addr) run("pane.focus", { terminal: hint.addr });
            if (hint.addr) run("agent.focus", { terminal: hint.addr });
          })
          .child(div().size(5.5).rounded(99).bg("#34d399").flex_none())
          .child(div().child(`Switch to ${hint.name} · ${hint.resetStr}`))
          .child(
            div()
              .id("tb-switch-dismiss")
              .pl(2)
              .text_color("#6ee7b7")
              .hover((s) => s.text_color("#ffffff"))
              .tooltip("Dismiss")
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                setShared("agy.switchHint", null);
                setShared("agy.switchSnoozeUntil", Date.now() + 15 * 60 * 1000);
              })
              .child("×"),
          )
      : null;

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
          .when(Boolean(switchPill), (el) => el.child(switchPill))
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
