$ErrorActionPreference = 'Stop'
$source = 'C:\Users\luker\code\JSM_Studio\JSM_GUI\jsm_gui_tauri\src-tauri\target\release\jsm-gui-app-tauri.exe'
$target = 'C:\Users\luker\AppData\Local\JSM Evolved\JSM Evolved.exe'
$library = 'C:\Users\luker\AppData\Roaming\com.lukeybeachboy.jsmstudio\jsm-runtime\profiles-library'
if (-not (Test-Path -LiteralPath $source)) { throw 'Patched release executable is missing.' }
$sourceHash = (Get-FileHash -LiteralPath $source).Hash
$profileHashes = @{}
Get-ChildItem -LiteralPath $library -File -Recurse | ForEach-Object {
    $profileHashes[$_.FullName] = (Get-FileHash -LiteralPath $_.FullName).Hash
}
$backup = "$target.before-overlay-hdmi-$(Get-Date -Format yyyyMMdd-HHmmss).bak"
Copy-Item -LiteralPath $target -Destination $backup
$apps = @(Get-CimInstance Win32_Process -Filter "Name='JSM Evolved.exe'" | Where-Object ExecutablePath -eq $target)
$appIds = @($apps | ForEach-Object ProcessId)
$mappers = @(Get-CimInstance Win32_Process -Filter "Name='JoyShockMapper.exe'" | Where-Object { $_.ParentProcessId -in $appIds })
try {
    foreach ($app in $apps) { Stop-Process -Id $app.ProcessId -Force }
    foreach ($mapper in $mappers) { Stop-Process -Id $mapper.ProcessId -Force -ErrorAction SilentlyContinue }
    foreach ($processId in @($appIds) + @($mappers | ForEach-Object ProcessId)) {
        Wait-Process -Id $processId -Timeout 10 -ErrorAction SilentlyContinue
    }
    Copy-Item -LiteralPath $source -Destination $target -Force
    if ((Get-FileHash -LiteralPath $target).Hash -ne $sourceHash) { throw 'Installed app hash differs from the tested build.' }
    Start-Process -FilePath $target -WindowStyle Hidden
} catch {
    Copy-Item -LiteralPath $backup -Destination $target -Force
    Start-Process -FilePath $target -WindowStyle Hidden
    throw
}
Start-Sleep -Seconds 4
$changed = @($profileHashes.Keys | Where-Object {
    -not (Test-Path -LiteralPath $_) -or (Get-FileHash -LiteralPath $_).Hash -ne $profileHashes[$_]
})
$health = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -in @('JSM Evolved.exe', 'JoyShockMapper.exe') } |
    Select-Object Name, ProcessId, ParentProcessId, ExecutablePath)
$report = [ordered]@{ installedHash = $sourceHash; backup = $backup; changedProfiles = $changed; processes = $health }
$report | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'installed.json') -Encoding utf8
if ($changed.Count) { throw "Profile verification failed; inspect installed.json: $($changed -join ', ')" }
$health | Format-Table -AutoSize
Write-Output "Patched app installed and restarted. Backup: $backup"
Write-Output 'Existing profile files verified unchanged.'
