# Starts the held-out test run, or resumes the unfinished one. A run is about 50-80 model requests. If the
# model's free daily quota runs out first, the pass stops by itself: run this again after midnight Pacific.
# A run is finished on the model it started with. After changing MODEL_ID, use -New.
#
#   ./scripts/eval.ps1          resume the unfinished test run, or start the first one
#   ./scripts/eval.ps1 -New     start a new test run, leaving the last one in its folder as it is
#
# A finished run writes public/results.json, which /accuracy renders. Commit it to publish it.
param([switch]$New)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Test-Finished([string]$folder) {
  $file = Join-Path $folder "results.json"
  if (-not (Test-Path $file)) { return $false }
  return [bool]((Get-Content $file -Raw -Encoding UTF8 | ConvertFrom-Json).complete)
}

$runs = @()
if (Test-Path "harness/runs") {
  $runs = @(Get-ChildItem "harness/runs" -Directory -Filter "test-*" | Sort-Object Name)
}
$latest = if ($runs.Count -gt 0) { $runs[-1] } else { $null }

if ($latest -and -not $New -and -not (Test-Finished $latest.FullName)) {
  Write-Output "Resuming $($latest.Name)."
  uv run --project harness python harness/run.py --resume "harness/runs/$($latest.Name)"
}
elseif ($latest -and -not $New) {
  Write-Output "$($latest.Name) is finished and public/results.json holds it. Use -New to start another run."
  exit 0
}
else {
  $dirty = git status --porcelain
  if ($dirty) {
    Write-Output "Commit first: the run records the commit it was asked from, and this checkout has changes."
    exit 1
  }
  Write-Output "Starting a new test run."
  uv run --project harness python harness/run.py --split test --out public/results.json
}

switch ($LASTEXITCODE) {
  0 { Write-Output "Finished. Review public/results.json, run npm run build and node scripts/share-picture.mjs so the shared picture shows the new score, then commit to publish the run." }
  2 { Write-Output "Stopped at the quota. Run this again after midnight Pacific time." }
  default { Write-Output "The run failed (exit $LASTEXITCODE). Its answers so far are kept; run this again to resume." }
}
