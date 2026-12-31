import { readdir, exists } from "fs/promises";
import { spaces, run, exec, checking, window } from "herdr";

const GITHUB_ROOT = "{{REPOS_ROOT_ESC}}";
const GITHUB_NORM = GITHUB_ROOT.replace(/\\/g, "/").toLowerCase();
const ICON_SYNC_SCRIPT = "{{USER_HOME_ESC}}\\.config\\herdr-app\\mods\\anime-side\\sync-space-icons.py";
const IGNORED = new Set();
// Set to true only if you want every folder in your repos root auto-opened as a live Space.
const AUTO_CREATE_SPACES = false;
const COOLDOWN_MS = 15000;

function norm(p) {
  return String(p ?? "")
    .replace(/\\/g, "/")
    .replace(/\/+$/, "")
    .toLowerCase();
}

function isDirectChildOfGithub(folder) {
  const n = norm(folder);
  if (!n.startsWith(`${GITHUB_NORM}/`)) return false;
  const rel = n.slice(GITHUB_NORM.length + 1);
  return Boolean(rel) && !rel.includes("/");
}

export class GithubSpaceSync {
  constructor(cx) {
    this.busy = false;
    this.iconSyncing = false;
    this.cooldown = new Map();
    this.repos = [];
    this.reposKey = "";

    if (checking()) return;
    cx.timer.after(400, (cx) => cx.spawn(() => this.tick(cx)));
    cx.timer.every(5000, (cx) => cx.spawn(() => this.tick(cx)));
  }

  inCooldown(key, now) {
    const until = this.cooldown.get(key) ?? 0;
    return now < until;
  }

  markCooldown(key, now) {
    this.cooldown.set(key, now + COOLDOWN_MS);
  }

  async tick(cx) {
    if (this.busy || checking() || !window()?.visible) return;
    this.busy = true;
    try {
      const now = Date.now();
      const entries = await readdir(GITHUB_ROOT, { withFileTypes: true });
      const diskDirs = new Map();
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const name = entry.name;
        const low = name.toLowerCase();
        if (name.startsWith(".") || IGNORED.has(low)) continue;
        diskDirs.set(low, { name, path: `${GITHUB_ROOT}\\${name}` });
      }

      const nextRepos = [...diskDirs.values()]
        .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
        .map((d) => ({ name: d.name, path: d.path, norm: norm(d.path) }));
      const nextKey = nextRepos.map((r) => r.norm).join("|");
      let reposChanged = false;
      if (nextKey !== this.reposKey) {
        this.repos = nextRepos;
        this.reposKey = nextKey;
        reposChanged = true;
      }

      const localSpaces = spaces().filter((s) => !s.machine);
      const spaceByNormFolder = new Set();
      const spaceByName = new Set();
      for (const s of localSpaces) {
        if (s.folder) spaceByNormFolder.add(norm(s.folder));
        if (s.name) spaceByName.add(s.name.trim().toLowerCase());
      }

      let changed = false;

      // Auto-add new GitHub folders without stealing focus (disabled by default to avoid idle shells)
      if (AUTO_CREATE_SPACES) {
        for (const [low, dir] of diskDirs) {
          const folderNorm = norm(dir.path);
          if (spaceByNormFolder.has(folderNorm) || spaceByName.has(low)) continue;
          const key = `add:${folderNorm}`;
          if (this.inCooldown(key, now)) continue;
          this.markCooldown(key, now);
          run("space.new", { name: dir.name, folder: dir.path, focus: false });
          changed = true;
        }
      }

      // Auto-close Herdr Spaces only when their direct GitHub folder was deleted from disk
      for (const s of localSpaces) {
        if (!s.folder || !isDirectChildOfGithub(s.folder)) continue;
        const folderNorm = norm(s.folder);
        const key = `del:${s.id}`;
        if (this.inCooldown(key, now)) continue;
        if (await exists(s.folder)) continue;
        this.markCooldown(key, now);
        run("space.close", { id: s.id, confirmed: true });
        changed = true;
      }

      if (changed && !this.iconSyncing) {
        this.iconSyncing = true;
        exec("python", [ICON_SYNC_SCRIPT])
          .catch(() => {})
          .finally(() => {
            this.iconSyncing = false;
            try {
              cx.notify();
            } catch {}
          });
      } else if (reposChanged) {
        try {
          cx.notify();
        } catch {}
      }
    } catch {
      // Ignore transient filesystem read errors
    } finally {
      this.busy = false;
    }
  }
}
