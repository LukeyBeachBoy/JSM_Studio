$ErrorActionPreference = 'Stop'
$output = 'C:\Users\luker\code\JSM_Studio\tools\overlay-hdmi-fix\virtual-display-test-result.json'
try {
    $device = Get-PnpDevice -InstanceId 'ROOT\DISPLAY\0001'
    if ($device.FriendlyName -ne 'Virtual Desktop Monitor') { throw 'Device identity changed; no devices modified.' }
    Disable-PnpDevice -InstanceId $device.InstanceId -Confirm:$false -ErrorAction Stop
    $adapters = @(Get-PnpDevice -Class Display -PresentOnly | ForEach-Object {
        $problem = Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName 'DEVPKEY_Device_ProblemCode' -ErrorAction SilentlyContinue
        [PSCustomObject]@{Name=$_.FriendlyName; InstanceId=$_.InstanceId; Status=$_.Status; ProblemCode=$problem.Data}
    })
    @{success=$true; adapters=$adapters} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $output
} catch {
    @{success=$false; error=$_.Exception.Message} | ConvertTo-Json | Set-Content -LiteralPath $output
    exit 1
}
