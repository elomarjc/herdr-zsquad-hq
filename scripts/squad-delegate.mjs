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
    else if (a === "--model" && i + 1 < argv.length) out.model = argv[++i];
    else if (a === "--agent" && i + 1 < argv.length) out.agent = argv[++i].toLowerCase();
    else if (a === "--step-up") out.stepUp = true;
    else if (a === "--focus") out.focus = true;
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function buildAgentArgv(agent, model, briefedTask) {
  switch (agent) {
    case "claude":
      return ["claude", briefedTask];
    case "codex":
      return ["codex", "--no-daemon", briefedTask];
    case "opencode":
      return ["opencode", "--prompt", briefedTask];
    case "gemini":
      return ["gemini", "-i", briefedTask];
    case "agy":
    default:
      return ["agy", "--dangerously-skip-permissions", "--model", model, "-i", briefedTask];
  }
}

function usage(exitCode = 1) {
  console.error(
    "Usage: squad-delegate --role <goku|gohan|vegeta|sheikh|piccolo|itachi|lelouch|madara> --task \"<prompt>\" [--space <repo-name>] [--agent <agy|claude|codex|opencode|gemini>] [--model <id>] [--step-up] [--focus] [--dry-run]",
  );
  process.exit(exitCode);
}

const args = parseArgs(process.argv.slice(2));
if (args.help) usage(0);
const spec = ROLES[args.role];
if (!spec || !args.task) usage(1);

const lsOut = execFileSync(HERDR, ["ls"], { encoding: "utf8" });
const lsData = JSON.parse(lsOut);
const spaces = lsData.spaces ?? [];

const agent = args.agent || "agy";
const model = args.model || (args.stepUp ? STEP_UP_MODEL : DEFAULT_MODEL);
const tabName = `${spec.name} · ${spec.shortRole}`;
const briefedTask = `${spec.lens}\n\nTask from Commander {{COMMANDER_NAME}}:\n${args.task}`;
const argvJson = JSON.stringify(buildAgentArgv(agent, model, briefedTask));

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
  const res = execFileSync(HERDR, cmdArgs, { encoding: "utf8" });
  console.log(res.trim());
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
  const res = execFileSync(HERDR, cmdArgs, { encoding: "utf8" });
  console.log(res.trim());
  process.exit(0);
}

console.error("No active Herdr Space found and --space not provided.");
process.exit(1);
