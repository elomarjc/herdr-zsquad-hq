import fs from 'node:fs';
import readline from 'node:readline';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const HERDR_CORE = '{{USER_HOME_ESC}}\\AppData\\Local\\Programs\\herdr-core\\herdr-core.exe';
const AGY = '{{USER_HOME_ESC}}\\AppData\\Local\\agy\\bin\\agy.EXE';
const TERMINALS_JSON = '{{USER_HOME_ESC}}\\AppData\\Local\\herdr-core\\default\\terminals.json';
const DRY_RUN = process.argv.includes('--dry-run');

function hcSync(args) {
  return execFileSync(HERDR_CORE, args, { encoding: 'utf8' });
}

async function hcAsync(args) {
  const { stdout } = await execFileAsync(HERDR_CORE, args, { encoding: 'utf8' });
  return stdout;
}

function stripAnsi(str = '') {
  return String(str).replace(/\x1b\[[0-9;]*m/g, '');
}

function extractResumeArgFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  const joined = argv.join(' ');
  const m = joined.match(/(?:--resume|--conversation|-r)['"]?[\s=]+['"]?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})['"]?/i);
  if (m) return m[1];
  for (let i = 0; i < argv.length - 1; i++) {
    const token = String(argv[i] || '').replace(/^['"]|['"]$/g, '');
    if (['--resume', '--conversation', '-r'].includes(token)) {
      const uuid = String(argv[i + 1] || '').match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
      if (uuid) return uuid[0];
    }
  }
  return null;
}

function readTerminalsStore() {
  try {
    return JSON.parse(fs.readFileSync(TERMINALS_JSON, 'utf8'));
  } catch {
    return { terminals: {} };
  }
}

function isAtShellPromptFast(addr) {
  const store = readTerminalsStore();
  for (const rec of Object.values(store.terminals || {})) {
    if (rec && rec.address === addr) {
      const fg = String(rec.foreground?.name || '');
      if (fg) return !/agy/i.test(fg) && /powershell|pwsh|cmd/i.test(fg);
    }
  }
  return false;
}

function listLiveAgyTerminals() {
  const lsData = JSON.parse(hcSync(['ls', '--json']));
  const store = readTerminalsStore();
  const byAddr = new Map();
  for (const t of Object.values(store.terminals || {})) {
    if (t && t.address) byAddr.set(t.address, t);
  }
  const selfAddr = process.env.HC_TERMINAL_ID || '';
  return (lsData.terminals || [])
    .filter((t) => {
      if (t.state !== 'live' || t.address === selfAddr) return false;
      const meta = byAddr.get(t.address) || {};
      const fg = String(meta.foreground?.name || '');
      const joinedArgv = Array.isArray(meta.argv) ? meta.argv.join(' ') : '';
      if (/switch-agy/i.test(joinedArgv)) return false;
      const hasAgyArgv = /(?:^|[\s"'\\/])agy(?:\.exe)?(?:$|[\s"'\\])/i.test(joinedArgv);
      return t.agent === 'antigravity' || /agy/i.test(fg) || hasAgyArgv;
    })
    .map((t) => {
      const meta = byAddr.get(t.address) || {};
      return {
        address: t.address,
        where: t.where || t.address,
        cwd: t.cwd || meta.cwd || process.cwd(),
        status: t.status || 'unknown',
        foreground: meta.foreground?.name || 'unknown',
        argvConvId: extractResumeArgFromArgv(meta.argv || []),
      };
    });
}

async function extractUuidFromScreen(addr) {
  try {
    const out = stripAnsi(await hcAsync(['read', addr]));
    const tail = out.split(/\r?\n/).slice(-30).join('\n');
    const matches = [...tail.matchAll(/(?:--resume|\/resume|--conversation|-r)[\s=]+['"]?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})['"]?/gi)];
    if (matches.length > 0) return matches[matches.length - 1][1];
  } catch {}
  return null;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForAllShellPrompts(addrs, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  const done = new Set();
  while (Date.now() < deadline) {
    for (const addr of addrs) {
      if (!done.has(addr) && isAtShellPromptFast(addr)) done.add(addr);
    }
    if (done.size === addrs.length) return done;
    await sleep(100);
  }
  return done;
}

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

async function main() {
  const t0 = Date.now();
  console.log('\n🔄 Antigravity Account Switcher (Fast Parallel Mode)');
  console.log('====================================================');

  const targets = listLiveAgyTerminals();
  if (targets.length === 0) {
    console.log('ℹ️  No live Antigravity terminals found in Herdr.');
    return;
  }

  for (const t of targets) {
    console.log(`  • ${t.address.padEnd(4)} [${t.status} | ${t.foreground}] ${t.where}${t.argvConvId ? ` -> ${t.argvConvId}` : ''}`);
  }

  if (DRY_RUN) {
    console.log(`\n✅ Dry-run complete in ${Date.now() - t0}ms.`);
    return;
  }

  let activeTargets = targets;
  const working = targets.filter((t) => t.status === 'working' && !isAtShellPromptFast(t.address));
  if (working.length > 0) {
    const ans = await ask(`\n⚠️  ${working.length} tab(s) currently working (${working.map((w) => w.address).join(', ')}). Exit working tabs too? [y/N] `);
    if (!/^y(es)?$/i.test(ans)) {
      activeTargets = targets.filter((t) => !(t.status === 'working' && !isAtShellPromptFast(t.address)));
    }
  }

  if (activeTargets.length === 0) {
    console.log('No tabs selected to switch.');
    return;
  }

  // 1. Send /exit to all non-shell tabs IN PARALLEL and poll terminals.json every 100ms
  const needExit = activeTargets.filter((t) => !isAtShellPromptFast(t.address));
  if (needExit.length > 0) {
    process.stdout.write(`\nSuspending ${needExit.length} tab(s) in parallel... `);
    await Promise.all(needExit.map((t) => hcAsync(['send', t.address, '/exit']).catch(() => {})));
    const done = await waitForAllShellPrompts(needExit.map((t) => t.address), 4000);
    const stragglers = needExit.filter((t) => !done.has(t.address));
    if (stragglers.length > 0) {
      await Promise.all(stragglers.map(async (t) => {
        try {
          await hcAsync(['keys', t.address, 'ctrl+d']);
          await sleep(200);
          await hcAsync(['keys', t.address, 'ctrl+d']);
        } catch {}
      }));
      await waitForAllShellPrompts(stragglers.map((t) => t.address), 2000);
    }
    console.log(`done (${Date.now() - t0}ms).`);
  }

  // 2. Capture exact conversation IDs from each tab's exit screen in parallel (fallback to argvConvId)
  const saved = await Promise.all(activeTargets.map(async (t) => {
    const screenUuid = await extractUuidFromScreen(t.address);
    const convId = screenUuid || t.argvConvId || null;
    console.log(`  📌 ${t.address} (${t.where}) -> ${convId || 'continue-latest'}`);
    return { ...t, convId };
  }));

  // 3. Switch Google account once (official agy logout + login)
  console.log('\nLogging out and opening browser to sign into next Google account...');
  spawnSync(AGY, ['logout'], { stdio: 'inherit' });
  const loginRes = spawnSync(AGY, ['login'], { stdio: 'inherit' });
  if (loginRes.status !== 0) {
    const check = spawnSync(AGY, ['login', '--status'], { stdio: 'inherit' });
    if (check.status !== 0) {
      const cont = await ask('\n⚠️  Sign-in not confirmed. Still relaunch saved tabs? [y/N] ');
      if (!/^y(es)?$/i.test(cont)) process.exit(1);
    }
  }

  // 4. Relaunch all tabs IN PARALLEL
  const r0 = Date.now();
  await Promise.all(saved.map((s) => hcAsync(['keys', s.address, 'ctrl+c']).catch(() => {})));
  await sleep(120);
  await Promise.all(saved.map(async (s) => {
    const cmd = s.convId
      ? `agy --dangerously-skip-permissions --resume ${s.convId}`
      : `agy --dangerously-skip-permissions --continue`;
    try {
      await hcAsync(['send', s.address, cmd]);
      console.log(`  ✅ ${s.address} (${s.where}) -> ${cmd}`);
    } catch (e) {
      console.log(`  ❌ ${s.address}: ${e.message}`);
    }
  }));

  console.log(`\n⚡ All ${saved.length} tab(s) relaunched in ${Date.now() - r0}ms! You can close this tab.`);
}

main().catch((err) => {
  console.error('❌ switch-agy error:', err);
  process.exit(1);
});
