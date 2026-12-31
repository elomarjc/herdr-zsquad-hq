// 5 Switchable Iconic Open-Floor Anime Worlds for Z-Squad HQ
// Zero chairs, desks, stools, sofas, ropes, or clutter — pure open walkable floors!
// All 9 brothers walk, spar, train, nap, carry crates, and sit cross-legged freely anywhere inside walkBounds.

export const WORLDS = [
  {
    id: "dojo",
    shortLabel: "Dojo",
    title: "Z-Squad Dojo",
    image: "mods/anime-hq/sprites/world-dojo.png",
    hasBakedTableItems: false,
    accent: "#3b82f6",
    arenaBox: { minX: 0.22, maxX: 0.78, minY: 0.36, maxY: 0.62 },
    walkBounds: { minX: 0.12, maxX: 0.88, minY: 0.24, maxY: 0.88 },
    obstacles: [],
    circle: { cx: 0.50, cy: 0.56, rx: 0.34, ry: 0.25 },
    stations: {
      study:       { x: 0.22, y: 0.29, kind: "floor_chill", label: "North West" },
      pc_1:        { x: 0.76, y: 0.29, kind: "floor_chill", label: "North East" },
      bookshelf:   { x: 0.42, y: 0.25, kind: "stand",       label: "Window Left" },
      scroll_spot: { x: 0.58, y: 0.26, kind: "stand",       label: "Window Right" },
      arena_l:     { x: 0.30, y: 0.49, kind: "arena",       label: "Tatami West" },
      arena_c:     { x: 0.50, y: 0.50, kind: "arena",       label: "Tatami Center" },
      arena_r:     { x: 0.70, y: 0.49, kind: "arena",       label: "Tatami East" },
      floor_1:     { x: 0.32, y: 0.66, kind: "floor_chill", label: "South West Mat" },
      floor_2:     { x: 0.68, y: 0.66, kind: "floor_chill", label: "South East Mat" },
      table_l:     { x: 0.24, y: 0.79, kind: "stand",       label: "Lower West" },
      table_r:     { x: 0.50, y: 0.80, kind: "stand",       label: "Lower Center" },
      pc_2:        { x: 0.76, y: 0.79, kind: "stand",       label: "Lower East" },
    },
    propAnchors: {
      dummy_1: { x: 0.13, y: 0.49, kind: "dummy", size: 44 },
      crate_1: { x: 0.86, y: 0.52, kind: "crate", size: 36 },
      vase_1:  { x: 0.32, y: 0.21, kind: "vase",  size: 28 },
    },
  },
  {
    id: "kame",
    shortLabel: "Kame",
    title: "Kame House Sand Deck",
    image: "mods/anime-hq/sprites/world-kame.png",
    hasBakedTableItems: false,
    accent: "#f97316",
    arenaBox: { minX: 0.22, maxX: 0.78, minY: 0.34, maxY: 0.72 },
    walkBounds: { minX: 0.12, maxX: 0.88, minY: 0.24, maxY: 0.88 },
    obstacles: [],
    circle: { cx: 0.50, cy: 0.58, rx: 0.34, ry: 0.25 },
    stations: {
      study:       { x: 0.24, y: 0.31, kind: "floor_chill", label: "Sand NW" },
      pc_1:        { x: 0.76, y: 0.31, kind: "floor_chill", label: "Sand NE" },
      bookshelf:   { x: 0.41, y: 0.26, kind: "stand",       label: "Window Left" },
      scroll_spot: { x: 0.59, y: 0.27, kind: "stand",       label: "Ocean View" },
      arena_l:     { x: 0.30, y: 0.50, kind: "arena",       label: "Sand West" },
      arena_c:     { x: 0.50, y: 0.51, kind: "arena",       label: "Sand Center" },
      arena_r:     { x: 0.70, y: 0.50, kind: "arena",       label: "Sand East" },
      floor_1:     { x: 0.32, y: 0.68, kind: "floor_chill", label: "Sand SW" },
      floor_2:     { x: 0.68, y: 0.68, kind: "floor_chill", label: "Sand SE" },
      table_l:     { x: 0.24, y: 0.81, kind: "stand",       label: "Deck West" },
      table_r:     { x: 0.50, y: 0.82, kind: "stand",       label: "Deck Center" },
      pc_2:        { x: 0.76, y: 0.81, kind: "stand",       label: "Deck East" },
    },
    propAnchors: {
      dummy_1: { x: 0.13, y: 0.50, kind: "dummy", size: 44 },
      crate_1: { x: 0.86, y: 0.52, kind: "crate", size: 36 },
      vase_1:  { x: 0.26, y: 0.21, kind: "vase",  size: 28 },
    },
  },
  {
    id: "konoha",
    shortLabel: "Konoha",
    title: "Hidden Leaf Courtyard",
    image: "mods/anime-hq/sprites/world-konoha.png",
    hasBakedTableItems: false,
    accent: "#22c55e",
    arenaBox: { minX: 0.22, maxX: 0.78, minY: 0.32, maxY: 0.72 },
    walkBounds: { minX: 0.12, maxX: 0.88, minY: 0.24, maxY: 0.88 },
    obstacles: [],
    circle: { cx: 0.50, cy: 0.57, rx: 0.34, ry: 0.25 },
    stations: {
      study:       { x: 0.24, y: 0.30, kind: "floor_chill", label: "Stone NW" },
      pc_1:        { x: 0.76, y: 0.30, kind: "floor_chill", label: "Stone NE" },
      bookshelf:   { x: 0.42, y: 0.26, kind: "stand",       label: "Lantern Left" },
      scroll_spot: { x: 0.58, y: 0.27, kind: "stand",       label: "Lantern Right" },
      arena_l:     { x: 0.30, y: 0.50, kind: "arena",       label: "Ground West" },
      arena_c:     { x: 0.50, y: 0.51, kind: "arena",       label: "Ground Center" },
      arena_r:     { x: 0.70, y: 0.50, kind: "arena",       label: "Ground East" },
      floor_1:     { x: 0.32, y: 0.68, kind: "floor_chill", label: "Ground SW" },
      floor_2:     { x: 0.68, y: 0.68, kind: "floor_chill", label: "Ground SE" },
      table_l:     { x: 0.24, y: 0.81, kind: "stand",       label: "Edge West" },
      table_r:     { x: 0.50, y: 0.82, kind: "stand",       label: "Edge Center" },
      pc_2:        { x: 0.76, y: 0.81, kind: "stand",       label: "Edge East" },
    },
    propAnchors: {
      dummy_1: { x: 0.13, y: 0.50, kind: "dummy", size: 44 },
      crate_1: { x: 0.86, y: 0.52, kind: "crate", size: 36 },
      vase_1:  { x: 0.30, y: 0.21, kind: "vase",  size: 28 },
    },
  },
  {
    id: "jujutsu",
    shortLabel: "Jujutsu",
    title: "Jujutsu High Terrace",
    image: "mods/anime-hq/sprites/world-jujutsu.png",
    hasBakedTableItems: false,
    accent: "#06b6d4",
    arenaBox: { minX: 0.22, maxX: 0.78, minY: 0.30, maxY: 0.72 },
    walkBounds: { minX: 0.12, maxX: 0.88, minY: 0.24, maxY: 0.88 },
    obstacles: [],
    circle: { cx: 0.50, cy: 0.57, rx: 0.34, ry: 0.25 },
    stations: {
      study:       { x: 0.24, y: 0.29, kind: "floor_chill", label: "Slate NW" },
      pc_1:        { x: 0.76, y: 0.29, kind: "floor_chill", label: "Slate NE" },
      bookshelf:   { x: 0.41, y: 0.25, kind: "stand",       label: "Shoji Left" },
      scroll_spot: { x: 0.59, y: 0.26, kind: "stand",       label: "Moon Door" },
      arena_l:     { x: 0.30, y: 0.50, kind: "arena",       label: "Court West" },
      arena_c:     { x: 0.50, y: 0.51, kind: "arena",       label: "Court Center" },
      arena_r:     { x: 0.70, y: 0.50, kind: "arena",       label: "Court East" },
      floor_1:     { x: 0.32, y: 0.68, kind: "floor_chill", label: "Court SW" },
      floor_2:     { x: 0.68, y: 0.68, kind: "floor_chill", label: "Court SE" },
      table_l:     { x: 0.24, y: 0.81, kind: "stand",       label: "Walk West" },
      table_r:     { x: 0.50, y: 0.82, kind: "stand",       label: "Walk Center" },
      pc_2:        { x: 0.76, y: 0.81, kind: "stand",       label: "Walk East" },
    },
    propAnchors: {
      dummy_1: { x: 0.13, y: 0.50, kind: "dummy", size: 44 },
      crate_1: { x: 0.86, y: 0.52, kind: "crate", size: 36 },
      vase_1:  { x: 0.30, y: 0.20, kind: "vase",  size: 28 },
    },
  },
  {
    id: "majlis",
    shortLabel: "Majlis",
    title: "Nordic-Islamic Majlis Hall",
    image: "mods/anime-hq/sprites/world-majlis.png",
    hasBakedTableItems: false,
    accent: "#10b981",
    arenaBox: { minX: 0.22, maxX: 0.78, minY: 0.36, maxY: 0.66 },
    walkBounds: { minX: 0.12, maxX: 0.88, minY: 0.25, maxY: 0.88 },
    obstacles: [],
    circle: { cx: 0.50, cy: 0.58, rx: 0.34, ry: 0.25 },
    stations: {
      study:       { x: 0.28, y: 0.35, kind: "floor_chill", label: "Carpet NW" },
      pc_1:        { x: 0.72, y: 0.35, kind: "floor_chill", label: "Carpet NE" },
      bookshelf:   { x: 0.42, y: 0.28, kind: "stand",       label: "Arches Left" },
      scroll_spot: { x: 0.58, y: 0.28, kind: "stand",       label: "Arches Right" },
      arena_l:     { x: 0.30, y: 0.53, kind: "arena",       label: "Oak West" },
      arena_c:     { x: 0.50, y: 0.54, kind: "arena",       label: "Oak Center" },
      arena_r:     { x: 0.70, y: 0.53, kind: "arena",       label: "Oak East" },
      floor_1:     { x: 0.32, y: 0.69, kind: "floor_chill", label: "South West" },
      floor_2:     { x: 0.68, y: 0.69, kind: "floor_chill", label: "South East" },
      table_l:     { x: 0.24, y: 0.81, kind: "stand",       label: "Lower West" },
      table_r:     { x: 0.50, y: 0.82, kind: "stand",       label: "Lower Center" },
      pc_2:        { x: 0.76, y: 0.81, kind: "stand",       label: "Lower East" },
    },
    propAnchors: {
      dummy_1: { x: 0.13, y: 0.53, kind: "dummy", size: 44 },
      crate_1: { x: 0.86, y: 0.55, kind: "crate", size: 36 },
      vase_1:  { x: 0.30, y: 0.23, kind: "vase",  size: 28 },
    },
  },
];

// Keep every actor cleanly inside the open walkable floor rectangle!
export function clampToFloor(world, x, y) {
  const b = world.walkBounds;
  let nx = Math.max(b.minX, Math.min(b.maxX, x));
  let ny = Math.max(b.minY, Math.min(b.maxY, y));
  for (const ob of world.obstacles ?? []) {
    if (nx > ob.minX && nx < ob.maxX && ny > ob.minY && ny < ob.maxY) {
      const dLeft = nx - ob.minX;
      const dRight = ob.maxX - nx;
      const dTop = ny - ob.minY;
      const dBot = ob.maxY - ny;
      const m = Math.min(dLeft, dRight, dTop, dBot);
      if (m === dLeft) nx = ob.minX - 0.01;
      else if (m === dRight) nx = ob.maxX + 0.01;
      else if (m === dTop) ny = ob.minY - 0.01;
      else ny = ob.maxY + 0.01;
    }
  }
  nx = Math.max(b.minX, Math.min(b.maxX, nx));
  ny = Math.max(b.minY, Math.min(b.maxY, ny));
  return { x: nx, y: ny };
}

export const WORLD_BY_ID = new Map(WORLDS.map((w) => [w.id, w]));
export const DEFAULT_WORLD_ID = "dojo";
