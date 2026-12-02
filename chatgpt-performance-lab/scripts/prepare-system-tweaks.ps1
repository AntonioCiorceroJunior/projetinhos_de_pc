#requires -Version 5.1
<#
.SYNOPSIS
  Safe, non-destructive helper to inspect, back up (read-only), and stage optional
  HAGS / MPO / PowerPlan test scripts + exact rollback scripts.
  NEVER modifies Windows settings, Registry keys, drivers, or Brave profiles.

.PARAMETER Mode
  Status                  - Read-only status of GraphicsDrivers (HAGS/TDR), Dwm (MPO), and Power Plan.
  Backup                  - Read-only backup of those Registry keys and Power Plan state into logs\system-backup\.
  GenerateApplyAndRollback - Stages optional .reg/.ps1 apply & exact rollback files into scripts\generated-tweaks\ without executing them.
#>

[CmdletBinding()]
param(
    [ValidateSet('Status', 'Backup', 'GenerateApplyAndRollback')]
    [string]$Mode = 'Status',
    [string]$BackupDir = (Join-Path (Split-Path -Parent $PSScriptRoot) 'logs\system-backup'),
    [string]$GeneratedDir = (Join-Path $PSScriptRoot 'generated-tweaks')
)

Set-StrictMode -Off
$ErrorActionPreference = 'Stop'

$RegGraphicsPath = 'HKLM:\SYSTEM\CurrentControlSet\Control\GraphicsDrivers'
$RegDwmPath      = 'HKLM:\SOFTWARE\Microsoft\Windows\Dwm'

function Read-RegistryValueSafe {
    param([string]$Path, [string]$Name)
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    try {
        $props = Get-ItemProperty -LiteralPath $Path -Name $Name -ErrorAction SilentlyContinue
        if ($null -eq $props) { return $null }
        return $props.$Name
    } catch {
        return $null
    }
}

function Get-CurrentSystemState {
    $activeSchemeRaw = (powercfg /getactivescheme 2>&1) -join "`n"
    $activeGuid = $null
    $activeName = $null
    if ($activeSchemeRaw -match '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\s*\((.+?)\)') {
        $activeGuid = $Matches[1]
        $activeName = $Matches[2]
    }
    $schemesListRaw = (powercfg /list 2>&1) -join "`n"

    $hwSchMode       = Read-RegistryValueSafe -Path $RegGraphicsPath -Name 'HwSchMode'
    $tdrDelay        = Read-RegistryValueSafe -Path $RegGraphicsPath -Name 'TdrDelay'
    $tdrLevel        = Read-RegistryValueSafe -Path $RegGraphicsPath -Name 'TdrLevel'
    $tdrDdiDelay     = Read-RegistryValueSafe -Path $RegGraphicsPath -Name 'TdrDdiDelay'
    $overlayTestMode = Read-RegistryValueSafe -Path $RegDwmPath -Name 'OverlayTestMode'

    return [ordered]@{
        capturedAtUtc = (Get-Date).ToUniversalTime().ToString('o')
        graphicsDrivers = [ordered]@{
            path        = 'HKLM\SYSTEM\CurrentControlSet\Control\GraphicsDrivers'
            HwSchMode   = $hwSchMode
            HwSchLabel  = switch ($hwSchMode) { 1 { 'Disabled (1)' } 2 { 'Enabled (2)' } default { "Unset/Other ($hwSchMode)" } }
            TdrDelay    = $tdrDelay
            TdrLevel    = $tdrLevel
            TdrDdiDelay = $tdrDdiDelay
        }
        dwm = [ordered]@{
            path            = 'HKLM\SOFTWARE\Microsoft\Windows\Dwm'
            OverlayTestMode = $overlayTestMode
            MpoLabel        = if ($overlayTestMode -eq 5) { 'MPO Disabled (OverlayTestMode=5)' } elseif ($null -eq $overlayTestMode) { 'MPO Default/Enabled (unset)' } else { "Custom ($overlayTestMode)" }
        }
        powerPlan = [ordered]@{
            activeGuid = $activeGuid
            activeName = $activeName
            rawActive  = $activeSchemeRaw.Trim()
            rawList    = $schemesListRaw.Trim()
        }
    }
}

$state = Get-CurrentSystemState

switch ($Mode) {
    'Status' {
        Write-Host '=== System Tweaks Status (Read-Only) ==='
        Write-Host ("Captured (UTC)   : {0}" -f $state.capturedAtUtc)
        Write-Host ("HAGS (HwSchMode) : {0}" -f $state.graphicsDrivers.HwSchLabel)
        Write-Host ("TDR Settings     : TdrDelay={0}, TdrLevel={1}, TdrDdiDelay={2}" -f $state.graphicsDrivers.TdrDelay, $state.graphicsDrivers.TdrLevel, $state.graphicsDrivers.TdrDdiDelay)
        Write-Host ("MPO (Dwm)        : {0}" -f $state.dwm.MpoLabel)
        Write-Host ("Active PowerPlan : {0} ({1})" -f $state.powerPlan.activeName, $state.powerPlan.activeGuid)
        Write-Host ''
        Write-Host 'Available Power Plans:'
        Write-Host $state.powerPlan.rawList
    }

    'Backup' {
        New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
        $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss')

        $gfxRegOut = Join-Path $BackupDir ("GraphicsDrivers-{0}.reg" -f $stamp)
        $dwmRegOut = Join-Path $BackupDir ("Dwm-{0}.reg" -f $stamp)
        $pwrTxtOut = Join-Path $BackupDir ("PowerPlan-{0}.txt" -f $stamp)
        $jsonOut   = Join-Path $BackupDir ("backup-manifest-{0}.json" -f $stamp)

        & reg.exe export 'HKLM\SYSTEM\CurrentControlSet\Control\GraphicsDrivers' $gfxRegOut /y | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "reg export GraphicsDrivers failed with exit code $LASTEXITCODE" }

        & reg.exe export 'HKLM\SOFTWARE\Microsoft\Windows\Dwm' $dwmRegOut /y | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "reg export Dwm failed with exit code $LASTEXITCODE" }

        @(
            "Captured UTC: $($state.capturedAtUtc)"
            ""
            "[Active Scheme]"
            $state.powerPlan.rawActive
            ""
            "[All Schemes]"
            $state.powerPlan.rawList
        ) | Set-Content -LiteralPath $pwrTxtOut -Encoding UTF8

        $manifest = [ordered]@{
            state = $state
            files = [ordered]@{
                graphicsDriversReg = $gfxRegOut
                dwmReg             = $dwmRegOut
                powerPlanTxt       = $pwrTxtOut
            }
        }
        $manifest | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $jsonOut -Encoding UTF8

        Write-Host '=== Read-Only Backup Completed ==='
        Write-Host "GraphicsDrivers : $gfxRegOut"
        Write-Host "Dwm             : $dwmRegOut"
        Write-Host "PowerPlan       : $pwrTxtOut"
        Write-Host "Manifest        : $jsonOut"
    }

    'GenerateApplyAndRollback' {
        New-Item -ItemType Directory -Path $GeneratedDir -Force | Out-Null

        $applyRegPath    = Join-Path $GeneratedDir 'optional-enable-hags-disable-mpo.reg'
        $rollbackRegPath = Join-Path $GeneratedDir 'rollback-graphics-dwm.reg'
        $applyPs1Path    = Join-Path $GeneratedDir 'apply-optional-tweaks.ps1'
        $rollbackPs1Path = Join-Path $GeneratedDir 'rollback-optional-tweaks.ps1'
        $readmePath      = Join-Path $GeneratedDir 'README.md'

        $applyRegContent = @"
Windows Registry Editor Version 5.00

; Optional test: Enable HAGS (HwSchMode=2) and Disable MPO (OverlayTestMode=5)
; Requires Windows reboot to take effect. Do NOT merge without reading README.md.

[HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Control\GraphicsDrivers]
"HwSchMode"=dword:00000002

[HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\Dwm]
"OverlayTestMode"=dword:00000005
"@
        Set-Content -LiteralPath $applyRegPath -Value $applyRegContent -Encoding Unicode

        $hwRestoreLine = if ($null -ne $state.graphicsDrivers.HwSchMode) {
            ('"HwSchMode"=dword:{0:x8}' -f [int]$state.graphicsDrivers.HwSchMode)
        } else {
            '"HwSchMode"=-'
        }
        $mpoRestoreLine = if ($null -ne $state.dwm.OverlayTestMode) {
            ('"OverlayTestMode"=dword:{0:x8}' -f [int]$state.dwm.OverlayTestMode)
        } else {
            '"OverlayTestMode"=-'
        }

        $rollbackRegContent = @"
Windows Registry Editor Version 5.00

; Exact rollback to state captured at $($state.capturedAtUtc)

[HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Control\GraphicsDrivers]
$hwRestoreLine

[HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\Dwm]
$mpoRestoreLine
"@
        Set-Content -LiteralPath $rollbackRegPath -Value $rollbackRegContent -Encoding Unicode

        $prevGuid = if ($state.powerPlan.activeGuid) { $state.powerPlan.activeGuid } else { '381b4222-f694-41f0-9685-ff5bb260df2e' }

        $applyPs1Content = @"
#requires -Version 5.1
#requires -RunAsAdministrator
<#
  OPTIONAL USER-AUTHORIZED SCRIPT — NOT EXECUTED AUTOMATICALLY.
  Applies:
    1) Power Plan -> High Performance (8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c) if available
    2) HAGS ON (HwSchMode=2) & MPO OFF (OverlayTestMode=5) via reg import
  Requires reboot for HAGS/MPO changes.
#>
[CmdletBinding(SupportsShouldProcess = `$true, ConfirmImpact = 'High')]
param(
    [switch]`$IncludeRegistryHagsMpo,
    [switch]`$IncludeHighPerfPowerPlan
)

if (-not `$IncludeRegistryHagsMpo -and -not `$IncludeHighPerfPowerPlan) {
    Write-Host 'Specify -IncludeRegistryHagsMpo and/or -IncludeHighPerfPowerPlan to apply.'
    exit 0
}

if (`$IncludeHighPerfPowerPlan -and `$PSCmdlet.ShouldProcess('PowerPlan', 'Set High Performance (8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c)')) {
    & powercfg.exe /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c
}

if (`$IncludeRegistryHagsMpo -and `$PSCmdlet.ShouldProcess('Registry', 'Import optional-enable-hags-disable-mpo.reg')) {
    & reg.exe import "$applyRegPath"
    Write-Host 'Reboot Windows for HAGS/MPO changes to take effect.'
}
"@
        Set-Content -LiteralPath $applyPs1Path -Value $applyPs1Content -Encoding UTF8

        $rollbackPs1Content = @"
#requires -Version 5.1
#requires -RunAsAdministrator
<#
  EXACT ROLLBACK SCRIPT (captured $($state.capturedAtUtc))
  Restores PowerPlan to $prevGuid ($($state.powerPlan.activeName))
  and GraphicsDrivers/Dwm registry values via rollback-graphics-dwm.reg.
#>
[CmdletBinding(SupportsShouldProcess = `$true, ConfirmImpact = 'Medium')]
param()

if (`$PSCmdlet.ShouldProcess('PowerPlan', 'Restore $prevGuid')) {
    & powercfg.exe /setactive $prevGuid
}

if (`$PSCmdlet.ShouldProcess('Registry', 'Import rollback-graphics-dwm.reg')) {
    & reg.exe import "$rollbackRegPath"
    Write-Host 'Reboot Windows if HAGS/MPO values were previously changed.'
}
"@
        Set-Content -LiteralPath $rollbackPs1Path -Value $rollbackPs1Content -Encoding UTF8

        $readmeContent = @"
# Optional System Tweaks (Staged, NOT Executed)

Captured at: ``$($state.capturedAtUtc)``

## Baseline Captured Values
- **HAGS (`HwSchMode`)**: ``$($state.graphicsDrivers.HwSchLabel)``
- **MPO (`OverlayTestMode`)**: ``$($state.dwm.MpoLabel)``
- **Active Power Plan**: ``$($state.powerPlan.activeName)`` (``$prevGuid``)

## Generated Files
1. ``optional-enable-hags-disable-mpo.reg`` — Sets ``HwSchMode=2`` and ``OverlayTestMode=5``.
2. ``rollback-graphics-dwm.reg`` — Restores exact prior ``HwSchMode`` and ``OverlayTestMode``.
3. ``apply-optional-tweaks.ps1`` — Requires Administrator + explicit switches (``-IncludeHighPerfPowerPlan``, ``-IncludeRegistryHagsMpo``).
4. ``rollback-optional-tweaks.ps1`` — Restores prior Power Plan and Registry values.

> Nota: Nenhuma alteração foi aplicada automaticamente. Reinicie o Windows após testar HAGS/MPO para que o DWM/driver carregue o novo modo.
"@
        Set-Content -LiteralPath $readmePath -Value $readmeContent -Encoding UTF8

        Write-Host '=== Staged Apply & Exact Rollback Files (NOT EXECUTED) ==='
        Write-Host "Apply REG    : $applyRegPath"
        Write-Host "Rollback REG : $rollbackRegPath"
        Write-Host "Apply PS1    : $applyPs1Path"
        Write-Host "Rollback PS1 : $rollbackPs1Path"
        Write-Host "README       : $readmePath"
    }
}
