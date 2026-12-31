#!/usr/bin/env node
/**
 * squad-delegate: Route tasks to the right Z-Squad specialist & Herdr Space/Tab.
 * Usage:
 *   squad-delegate --role <goku|gohan|vegeta|sheikh|piccolo|itachi|lelouch|madara> --space <name> --task "<prompt>" [--focus] [--dry-run]
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const HERDR = String.raw`{{USER_HOME}}\AppData\Local\Programs\herdr-app\herdr-app.exe`;
const HC = String.raw`{{USER_HOME}}\AppData\Local\Programs\herdr-core\herdr-core.exe`;
const AGY = String.raw`{{USER_HOME}}\AppData\Local\agy\bin\agy.EXE`;
const POOL_STATE_PATH = String.raw`{{USER_HOME}}\.config\herdr-app\agy-pool-state.json`;
const REPOS_ROOT = String.raw`{{REPOS_ROOT}}`;

const ROLES = {
  goku: {
    name: "Goku",
    shortRole: "All-Round Tester",
    lens: "[Delegated to Goku · All-Round Tester] Approach this from normal-user eyes — idiot-proof, end-to-end verified, simple, and rock solid.",
  },
  gohan: {
    name: "Gohan",
    shortRole: "Deep Research",
    lens: "[Delegated to Gohan · Deep Research] Perform thorough intellectual deep-dive research with well-structured analysis and clear citations.",
  },
  vegeta: {
    name: "Vegeta",
    shortRole: "Cold Hard Facts",
    lens: "[Delegated to Vegeta · Cold Hard Facts] Deliver zero-fluff, brutal truth checks, concrete metrics, and strict verification against real evidence.",
  },
  sheikh: {
    name: "Assim al-Hakeem",
    shortRole: "Islamic Scholar",
    lens: "[Delegated to Assim al-Hakeem · Islamic Scholar] Ensure strict adherence to Quran, authentic Sunnah, way of the Salaf, accurate Islamic terminology, and polished natural Danish.",
  },
  piccolo: {
    name: "Piccolo",
    shortRole: "Master Strategist",
    lens: "[Delegated to Piccolo · Master Strategist] Think steps ahead — design clean system architecture, evaluate trade-offs, and lay out an execution plan.",
  },
  itachi: {
    name: "Itachi",
    shortRole: "Precision Debugger",
    lens: "[Delegated to Itachi · Precision Debugger] Isolate the exact root cause surgically, trace every logic path, and check all edge cases.",
  },
  lelouch: {
    name: "Lelouch",
    shortRole: "UI/UX Director",
    specialty: "Visual craft, layout hierarchy, typography & polish",
    lens: "[Delegated to Lelouch · UI/UX Director] Elevate visual craft, layout hierarchy, typography, spacing, and polish with commanding aesthetic standards.",
  },
  madara: {
    name: "Madara",
    shortRole: "Career & Job Lead",
    lens: "[Delegated to Madara · Career & Job Lead] Execute with zero-fluff excellence on CVs, job applications, positioning, and interview strategy.",
  },
};

const DEFAULT_MODEL = "gemini-helium-high";
const STEP_UP_MODEL = "gemini-4-neon-medium";

function parseArgs(argv) {
  const out = { focus: false, dryRun: false, stepUp: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--role" && i + 1 < argv.length) out.role = argv[++i].toLowerCase();
    else if (a === "--space" && i + 1 < argv.length) out.space = argv[++i];
    else if (a === "--task" && i + 1 < argv.length) out.task = argv[++i];
    else if (a === "--task-file" && i + 1 < argv.length) out.taskFile = argv[++i];
    else if (a === "--model" && i + 1 < argv.length) out.model = argv[++i];
    else if (a === "--agent" && i + 1 < argv.length) out.agent = argv[++i].toLowerCase();
    else if (a === "--step-up") out.stepUp = true;
    else if (a === "--focus") out.focus = true;
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function buildAgentArgv(agent, model) {
  switch (agent) {
    case "claude":
      return ["claude"];
    case "codex":
      return ["codex", "--no-daemon"];
    case "opencode":
      return ["opencode"];
    case "gemini":
      return ["gemini"];
    case "agy":
    default:
      return ["agy", "--dangerously-skip-permissions", "--model", model];
  }
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function getPoolAccountWarning() {
  try {
    const state = JSON.parse(fs.readFileSync(POOL_STATE_PATH, "utf8"));
    const osOut = execFileSync(AGY, ["login", "--status"], { encoding: "utf8" });
    const osEmail = (osOut.match(/([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i) || [])[1]?.toLowerCase();
    if (!osEmail || !state.accounts) return null;

    const parseMin = (str) => {
      if (!str) return Infinity;
      const s = String(str).toLowerCase();
      if (s === "ok" || s === "full") return Infinity;
      if (s === "now") return 0;
      let m = 0;
      const d = s.match(/(\d+)\s*d/);
      const h = s.match(/(\d+)\s*h/);
      const mn = s.match(/(\d+)\s*m/);
      if (d) m += parseInt(d[1], 10) * 1440;
      if (h) m += parseInt(h[1], 10) * 60;
      if (mn) m += parseInt(mn[1], 10);
      return m > 0 ? m : Infinity;
    };

    const scored = Object.entries(state.accounts).map(([email, d]) => {
      const gOk = (d.geminiWeekly ?? 100) > 1 && (d.gemini5h ?? 100) > 1;
      const cOk = (d.claudeWeekly ?? 100) > 1 && (d.claude5h ?? 100) > 1;
      const score = Math.min(
        gOk ? Math.min(parseMin(d.gemini5hReset), parseMin(d.geminiWeeklyReset)) : Infinity,
        cOk ? Math.min(parseMin(d.claude5hReset), parseMin(d.claudeWeeklyReset)) : Infinity,
      );
      return { email: email.toLowerCase(), score };
    }).sort((a, b) => a.score - b.score);

    const best = scored[0];
    if (best && best.email !== osEmail && best.score < Infinity) {
      return `WARNING: new agy tabs inherit OS login (${osEmail}), NOT soonest-reset account (${best.email}). For account isolation, send via hc send to an existing warm tab signed into ${best.email} instead.`;
    }
    return null;
  } catch {
    return null;
  }
}

function sendBriefViaHc(terminal, text) {
  for (let i = 0; i < 40; i++) {
    try {
      const screen = execFileSync(HC, ["read", terminal], { encoding: "utf8" });
      if (/for shortcuts|Auto mode:|Gemini|Claude|>/i.test(screen)) {
        sleepSync(500);
        break;
      }
    } catch {
      // still starting
    }
    sleepSync(350);
  }
  execFileSync(HC, ["send", terminal, text], { encoding: "utf8" });
}

function usage(exitCode = 1) {
  console.error(
    "Usage: squad-delegate --role <goku|gohan|vegeta|sheikh|piccolo|itachi|lelouch|madara> (--task \"<prompt>\" | --task-file <path>) [--space <repo-name>] [--agent <agy|claude|codex|opencode|gemini>] [--model <id>] [--step-up] [--focus] [--dry-run]",
  );
  process.exit(exitCode);
}

const args = parseArgs(process.argv.slice(2));
if (args.help) usage(0);
if (args.taskFile) {
  args.task = fs.readFileSync(args.taskFile, "utf8").trim();
}
const spec = ROLES[args.role];
if (!spec || !args.task) usage(1);

const lsOut = execFileSync(HERDR, ["ls"], { encoding: "utf8" });
const lsData = JSON.parse(lsOut);
const spaces = lsData.spaces ?? [];

const agent = args.agent || "agy";
const model = args.model || (args.stepUp ? STEP_UP_MODEL : DEFAULT_MODEL);
const tabName = `${spec.name} · ${spec.shortRole}`;
const briefedTask = `${spec.lens}\n\nTask from Commander {{COMMANDER_NAME}}:\n${args.task}`;
// Always launch cleanly and deliver multi-line briefs via `hc send` so Windows cmd.exe never truncates newlines.
const argvJson = JSON.stringify(buildAgentArgv(agent, model));
if (agent === "agy") {
  const accountWarning = getPoolAccountWarning();
  if (accountWarning) console.error(accountWarning);
}

let targetSpace = null;
if (args.space) {
  const q = args.space.trim().toLowerCase();
  targetSpace = spaces.find((s) => s.name.toLowerCase() === q) ?? null;
} else {
  targetSpace = spaces.find((s) => s.active) ?? null;
}

if (targetSpace) {
  const cmdArgs = [
    "do",
    "tab.new",
    "--space",
    targetSpace.id,
    "--name",
    tabName,
    "--argv",
    argvJson,
    "--focus",
    String(args.focus),
  ];
  if (args.dryRun) {
    console.log(
      JSON.stringify(
        {
          action: "tab.new",
          spaceId: targetSpace.id,
          spaceName: targetSpace.name,
          tabName,
          role: args.role,
          focus: args.focus,
          command: [HERDR, ...cmdArgs],
        },
        null,
        2,
      ),
    );
    process.exit(0);
  }
  const res = execFileSync(HERDR, cmdArgs, { encoding: "utf8" }).trim();
  try {
    const parsed = JSON.parse(res);
    if (parsed.terminal) sendBriefViaHc(parsed.terminal, briefedTask);
  } catch {
    // non-json response
  }
  console.log(res);
  process.exit(0);
}

// Space does not exist yet — resolve folder under Repos root if given
if (args.space) {
  const candidate = path.join(REPOS_ROOT, args.space);
  const folder = fs.existsSync(candidate) ? candidate : args.space;
  const cmdArgs = [
    "do",
    "space.new",
    "--name",
    path.basename(folder),
    "--folder",
    folder,
    "--tab",
    tabName,
    "--argv",
    argvJson,
  ];
  if (args.dryRun) {
    console.log(
      JSON.stringify(
        {
          action: "space.new",
          spaceName: path.basename(folder),
          folder,
          tabName,
          role: args.role,
          command: [HERDR, ...cmdArgs],
        },
        null,
        2,
      ),
    );
    process.exit(0);
  }
  const res = execFileSync(HERDR, cmdArgs, { encoding: "utf8" }).trim();
  try {
    const parsed = JSON.parse(res);
    if (parsed.terminal) sendBriefViaHc(parsed.terminal, briefedTask);
  } catch {
    // non-json response
  }
  console.log(res);
  process.exit(0);
}

console.error("No active Herdr Space found and --space not provided.");
process.exit(1);
