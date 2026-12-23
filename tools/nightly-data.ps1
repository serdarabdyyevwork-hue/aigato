# Nightly İBB data update. Runs on a computer in Türkiye: İBB Açık Veri does not answer connections from abroad,
# so GitHub Actions and Cloudflare cannot do it (tried 2026-12-11: timeouts). Windows Task Scheduler starts it (see README).
# Pulls, runs tools/auto-data.mjs (which keeps the old data when a check fails), pushes what passed,
# and opens one GitHub issue when something stopped.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Set-Location (Split-Path $PSScriptRoot)
$log = Join-Path $env:TEMP 'aigato-veri.log'

git pull --ff-only -q
if ($LASTEXITCODE) { throw 'git pull failed' }
node tools/auto-data.test.mjs tools/auto-data.mjs
if ($LASTEXITCODE) { throw 'gate self-check failed' }
node tools/auto-data.mjs | Out-File -Encoding utf8 $log
$failed = $LASTEXITCODE

# A data set that passed is published even when the other one stopped.
$files = 'data/transit.json', 'data/transit-geo.json', 'data/ferry.json', 'tools/data-state.json', 'sw.js'
git add -- $files
git diff --cached --quiet -- $files
if ($LASTEXITCODE) {
  git -c user.name=serdarabdyyevwork-hue -c user.email=358708710+serdarabdyyevwork-hue@users.noreply.github.com commit -q -m 'İBB verisi otomatik güncellendi' -- $files
  git push -q
  if ($LASTEXITCODE) { throw 'git push failed' }
}
if ($failed) {
  $t = 'Otomatik İBB veri güncellemesi durdu'
  if (-not (gh issue list --state open --author "@me" --search "$t in:title" --json number -q '.[0].number')) { gh issue create --title $t --body-file $log }
  exit 1
}
