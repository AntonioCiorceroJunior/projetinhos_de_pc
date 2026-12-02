#requires -Version 5.1
#requires -RunAsAdministrator
<#
  OPTIONAL USER-AUTHORIZED SCRIPT — NOT EXECUTED AUTOMATICALLY.
  Applies:
    1) Power Plan -> High Performance (8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c) if available
    2) HAGS ON (HwSchMode=2) & MPO OFF (OverlayTestMode=5) via reg import
  Requires reboot for HAGS/MPO changes.
#>
[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'High')]
param(
    [switch]$IncludeRegistryHagsMpo,
    [switch]$IncludeHighPerfPowerPlan
)

if (-not $IncludeRegistryHagsMpo -and -not $IncludeHighPerfPowerPlan) {
    Write-Host 'Specify -IncludeRegistryHagsMpo and/or -IncludeHighPerfPowerPlan to apply.'
    exit 0
}

if ($IncludeHighPerfPowerPlan -and $PSCmdlet.ShouldProcess('PowerPlan', 'Set High Performance (8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c)')) {
    & powercfg.exe /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c
}

if ($IncludeRegistryHagsMpo -and $PSCmdlet.ShouldProcess('Registry', 'Import optional-enable-hags-disable-mpo.reg')) {
    & reg.exe import (Join-Path $PSScriptRoot "optional-enable-hags-disable-mpo.reg")
    Write-Host 'Reboot Windows for HAGS/MPO changes to take effect.'
}
