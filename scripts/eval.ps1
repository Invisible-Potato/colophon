# Starts the held-out test run, or resumes the unfinished one. Run it once a day while the model is on its
# free tier: it allows 20 requests a day, so one run of about 50-80 requests takes three or four days.
# The quota resets at midnight Pacific time. Each day's pass stops by itself when the quota runs out.
#
#   ./scripts/eval.ps1          resume the unfinished test run, or start the first one
#   ./scripts/eval.ps1 -New     start a new test run after the last one finished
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

if ($latest -and -not (Test-Finished $latest.FullName)) {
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
  0 { Write-Output "Finished. Review public/results.json, then commit it to publish the run." }
  2 { Write-Output "Stopped at the quota. Run this again after midnight Pacific time." }
  default { Write-Output "The run failed (exit $LASTEXITCODE). Its answers so far are kept; run this again to resume." }
}
