# Run in its own PowerShell process from the checkout root. The compiled
# identity guard and the controller both require the separate debug profile.
# Debug-only desktop check with bundled local assets, never a live dev URL.
$ErrorActionPreference='Stop'
$root = (Resolve-Path '.').Path
if (!(Test-Path 'src-tauri/tauri.conf.json')) { throw 'Run from the Olympus checkout.' }
$target=Join-Path $root 'output/native-brief-smoke'
New-Item -ItemType Directory -Path "$target/site","$target/fixture/vault","$target/fixture/projects" -Force | Out-Null
Set-Content -LiteralPath "$target/site/index.html" -Value '<!doctype html><meta charset="utf-8"><title>Offline Olympus check</title><script type="module" src="./fixture.js"></script>' -Encoding UTF8
& ".\node_modules\.bin\esbuild.cmd" scripts/acceptance-brief-entry.mjs --bundle --format=esm --outfile="$target/site/fixture.js"
if($LASTEXITCODE -ne 0){throw 'Could not bundle the test entry.'}
$env:TAURI_CONFIG='{"identifier":"com.projectolympus.acceptance","productName":"Olympus Acceptance","build":{"devUrl":null,"frontendDist":"../output/native-brief-smoke/site"},"app":{"windows":[{"label":"main","visible":false,"title":"Olympus Offline Check","additionalBrowserArgs":"--mute-audio --autoplay-policy=no-user-gesture-required"}]}}'
$env:CARGO_TARGET_DIR="$target/cargo"
cargo build --manifest-path src-tauri/Cargo.toml --offline --features tauri/custom-protocol --quiet
if($LASTEXITCODE -ne 0){throw 'Native fixture build failed.'}
$app=Join-Path $target 'cargo/debug/project-olympus.exe'
$env:OLYMPUS_ACCEPTANCE_DIR=(Resolve-Path "$target/fixture").Path
$env:OLYMPUS_ACCEPTANCE_CLAUDE=$null
$env:OLYMPUS_VOICE_PYTHON="$env:APPDATA/com.projectolympus.commandstation/local-voice/runtime/Scripts/python.exe"
$env:OLYMPUS_VOICE_MODELS="$env:APPDATA/com.projectolympus.commandstation/local-voice/models"

python -X utf8 scripts/acceptance/brief-fixture.py prepare
if ($LASTEXITCODE -ne 0) {throw 'The dedicated synthetic profile is unavailable.'}
$worker=Start-Process -FilePath $app -WorkingDirectory $target -WindowStyle Hidden -PassThru -RedirectStandardError "$target/debug.log" -RedirectStandardOutput "$target/console.log"
try {
 python -X utf8 scripts/acceptance/brief-fixture.py observe
 $code=$LASTEXITCODE
} finally {
 if(!$worker.HasExited){
   if(!$worker.CloseMainWindow() -or !$worker.WaitForExit(3000)){Stop-Process -InputObject $worker}
 }
}
exit $code
