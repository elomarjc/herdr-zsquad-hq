// Minimal top bar for anime-hq layout (tabs live in the left sidebar workers-dock instead).
// Keeps window drag, Files/Changes panel toggles, sidebar restore, and min/max/close buttons.

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, run, shared, theme, layout, window, settings } from "herdr";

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

    const crumb = [activeSpace?.name, activeTab?.name].filter(Boolean).join(" / ");
    const zoom = settings().zoom || 1;

    return h_flex()
      .id("anime-topbar")
      .size_full()
      .px(10)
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
        div()
          .flex_1()
          .min_w(0)
          .text_size(11.5 / (zoom > 1.2 ? 1.05 : 1))
          .font_medium()
          .text_color(t.dim)
          .truncate()
          .child(crumb),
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
