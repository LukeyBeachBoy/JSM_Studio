$ErrorActionPreference = 'Stop'
$folder = 'C:\Users\luker\code\JSM_Studio\tools\overlay-hdmi-fix'
$key = 'HKLM\SYSTEM\CurrentControlSet\Enum\DISPLAY\HEC85ED\5&946a438&2&UID4352\Device Parameters\EDID_OVERRIDE'
$pskey = 'Registry::HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Enum\DISPLAY\HEC85ED\5&946a438&2&UID4352\Device Parameters\EDID_OVERRIDE'
$report = Join-Path $folder 'tv-override-removal.json'
try {
    if (-not (Test-Path -LiteralPath $pskey)) { throw 'The specified TV override is absent; no registry changes made.' }
    $backup = Join-Path $folder ('hisense-144hz-override-before-removal-' + (Get-Date -Format yyyyMMdd-HHmmss) + '.reg')
    & reg.exe export $key $backup /y | Out-Null
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $backup)) { throw 'Registry export failed; no changes made.' }
    $export = Get-Content -LiteralPath $backup -Raw
    if ($export -notmatch 'HEC85ED' -or $export -notmatch 'EDID_OVERRIDE' -or $export -notmatch 'hex:') { throw 'Backup verification failed; no changes made.' }
    Remove-Item -LiteralPath $pskey -Recurse -Force
    if (Test-Path -LiteralPath $pskey) { throw 'TV override still exists after removal.' }
    @{ success=$true; removedKey=$key; backup=$backup; restoreCommand=('reg.exe import "' + $backup + '"'); driverRestarted=$false } | ConvertTo-Json | Set-Content -LiteralPath $report
} catch {
    @{ success=$false; error=$_.Exception.Message } | ConvertTo-Json | Set-Content -LiteralPath $report
    exit 1
}
