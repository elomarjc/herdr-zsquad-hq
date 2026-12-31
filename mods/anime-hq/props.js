// Interactive World Props State Engine (toggleable PCs, sliding chairs, carryable crates, breakable/repairable dummy & vase, dynamic lounge tabletop, floor cracks)

export class WorldProps {
  constructor() {
    this.states = new Map(); // worldId -> { props: Map<id, obj>, cracks: [], shakeUntil: 0 }
  }

  ensure(world) {
    if (this.states.has(world.id)) return this.states.get(world.id);
    const props = new Map();
    for (const [id, spec] of Object.entries(world.propAnchors)) {
      props.set(id, {
        id,
        kind: spec.kind,
        x: spec.x,
        y: spec.y,
        homeX: spec.x,
        homeY: spec.y,
        tx: spec.x,
        ty: spec.y,
        size: spec.size,
        station: spec.station ?? null,
        powered: id === "pc_1", // command PC starts on
        broken: false,
        carriedBy: null,
        tableMode: "feast", // "feast" | "cards" | "empty"
        dirty: false,
        lastChangedAt: 0,
      });
    }
    const state = { props, cracks: [], shakeUntil: 0 };
    this.states.set(world.id, state);
    return state;
  }

  get(world) {
    return this.ensure(world);
  }

  getProp(world, id) {
    return this.ensure(world).props.get(id) ?? null;
  }

  setPcPower(world, id, on) {
    const p = this.getProp(world, id);
    if (!p || p.kind !== "pc" || p.powered === on) return false;
    p.powered = on;
    p.lastChangedAt = Date.now();
    return true;
  }

  togglePc(world, id) {
    const p = this.getProp(world, id);
    if (!p || p.kind !== "pc") return false;
    p.powered = !p.powered;
    p.lastChangedAt = Date.now();
    return p.powered;
  }

  slideChairForStation(world, stationName, occupied) {
    const state = this.ensure(world);
    let dirty = false;
    for (const p of state.props.values()) {
      if (p.station !== stationName) continue;
      const targetX = occupied ? p.homeX : p.homeX;
      const targetY = occupied ? Math.min(0.90, p.homeY + 0.025) : p.homeY;
      if (Math.abs(p.tx - targetX) > 0.002 || Math.abs(p.ty - targetY) > 0.002) {
        p.tx = targetX;
        p.ty = targetY;
        dirty = true;
      }
    }
    return dirty;
  }

  nudgeChair(world, id) {
    const p = this.getProp(world, id);
    if (!p || !p.kind.startsWith("chair")) return false;
    p.tx = Math.max(0.10, Math.min(0.90, p.homeX + (Math.random() * 0.05 - 0.025)));
    p.ty = Math.max(0.18, Math.min(0.90, p.homeY + (Math.random() * 0.04 - 0.01)));
    p.dirty = true;
    return true;
  }

  breakProp(world, id, now = Date.now()) {
    const state = this.ensure(world);
    const p = state.props.get(id);
    if (!p || !["dummy", "crate", "vase"].includes(p.kind) || p.broken) return false;
    p.broken = true;
    p.carriedBy = null;
    p.lastChangedAt = now;
    state.shakeUntil = now + 380;
    state.cracks.push({
      id: `crack-${now}-${id}`,
      x: p.x,
      y: p.y + 0.02,
      size: p.kind === "dummy" ? 72 : 56,
      until: now + 26000,
    });
    if (state.cracks.length > 4) state.cracks.shift();
    return true;
  }

  repairProp(world, id, now = Date.now()) {
    const state = this.ensure(world);
    const p = state.props.get(id);
    if (!p || !["dummy", "crate", "vase"].includes(p.kind)) return false;
    const wasBroken = p.broken;
    p.broken = false;
    p.tx = p.homeX;
    p.ty = p.homeY;
    p.lastChangedAt = now;
    state.cracks = state.cracks.filter((c) => Math.hypot(c.x - p.x, c.y - p.y) > 0.08);
    return wasBroken;
  }

  addImpactCrack(world, x, y, size = 76, now = Date.now()) {
    const state = this.ensure(world);
    state.shakeUntil = now + 360;
    state.cracks.push({ id: `crack-${now}-${Math.random().toString(36).slice(2, 6)}`, x, y, size, until: now + 20000 });
    if (state.cracks.length > 4) state.cracks.shift();
  }

  setTableMode(world, mode) {
    const p = this.getProp(world, "table_slot");
    if (!p || p.tableMode === mode) return false;
    p.tableMode = mode;
    return true;
  }

  pickUpCrate(world, actorId) {
    const p = this.getProp(world, "crate_1");
    if (!p || p.broken || p.carriedBy) return null;
    p.carriedBy = actorId;
    return p;
  }

  dropCrate(world, actorId, x, y) {
    const p = this.getProp(world, "crate_1");
    if (!p || p.carriedBy !== actorId) return false;
    p.carriedBy = null;
    p.x = x;
    p.y = y;
    p.tx = x;
    p.ty = y;
    p.lastChangedAt = Date.now();
    return true;
  }

  findBrokenProp(world) {
    const state = this.ensure(world);
    for (const p of state.props.values()) {
      if (p.broken) return p;
    }
    return null;
  }

  spriteFor(p) {
    if (p.kind === "pc") return `mods/anime-hq/sprites/props/pc-${p.powered ? "on" : "off"}.webp`;
    if (p.kind === "chair-office") return "mods/anime-hq/sprites/props/chair-office.webp";
    if (p.kind === "chair-wood") return "mods/anime-hq/sprites/props/chair-wood.webp";
    if (p.kind === "dummy") return `mods/anime-hq/sprites/props/dummy-${p.broken ? "broken" : "intact"}.webp`;
    if (p.kind === "crate") return `mods/anime-hq/sprites/props/crate-${p.broken ? "broken" : "intact"}.webp`;
    if (p.kind === "vase") return `mods/anime-hq/sprites/props/vase-${p.broken ? "broken" : "intact"}.webp`;
    if (p.kind === "table") {
      if (p.tableMode === "cards") return "mods/anime-hq/sprites/props/table-cards.webp";
      if (p.tableMode === "feast") return "mods/anime-hq/sprites/props/table-feast.webp";
      return null;
    }
    return null;
  }

  step(world, now) {
    const state = this.ensure(world);
    let dirty = false;
    for (const p of state.props.values()) {
      if (p.carriedBy) continue;
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      if (Math.hypot(dx, dy) > 0.002) {
        p.x += dx * 0.25;
        p.y += dy * 0.25;
        dirty = true;
      } else if (dx !== 0 || dy !== 0) {
        p.x = p.tx;
        p.y = p.ty;
      }
    }
    const before = state.cracks.length;
    state.cracks = state.cracks.filter((c) => now < c.until);
    if (state.cracks.length !== before) dirty = true;
    if (now < state.shakeUntil) dirty = true;
    return dirty;
  }
}
