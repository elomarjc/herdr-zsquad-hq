// Small native-style notification toast anchored in the top-right corner of the terminal
// (never overlapping the Z-Squad War Room on the right). Click to switch tab, auto-dismisses.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, closeOverlay, run, setShared, theme } from "herdr";

const AUTO_CLOSE_MS = 12000;

export default class SwitchToast extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.timer = cx.timer.after(p.timeout ?? AUTO_CLOSE_MS, () => {
      if (p.overlay) closeOverlay(p.overlay);
    });
  }

  dismiss() {
    const p = props() ?? {};
    setShared("agy.switchHint", null);
    setShared("agy.switchSnoozeUntil", Date.now() + 15 * 60 * 1000);
    if (p.overlay) closeOverlay(p.overlay);
  }

  go() {
    const p = props() ?? {};
    setShared("agy.switchHint", null);
    if (p.tab) run("tab.select", { id: p.tab });
    if (p.pane) run("pane.focus", { pane: p.pane });
    else if (p.addr) run("pane.focus", { terminal: p.addr });
    if (p.addr) run("agent.focus", { terminal: p.addr });
    if (p.overlay) closeOverlay(p.overlay);
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const title = p.title || `Switch to ${p.name ?? "next account"}?`;
    const body = p.body || `${p.resetStr ? `Resets in ${p.resetStr}` : "Resets sooner"} · Click to switch`;

    return h_flex()
      .id("switch-toast")
      .size_full()
      .px(14)
      .gap(10)
      .items_center()
      .rounded(10)
      .border_1()
      .border_color(t.input)
      .bg(t.popover)
      .shadow_md()
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => this.go())
      .child(div().size(8).rounded(99).bg(t.accent ?? "#38bdf8").flex_none())
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(1)
          .child(
            div()
              .text_size(12.5)
              .font_semibold()
              .text_color(t.foreground)
              .truncate()
              .child(title),
          )
          .child(
            div()
              .text_size(11)
              .text_color(t.muted)
              .truncate()
              .child(body),
          ),
      )
      .child(
        div()
          .id("switch-toast-close")
          .flex_none()
          .px(4)
          .py(2)
          .rounded(4)
          .text_size(12)
          .text_color(t.dim)
          .cursor_pointer()
          .hover((s) => s.text_color(t.foreground))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.dismiss();
          })
          .child("×"),
      );
  }
}
