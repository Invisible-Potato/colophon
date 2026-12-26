# Saves a new Upstash database address and token in .env.local, from the clipboard. Never prints a value.
# On the database page in Upstash: Connect, REST, copy the box with both UPSTASH_ lines. Then run this.
param(
  [string]$File = (Join-Path (Split-Path -Parent $PSScriptRoot) ".env.local"),
  [string]$Text,
  [int]$WaitSeconds = 180
)
$ErrorActionPreference = "Stop"
$fromClipboard = -not $PSBoundParameters.ContainsKey("Text")
if ($fromClipboard) {
  Write-Output "Waiting. Now press the copy button on the Upstash page."
  $until = (Get-Date).AddSeconds($WaitSeconds)
  do {
    try { $Text = Get-Clipboard -Raw } catch { $Text = "" }
    if ($Text -match "UPSTASH_REDIS_REST_URL=" -and $Text -match "UPSTASH_REDIS_REST_TOKEN=") { break }
    Start-Sleep -Milliseconds 400
  } while ((Get-Date) -lt $until)
}

$found = @{}
foreach ($name in "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN") {
  $m = [regex]::Match([string]$Text, "(?m)^\s*(?:export\s+)?$name\s*=\s*[""']?([^""'\s]+)")
  if ($m.Success) { $found[$name] = $m.Groups[1].Value }
}
if ($found.Count -ne 2) { Write-Output "Nothing saved: the clipboard does not hold both Upstash lines. Copy them again, then rerun this."; exit 1 }
if ($found["UPSTASH_REDIS_REST_URL"] -notmatch '^https://[a-z0-9-]+\.upstash\.io/?$') { Write-Output "Nothing saved: the copied address is not an https://...upstash.io address."; exit 1 }
if ($found["UPSTASH_REDIS_REST_TOKEN"] -match '^\*+$|\*{4,}') { Write-Output "Nothing saved: the copied token is hidden behind stars. Show it on the page, then copy again."; exit 1 }

$old = [IO.File]::ReadAllText($File)
$eol = if ($old.Contains("`r`n")) { "`r`n" } else { "`n" }
$seen = @{}
$lines = foreach ($line in ($old -split "`r?`n")) {
  $name = ($line -split "=", 2)[0].Trim()
  if ($found.ContainsKey($name)) { $seen[$name] = $true; "$name=$($found[$name])" } else { $line }
}
foreach ($name in $found.Keys) { if (-not $seen[$name]) { $lines += "$name=$($found[$name])" } }
[IO.File]::WriteAllText($File, ($lines -join $eol), (New-Object Text.UTF8Encoding $false))
if ($fromClipboard) { Set-Clipboard -Value " " }
Write-Output "Saved both Upstash values in .env.local, and cleared the clipboard."
