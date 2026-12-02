<#
.SYNOPSIS
    Orquestrador principal do ChatGPT Performance Lab.
.DESCRIPTION
    Facilita a execução completa ou modular dos diagnósticos read-only,
    auditoria de trace/CSVs, bateria de benchmarks CDP (Baseline + Antes/Depois),
    anexo à sessão viva do Brave e coleta de telemetria de processos em execução.
.PARAMETER Mode
    All | Audit | Baseline | BeforeAfter | LiveAttach | LiveProcs | SystemBackup
.PARAMETER Reps
    Número de repetições por cenário nos benchmarks CDP (padrão: 3).
.PARAMETER Port
    Porta de depuração remota para o modo LiveAttach (padrão: 9222).
.PARAMETER DurationSec
    Duração da coleta no modo LiveAttach (padrão: 60).
#>
param(
    [ValidateSet("All", "Audit", "Baseline", "BeforeAfter", "LiveAttach", "LiveProcs", "SystemBackup")]
    [string]$Mode = "All",
    [int]$Reps = 3,
    [int]$Port = 9222,
    [int]$DurationSec = 60
)

$ErrorActionPreference = "Stop"
$LabRoot = Split-Path -Parent $PSScriptRoot
$ScriptsDir = $PSScriptRoot

function Invoke-Step {
    param([string]$Title, [scriptblock]$Action)
    Write-Host "`n=== $Title ===" -ForegroundColor Cyan
    & $Action
    if ($LASTEXITCODE -ne 0) {
        throw "Falha na etapa '$Title' (exit code: $LASTEXITCODE)."
    }
}

Push-Location $LabRoot
try {
    if ($Mode -in @("All", "Audit")) {
        $tracePath = Join-Path $env:USERPROFILE "OneDrive\Desktop\Trace-20261201T175425.json.gz"
        if (Test-Path $tracePath) {
            Invoke-Step "Analise forense do Trace DevTools" {
                node (Join-Path $ScriptsDir "analyze-trace.mjs") $tracePath
            }
        } else {
            Write-Warning "Trace nao encontrado em $tracePath; etapa ignorada."
        }

        $diagDir = Join-Path $env:USERPROFILE "Desktop\ChatGPT-Diagnostico-20261201-170758"
        if (Test-Path $diagDir) {
            Invoke-Step "Auditoria dos CSVs de diagnostico" {
                node (Join-Path $ScriptsDir "analyze-diag-zip.mjs") $diagDir
            }
        } else {
            Write-Warning "Pasta de diagnostico nao encontrada em $diagDir; etapa ignorada."
        }

        Invoke-Step "Auditoria de sistema, GPU, Registro e apps (somente leitura)" {
            powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ScriptsDir "audit-system.ps1")
        }

        Invoke-Step "Auditoria de rede e transporte" {
            node (Join-Path $ScriptsDir "audit-network.mjs")
        }
    }

    if ($Mode -in @("All", "Baseline")) {
        Invoke-Step "Bateria CDP Baseline ($Reps repeticoes)" {
            node (Join-Path $ScriptsDir "cdp-benchmark.mjs") --reps $Reps
        }
    }

    if ($Mode -in @("All", "BeforeAfter")) {
        Invoke-Step "Bateria CDP Antes vs Depois da Extensao ($Reps repeticoes)" {
            node (Join-Path $ScriptsDir "cdp-benchmark.mjs") --before-after --reps $Reps
        }
    }

    if ($Mode -eq "LiveAttach") {
        Invoke-Step "Coleta passiva na sessao viva do Brave (porta $Port, ${DurationSec}s)" {
            node (Join-Path $ScriptsDir "attach-live-session.mjs") --port $Port --duration $DurationSec
        }
    }

    if ($Mode -in @("All", "LiveProcs")) {
        Invoke-Step "Amostragem de processos vivos (Brave, ChatGPT, DWM)" {
            powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ScriptsDir "measure-live-processes.ps1")
        }
    }

    if ($Mode -eq "SystemBackup") {
        Invoke-Step "Status e backup somente-leitura de Registro/Energia" {
            powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ScriptsDir "prepare-system-tweaks.ps1") -Mode Status
            powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ScriptsDir "prepare-system-tweaks.ps1") -Mode Backup
        }
    }

    Write-Host "`nExecucao concluida com sucesso (Mode=$Mode)." -ForegroundColor Green
}
finally {
    Pop-Location
}
