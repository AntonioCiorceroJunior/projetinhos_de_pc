#requires -Version 5.1
#requires -RunAsAdministrator
<#
  EXACT ROLLBACK SCRIPT (captured 2026-12-01T21:44:38.1049902Z)
  Restores PowerPlan to 381b4222-f694-41f0-9685-ff5bb260df2e (Equilibrado)
  and GraphicsDrivers/Dwm registry values via rollback-graphics-dwm.reg.
#>
[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'Medium')]
param()

if ($PSCmdlet.ShouldProcess('PowerPlan', 'Restore 381b4222-f694-41f0-9685-ff5bb260df2e')) {
    & powercfg.exe /setactive 381b4222-f694-41f0-9685-ff5bb260df2e
}

if ($PSCmdlet.ShouldProcess('Registry', 'Import rollback-graphics-dwm.reg')) {
    & reg.exe import (Join-Path $PSScriptRoot "rollback-graphics-dwm.reg")
    Write-Host 'Reboot Windows if HAGS/MPO values were previously changed.'
}
