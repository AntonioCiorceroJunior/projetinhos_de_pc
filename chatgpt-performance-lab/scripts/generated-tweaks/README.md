# Optional System Tweaks (Staged, NOT Executed)

Captured at: `2026-12-01T21:44:38.1049902Z`

## Baseline Captured Values
- **HAGS (HwSchMode)**: `Disabled (1)`
- **MPO (OverlayTestMode)**: `MPO Default/Enabled (unset)`
- **Active Power Plan**: `Equilibrado` (`381b4222-f694-41f0-9685-ff5bb260df2e`)

## Generated Files
1. `optional-enable-hags-disable-mpo.reg` — Sets `HwSchMode=2` and `OverlayTestMode=5`.
2. `rollback-graphics-dwm.reg` — Restores exact prior `HwSchMode` and `OverlayTestMode`.
3. `apply-optional-tweaks.ps1` — Requires Administrator + explicit switches (`-IncludeHighPerfPowerPlan`, `-IncludeRegistryHagsMpo`).
4. `rollback-optional-tweaks.ps1` — Restores prior Power Plan and Registry values.

> Nota: Nenhuma alteração foi aplicada automaticamente. Reinicie o Windows após testar HAGS/MPO para que o DWM/driver carregue o novo modo.
