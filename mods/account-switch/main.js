// Pop-up prompt offering to switch to the soonest-resetting Antigravity account tab.
// Props: { overlay, fromAddr, fromAccount, fromReset, toAddr, toAccount, toReset, toQuota, toTab, toPane, autoSwitch }

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, run, exec, props, closeOverlay, notify, shared, setShared, theme } from "herdr";

const AGY_POOL_SCRIPT = "{{USER_HOME_ESC}}\\.config\\herdr-app\\agy-pool.mjs";
const SNOOZE_MS = 15 * 60 * 1000;

function shortAcc(email = "") {
  return String(email || "unknown").split("@")[0];
}

function focusTarget(p) {
  const toAddr = p.toAddr;
  const live = toAddr ? agents().find((a) => a.address === toAddr) : null;
  const tabId = p.toTab || live?.tab || null;
  const paneId = p.toPane || live?.pane || null;
  if (tabId) run("tab.select", { id: tabId });
  if (paneId) run("pane.focus", { pane: paneId });
  else if (toAddr) run("pane.focus", { terminal: toAddr });
  if (toAddr) run("agent.focus", { terminal: toAddr });
}

function executeSwitch(p, { reason = "Switched" } = {}) {
  const fromAddr = p.fromAddr;
  const toAddr = p.toAddr;
  if (!fromAddr || !toAddr || fromAddr === toAddr) return;
  const targetLabel = `${shortAcc(p.toAccount)} (${toAddr})`;

  // Switch the visible tab immediately before the overlay closes
  focusTarget(p);
  notify({
    title: `${reason} to ${targetLabel}`,
    body: p.toReset ? `Resets soonest (${p.toReset}). Handing off context...` : "Handing off context...",
    level: "success",
    timeout: 5000,
  });

  // agy-pool.mjs also focuses the target tab after sending the handoff prompt
  exec("node", [AGY_POOL_SCRIPT, "handoff", fromAddr, "--to", toAddr, "--reason", "reset"], { timeout: 20000 })
    .then((res) => {
      if (res?.code !== 0) {
        notify({
          title: `Handoff warning for ${targetLabel}`,
          body: (res?.stderr || res?.stdout || "Auto-handoff returned an error — run /resume manually.").slice(0, 140),
          level: "warning",
          timeout: 7000,
        });
      }
    })
    .catch((err) => {
      notify({
        title: `Handoff warning for ${targetLabel}`,
        body: String(err?.message ?? err).slice(0, 140),
        level: "warning",
        timeout: 7000,
      });
    });
}

function executeCompactResume(p) {
  const fromAddr = p.fromAddr;
  const toAddr = p.toAddr;
  if (!fromAddr || !toAddr || fromAddr === toAddr) return;
  const targetLabel = `${shortAcc(p.toAccount)} (${toAddr})`;

  notify({
    title: `Compacting ${shortAcc(p.fromAccount)}…`,
    body: `Will focus ${targetLabel} and open /resume once compacted.`,
    level: "info",
    timeout: 6000,
  });

  exec("node", [AGY_POOL_SCRIPT, "compact-resume", fromAddr, "--to", toAddr], { timeout: 45000 })
    .then((res) => {
      if (res?.code !== 0) {
        focusTarget(p);
        notify({
          title: `Focused ${targetLabel}`,
          body: (res?.stderr || res?.stdout || "Run /resume manually.").slice(0, 140),
          level: "warning",
          timeout: 7000,
        });
      }
    })
    .catch((err) => {
      focusTarget(p);
      notify({
        title: `Focused ${targetLabel}`,
        body: String(err?.message ?? err).slice(0, 140),
        level: "warning",
        timeout: 7000,
      });
    });
}

export default class AccountSwitch extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.autoSwitch = Boolean(shared("agy.autoSwitch"));
  }

  stay() {
    const p = props() ?? {};
    setShared("agy.switchSnoozeUntil", Date.now() + SNOOZE_MS);
    if (p.overlay) closeOverlay(p.overlay);
  }

  switchNow() {
    const p = props() ?? {};
    setShared("agy.switchSnoozeUntil", Date.now() + 60 * 1000);
    executeSwitch(p, { reason: "Switched" });
    if (p.overlay) closeOverlay(p.overlay);
  }

  compactResume() {
    const p = props() ?? {};
    setShared("agy.switchSnoozeUntil", Date.now() + 60 * 1000);
    executeCompactResume(p);
    if (p.overlay) closeOverlay(p.overlay);
  }

  toggleAuto(cx) {
    const next = !this.autoSwitch;
    this.autoSwitch = next;
    setShared("agy.autoSwitch", next);
    if (next) {
      // Enabling Auto-switch acts immediately on this prompt too
      const p = props() ?? {};
      setShared("agy.switchSnoozeUntil", Date.now() + 60 * 1000);
      executeSwitch(p, { reason: "Auto-switch ON · moved" });
      if (p.overlay) closeOverlay(p.overlay);
      return;
    }
    cx.notify();
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const fromLabel = shortAcc(p.fromAccount);
    const toLabel = shortAcc(p.toAccount);
    const autoOn = this.autoSwitch;

    const btn = (id, label, bg, fg, border, onClick) =>
      h_flex()
        .id(id)
        .h(32)
        .px(12)
        .items_center()
        .justify_center()
        .rounded(8)
        .border_1()
        .border_color(border)
        .bg(bg)
        .text_color(fg)
        .text_size(12)
        .font_medium()
        .cursor_pointer()
        .hover((s) => s.opacity(0.88))
        .on_click(onClick)
        .child(label);

    return v_flex()
      .id("account-switch")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "enter") this.switchNow();
        else if (e.key === "escape") this.stay();
        else return;
        cx.stop_propagation();
      })
      .size_full()
      .min_h(0)
      .p(18)
      .gap(12)
      .rounded(10)
      .border_1()
      .border_color("#10b98155")
      .bg(t.popover)
      .text_size(13)
      .child(
        h_flex()
          .items_center()
          .gap(8)
          .child(div().size(8).rounded(99).bg("#10b981").flex_none())
          .child(
            div()
              .flex_1()
              .text_size(14.5)
              .font_semibold()
              .text_color(t.foreground)
              .child(`Switch to ${toLabel} (${p.toAddr ?? "?"})?`),
          )
          .child(div().text_size(11).text_color(t.dim).child("Esc")),
      )
      .child(
        v_flex()
          .gap(6)
          .p(10)
          .rounded(8)
          .bg(t.raised)
          .text_size(12)
          .child(
            h_flex()
              .justify_between()
              .gap(8)
              .child(div().text_color(t.dim).child("Current"))
              .child(
                div()
                  .text_color(t.muted)
                  .child(`${fromLabel} (${p.fromAddr ?? "?"})${p.fromReset ? ` · resets in ${p.fromReset}` : ""}`),
              ),
          )
          .child(
            h_flex()
              .justify_between()
              .gap(8)
              .child(div().text_color("#34d399").font_medium().child("Use first"))
              .child(
                div()
                  .text_color(t.foreground)
                  .font_medium()
                  .child(`${toLabel} (${p.toAddr ?? "?"}) · ${p.toQuota ?? "quota ok"}${p.toReset ? ` · resets in ${p.toReset}` : ""}`),
              ),
          ),
      )
      .child(
        div()
          .text_size(11.5)
          .text_color(t.dim)
          .child("Lean switch sends a 22-line handoff (cheapest on long chats). Compact + Resume condenses context then opens /resume."),
      )
      .child(
        h_flex()
          .mt(2)
          .items_center()
          .justify_between()
          .gap(8)
          .child(
            btn(
              "auto-switch-toggle",
              autoOn ? "Auto: ON" : "Auto: OFF",
              autoOn ? "#064e3b" : t.raised,
              autoOn ? "#6ee7b7" : t.muted,
              autoOn ? "#10b981" : t.input,
              (_e, cx) => this.toggleAuto(cx),
            ),
          )
          .child(
            h_flex()
              .gap(6)
              .child(btn("stay", "Stay", t.raised, t.foreground, t.input, () => this.stay()))
              .child(btn("compact-resume", "Compact + Resume", t.raised, "#bae6fd", "#38bdf866", () => this.compactResume()))
              .child(btn("yes-switch", "Lean switch", "#10b981", "#04160e", "#10b981", () => this.switchNow())),
          ),
      );
  }
}
