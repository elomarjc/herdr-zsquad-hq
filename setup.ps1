#Requires -Version 5.1
<#
.SYNOPSIS
  Interactive first-run setup wizard for Herdr + Z-Squad HQ + Command Center + agy-pool.
  Installs custom UI mods, generated sprites, layout, delegation scripts, and guides
  optional multi-account Antigravity logins + downloadable voice/model dependencies.
#>
param(
  [switch]$NonInteractive,
  [switch]$SkipVoices
)

$ErrorActionPreference = "Stop"
$KitRoot = $PSScriptRoot
$UserHome = $env:USERPROFILE
$UserHomeEsc = $UserHome.Replace('\', '\\')
$HerdrDir = Join-Path $UserHome ".config\herdr-app"
$AgyBin = Join-Path $env:LOCALAPPDATA "agy\bin"
$GeminiCfg = Join-Path $UserHome ".gemini\config"
$StateDir = Join-Path $UserHome ".zsquad-state"

Write-Host "`n====================================================" -ForegroundColor Cyan
Write-Host "  Herdr Z-Squad HQ & Command Center — Setup Wizard  " -ForegroundColor Cyan
Write-Host "====================================================`n" -ForegroundColor Cyan

# 1. Prerequisite checks
function Check-Tool($name, $hint) {
  $found = Get-Command $name -ErrorAction SilentlyContinue
  if ($found) {
    Write-Host "  [OK] $name ($($found.Source))" -ForegroundColor Green
    return $true
  }
  Write-Host "  [MISSING] $name — $hint" -ForegroundColor Yellow
  return $false
}

$herdrExe = Join-Path $env:LOCALAPPDATA "Programs\herdr-app\herdr-app.exe"
$hcExe = Join-Path $env:LOCALAPPDATA "Programs\herdr-core\herdr-core.exe"
$hasNode = Check-Tool "node" "Install Node.js 20+: https://nodejs.org"
$hasPy = Check-Tool "python" "Install Python 3.10+: https://python.org"
$hasAgy = Check-Tool "agy" "Install Antigravity CLI"
$hasFfmpeg = Check-Tool "ffmpeg" "Optional (for HQ voice playback): winget install Gyan.FFmpeg"
Write-Host ("  [{0}] herdr-app ($herdrExe)" -f $(if (Test-Path $herdrExe) {"OK"} else {"MISSING"})) -ForegroundColor $(if (Test-Path $herdrExe) {"Green"} else {"Yellow"})
Write-Host ("  [{0}] herdr-core ($hcExe)" -f $(if (Test-Path $hcExe) {"OK"} else {"MISSING"})) -ForegroundColor $(if (Test-Path $hcExe) {"Green"} else {"Yellow"})

if (-not $hasNode) {
  Write-Error "Node.js is required to run agy-pool, squad-delegate, and switch-agy."
}

# 2. Gather personalized configuration
if ($NonInteractive) {
  $commanderName = "Commander"
  $reposRoot = Join-Path $UserHome "Desktop\Github"
  $commandCenterName = "Command Center"
  $accounts = @()
  $installVoices = $false
  $commanderVoiceMode = "clone"
} else {
  Write-Host ""
  $commanderName = Read-Host "Your Commander name (shown in HQ & briefings) [Commander]"
  if ([string]::IsNullOrWhiteSpace($commanderName)) { $commanderName = "Commander" }

  $defaultRepos = Join-Path $UserHome "Desktop\Github"
  $reposRoot = Read-Host "Your repos root folder [$defaultRepos]"
  if ([string]::IsNullOrWhiteSpace($reposRoot)) { $reposRoot = $defaultRepos }

  $commandCenterName = Read-Host "Main hub space name [Command Center]"
  if ([string]::IsNullOrWhiteSpace($commandCenterName)) { $commandCenterName = "Command Center" }

  Write-Host "`nEnter up to 3 Google accounts for agy-pool & the HQ tabletop tanks (leave blank to skip):" -ForegroundColor Cyan
  $accounts = @()
  for ($i = 1; $i -le 3; $i++) {
    $email = Read-Host "  Account #$i email (e.g. you@gmail.com)"
    if ([string]::IsNullOrWhiteSpace($email)) { break }
    $defaultLbl = $email.Split("@")[0]
    $lbl = Read-Host "    Short label shown under tank [$defaultLbl]"
    if ([string]::IsNullOrWhiteSpace($lbl)) { $lbl = $defaultLbl }
    $accounts += @{ email = $email.Trim().ToLower(); label = $lbl.Trim() }
  }

  $installVoices = $false
  if (-not $SkipVoices -and $hasPy) {
    $vAns = Read-Host "`nDownload exact studio voice stack (Kokoro v1.0 ONNX + .zsquad-rvc-venv with infer-rvc-python/CUDA)? [y/N]"
    $installVoices = ($vAns -match "^y(es)?$")
  }

  Write-Host "`nCommander seat voice setup:" -ForegroundColor Cyan
  Write-Host "  [1] Clone your own voice (Chatterbox zero-shot clip or Applio RVC v2)"
  Write-Host "  [2] Use a ready-made installable Kokoro v1.0 ONNX voice & swap character later"
  $cmdVoiceChoice = Read-Host "Choose [1/2] (default: 1)"
  if ($cmdVoiceChoice -eq "2") {
    $cmdKokoroVoice = Read-Host "Pick Commander base voice (am_michael | bm_daniel | am_onyx | bm_george) [am_michael]"
    if ([string]::IsNullOrWhiteSpace($cmdKokoroVoice)) { $cmdKokoroVoice = "am_michael" }
    $commanderVoiceMode = "preset:$cmdKokoroVoice"
  } else {
    $commanderVoiceMode = "clone"
    Write-Host "  -> Record a clean 15-60s dry WAV to clone_refs\commander.wav (or train RVC v2 via Applio -> rvc_models\jacob\)." -ForegroundColor Yellow
  }
}

$reposRootEsc = $reposRoot.Replace('\', '\\')

# 3. Ensure target directories exist
New-Item -ItemType Directory -Force -Path `
  (Join-Path $HerdrDir "mods"), `
  (Join-Path $HerdrDir "layouts"), `
  $AgyBin, `
  $GeminiCfg, `
  $StateDir | Out-Null

# 4. Copy mods & layout
Write-Host "`nInstalling Herdr mods & layout..." -ForegroundColor Cyan
Copy-Item (Join-Path $KitRoot "mods\anime-hq") -Destination (Join-Path $HerdrDir "mods\") -Recurse -Force
Copy-Item (Join-Path $KitRoot "mods\anime-side") -Destination (Join-Path $HerdrDir "mods\") -Recurse -Force
Copy-Item (Join-Path $KitRoot "mods\account-switch") -Destination (Join-Path $HerdrDir "mods\") -Recurse -Force
Copy-Item (Join-Path $KitRoot "mods\workers-dock") -Destination (Join-Path $HerdrDir "mods\") -Recurse -Force
Copy-Item (Join-Path $KitRoot "mods\anime-topbar") -Destination (Join-Path $HerdrDir "mods\") -Recurse -Force
Copy-Item (Join-Path $KitRoot "mods\switch-toast") -Destination (Join-Path $HerdrDir "mods\") -Recurse -Force
Copy-Item (Join-Path $KitRoot "layouts\anime-hq.json") -Destination (Join-Path $HerdrDir "layouts\anime-hq.json") -Force

# Copy & personalize scripts
foreach ($name in @("agy-pool.mjs", "squad-delegate.mjs", "switch-agy.mjs")) {
  $src = Join-Path $KitRoot "scripts\$name"
  $dst = Join-Path $HerdrDir $name
  $content = Get-Content $src -Raw -Encoding UTF8
  $content = $content.Replace("{{USER_HOME_ESC}}", $UserHomeEsc).Replace("{{USER_HOME}}", $UserHome)
  $content = $content.Replace("{{REPOS_ROOT_ESC}}", $reposRootEsc).Replace("{{REPOS_ROOT}}", $reposRoot)
  $content = $content.Replace("{{COMMANDER_NAME}}", $commanderName)
  $content = $content.Replace("{{COMMAND_CENTER_NAME}}", $commandCenterName)
  if ($accounts.Count -gt 0 -and $name -eq "agy-pool.mjs") {
    $emailList = ($accounts | ForEach-Object { "  `"$($_.email)`"" }) -join ",`n"
    $content = $content -replace '(?s)const ACCOUNT_ORDER = \[.*?\];', "const ACCOUNT_ORDER = [`n$emailList,`n];"
  }
  Set-Content -Path $dst -Value $content -Encoding UTF8
}

# Personalize installed anime-hq & anime-side references
foreach ($rel in @("mods\anime-hq\main.js", "mods\anime-hq\voice_engine.py", "mods\anime-hq\rvc_server.py", "mods\anime-side\github-sync.js", "mods\anime-side\sync-space-icons.py", "mods\account-switch\main.js", "mods\workers-dock\main.js")) {
  $p = Join-Path $HerdrDir $rel
  if (-not (Test-Path $p)) { continue }
  $c = Get-Content $p -Raw -Encoding UTF8
  $c = $c.Replace("{{USER_HOME_ESC}}", $UserHomeEsc).Replace("{{USER_HOME}}", $UserHome)
  $c = $c.Replace("{{REPOS_ROOT_ESC}}", $reposRootEsc).Replace("{{REPOS_ROOT}}", $reposRoot)
  $c = $c.Replace("{{COMMANDER_NAME}}", $commanderName)
  if ($accounts.Count -gt 0 -and $rel -eq "mods\anime-hq\main.js") {
    $arrItems = ($accounts | ForEach-Object { "      { id: `"$($_.email)`", short: `"$($_.label)`" }" }) -join ",`n"
    $c = $c -replace '(?s)const order = \[\s*\{ id: "account1@example\.com".*?\];', "const order = [`n$arrItems,`n    ];"
  }
  Set-Content -Path $p -Value $c -Encoding UTF8
}

# 5. Write .cmd shims into %LOCALAPPDATA%\agy\bin\
foreach ($cmdName in @("agy-pool", "squad-delegate", "switch-agy")) {
  $shim = Join-Path $AgyBin "$cmdName.cmd"
  Set-Content -Path $shim -Value "@echo off`nnode `"$HerdrDir\$cmdName.mjs`" %*`n" -Encoding ASCII
}

# 6. Install programs.json (backup existing)
$progDst = Join-Path $HerdrDir "programs.json"
if ((Test-Path $progDst) -and -not (Test-Path "$progDst.bak")) {
  Copy-Item $progDst "$progDst.bak" -Force
}
Copy-Item (Join-Path $KitRoot "templates\programs.json.template") -Destination $progDst -Force

# 7. Write global GEMINI.md rule (only if missing or user approves)
$geminiDst = Join-Path $GeminiCfg "GEMINI.md"
$writeGemini = -not (Test-Path $geminiDst)
if (-not $writeGemini -and -not $NonInteractive) {
  $gAns = Read-Host "`nOverwrite existing global $geminiDst? (backup saved) [y/N]"
  $writeGemini = ($gAns -match "^y(es)?$")
}
if ($writeGemini) {
  if (Test-Path $geminiDst) { Copy-Item $geminiDst "$geminiDst.bak" -Force }
  $gt = Get-Content (Join-Path $KitRoot "templates\GEMINI.md.template") -Raw -Encoding UTF8
  $gt = $gt.Replace("{{COMMANDER_NAME}}", $commanderName).Replace("{{COMMAND_CENTER_NAME}}", $commandCenterName).Replace("{{REPOS_ROOT}}", $reposRoot)
  Set-Content -Path $geminiDst -Value $gt -Encoding UTF8
}

# 8. Save user zsquad-config.json
$cfgObj = @{
  commanderName = $commanderName
  reposRoot = $reposRoot
  commandCenterName = $commandCenterName
  accounts = $accounts
  models = @{
    default = "gemini-helium-high"
    stepUp = "gemini-4-neon-medium"
    claudeFallback = "claude-sonnet-5-5-medium"
  }
  prioritizeSoonestReset = $true
  commanderVoiceMode = $commanderVoiceMode
}
$cfgObj | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $HerdrDir "zsquad-config.json") -Encoding UTF8

# 9. Optional exact live voice pipeline (Kokoro v1.0 ONNX -> RVC v2 CUDA, fetched — NOT bundled!)
if ($installVoices) {
  $kokoroDir = Join-Path $UserHome ".zsquad-kokoro"
  New-Item -ItemType Directory -Force -Path $kokoroDir | Out-Null
  Write-Host "`nDownloading Kokoro v1.0 ONNX + voices-v1.0.bin (~337 MB)..." -ForegroundColor Cyan
  curl.exe -L -o (Join-Path $kokoroDir "kokoro-v1.0.onnx") "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx"
  curl.exe -L -o (Join-Path $kokoroDir "voices-v1.0.bin") "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin"

  $rvcVenv = Join-Path $UserHome ".zsquad-rvc-venv"
  if (-not (Test-Path $rvcVenv)) {
    Write-Host "Creating isolated RVC venv at $rvcVenv..." -ForegroundColor Cyan
    & python -m venv $rvcVenv
  }
  $rvcPy = Join-Path $rvcVenv "Scripts\python.exe"
  & $rvcPy -m pip install --upgrade pip
  & $rvcPy -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128
  & $rvcPy -m pip install infer-rvc-python kokoro-onnx faiss-cpu soundfile numpy scipy faster-whisper edge-tts
  Write-Host "Drop rmvpe.pt and character <id>.pth + <id>.index files into $HerdrDir\mods\anime-hq\rvc_models\ (see docs\VOICE_CLONING.md)." -ForegroundColor Yellow
}

# 10. Validate mods with herdr-app check
if (Test-Path $herdrExe) {
  Write-Host "`nValidating installed Herdr mods..." -ForegroundColor Cyan
  & $herdrExe check (Join-Path $HerdrDir "mods\anime-hq")
  & $herdrExe check (Join-Path $HerdrDir "mods\anime-side")
  & $herdrExe check (Join-Path $HerdrDir "mods\account-switch")
  & $herdrExe check (Join-Path $HerdrDir "mods\workers-dock")
  & $herdrExe check (Join-Path $HerdrDir "mods\anime-topbar")
  & $herdrExe check (Join-Path $HerdrDir "mods\switch-toast")
}

# 11. Next steps & multi-account warm-tab guide
Write-Host "`nSetup complete!" -ForegroundColor Green
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "  1. Open Herdr and switch layout to 'anime-hq' (Ctrl+Shift+L or palette -> layout.switch)."
Write-Host "  2. In your '$commandCenterName' space, open 1 tab per Google account:"
if ($accounts.Count -gt 0) {
  foreach ($a in $accounts) {
    Write-Host "       - Tab '$($a.label)': run agy logout; agy login ($($a.email)), then agy --dangerously-skip-permissions --model gemini-helium-high"
  }
} else {
  Write-Host "       - Run agy login and agy --dangerously-skip-permissions --model gemini-helium-high"
}
Write-Host "  3. Check live quotas & soonest-reset priority anytime:"
Write-Host "       agy-pool status --refresh"
Write-Host "       agy-pool best"
Write-Host "  4. Optional models (not bundled — see manifest.json):"
Write-Host "       - Ollama local LLM for voice summaries: https://ollama.com/download"
Write-Host "       - RVC custom voice models (.pth/.index) -> $HerdrDir\mods\anime-hq\rvc_models\"
Write-Host "       - ComfyUI Ideogram 4.6 for image edits -> see manifest.json"
Write-Host ""
