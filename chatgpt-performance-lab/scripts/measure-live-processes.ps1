#requires -Version 5.1
<#
.SYNOPSIS
  Samples CPU %, GPU %, Working Set, Private RAM, Threads, and Handles for running brave.exe, ChatGPT.exe, and dwm.exe over 10 seconds.
  Locale-independent (uses Process TotalProcessorTime deltas, WMI GPU Performance Counters, and nvidia-smi).
#>

[CmdletBinding()]
param(
    [int]$DurationSeconds = 10,
    [int]$IntervalSeconds = 1,
    [string]$OutJson = (Join-Path (Split-Path -Parent $PSScriptRoot) 'logs\live-processes.json')
)

Set-StrictMode -Off
$ErrorActionPreference = 'Continue'

$TargetNames = @('brave', 'ChatGPT', 'dwm')
$LogicalCores = [Environment]::ProcessorCount
if ($LogicalCores -lt 1) { $LogicalCores = 1 }

function Get-GpuEngineByPid {
    $byPid = @{}
    try {
        $rows = Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction Stop
        foreach ($r in $rows) {
            if ($r.Name -match 'pid_(\d+)') {
                $pidVal = [int]$Matches[1]
                $util = [double]($r.UtilizationPercentage)
                if (-not $byPid.ContainsKey($pidVal)) {
                    $byPid[$pidVal] = 0.0
                }
                # Sum across engines or take max? Sum gives total engine utilization; track both
                $byPid[$pidVal] += $util
            }
        }
    } catch {}
    return $byPid
}

function Get-GpuDedicatedByPid {
    $byPid = @{}
    try {
        $rows = Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -ErrorAction Stop
        foreach ($r in $rows) {
            if ($r.Name -match 'pid_(\d+)') {
                $pidVal = [int]$Matches[1]
                $dedMB = [math]::Round(([double]$r.DedicatedUsage) / 1MB, 2)
                if (-not $byPid.ContainsKey($pidVal)) {
                    $byPid[$pidVal] = 0.0
                }
                $byPid[$pidVal] += $dedMB
            }
        }
    } catch {}
    return $byPid
}

function Get-NvidiaSample {
    $nvsmi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
    if (-not $nvsmi) { return $null }
    try {
        $raw = & nvidia-smi --query-gpu=utilization.gpu,utilization.memory,memory.used,temperature.gpu --format=csv,noheader,nounits 2>$null
        if ($raw) {
            $parts = ($raw | Select-Object -First 1).Split(',') | ForEach-Object { $_.Trim() }
            if ($parts.Count -ge 4) {
                return [ordered]@{
                    gpuUtilPct = [double]$parts[0]
                    memUtilPct = [double]$parts[1]
                    vramUsedMiB = [double]$parts[2]
                    tempC = [double]$parts[3]
                }
            }
        }
    } catch {}
    return $null
}

$sampleCount = [math]::Max(1, [int][math]::Floor($DurationSeconds / $IntervalSeconds))

# Baseline snapshot for CPU delta
$prevTimes = @{}
$prevStamp = [DateTime]::UtcNow
foreach ($p in (Get-Process -Name $TargetNames -ErrorAction SilentlyContinue)) {
    try {
        $prevTimes[$p.Id] = $p.TotalProcessorTime.TotalSeconds
    } catch {}
}

$samples = @()
$groupStats = @{}
foreach ($name in $TargetNames) {
    $groupStats[$name] = [ordered]@{
        processCountSamples = @()
        cpuPctSamples = @()
        gpuPctSamples = @()
        wsMbSamples = @()
        privateMbSamples = @()
        vramMbSamples = @()
        lastPids = @()
    }
}

for ($i = 1; $i -le $sampleCount; $i++) {
    Start-Sleep -Seconds $IntervalSeconds
    $nowStamp = [DateTime]::UtcNow
    $dtSec = ($nowStamp - $prevStamp).TotalSeconds
    if ($dtSec -le 0.05) { $dtSec = $IntervalSeconds }

    $gpuByPid = Get-GpuEngineByPid
    $vramByPid = Get-GpuDedicatedByPid
    $nv = Get-NvidiaSample

    $currProcs = Get-Process -Name $TargetNames -ErrorAction SilentlyContinue
    $newTimes = @{}
    $perTarget = [ordered]@{}

    foreach ($name in $TargetNames) {
        $matching = @($currProcs | Where-Object { $_.ProcessName -ieq $name })
        $cpuSum = 0.0
        $gpuSum = 0.0
        $wsSum = 0.0
        $privSum = 0.0
        $vramSum = 0.0
        $pidList = @()

        foreach ($p in $matching) {
            $pidVal = $p.Id
            $pidList += $pidVal
            try {
                $tNow = $p.TotalProcessorTime.TotalSeconds
                $newTimes[$pidVal] = $tNow
                if ($prevTimes.ContainsKey($pidVal)) {
                    $deltaCpu = $tNow - $prevTimes[$pidVal]
                    if ($deltaCpu -ge 0) {
                        $cpuSum += ($deltaCpu / ($dtSec * $LogicalCores)) * 100.0
                    }
                }
            } catch {}
            try { $wsSum += $p.WorkingSet64 / 1MB } catch {}
            try { $privSum += $p.PrivateMemorySize64 / 1MB } catch {}
            if ($gpuByPid.ContainsKey($pidVal)) { $gpuSum += $gpuByPid[$pidVal] }
            if ($vramByPid.ContainsKey($pidVal)) { $vramSum += $vramByPid[$pidVal] }
        }

        $cpuRound = [math]::Round($cpuSum, 2)
        $gpuRound = [math]::Round($gpuSum, 2)
        $wsRound  = [math]::Round($wsSum, 2)
        $privRound = [math]::Round($privSum, 2)
        $vramRound = [math]::Round($vramSum, 2)

        $groupStats[$name].processCountSamples += $matching.Count
        $groupStats[$name].cpuPctSamples += $cpuRound
        $groupStats[$name].gpuPctSamples += $gpuRound
        $groupStats[$name].wsMbSamples += $wsRound
        $groupStats[$name].privateMbSamples += $privRound
        $groupStats[$name].vramMbSamples += $vramRound
        $groupStats[$name].lastPids = $pidList

        $perTarget[$name] = [ordered]@{
            count = $matching.Count
            cpuPct = $cpuRound
            gpuPct = $gpuRound
            wsMB = $wsRound
            privateMB = $privRound
            vramMB = $vramRound
        }
    }

    $prevTimes = $newTimes
    $prevStamp = $nowStamp
    $samples += [ordered]@{
        sample = $i
        timestamp = $nowStamp.ToString('o')
        nvidia = $nv
        processes = $perTarget
    }
}

function Summarize([double[]]$arr) {
    $vals = @($arr)
    if ($vals.Count -eq 0) { return [ordered]@{ min = $null; avg = $null; max = $null } }
    $m = $vals | Measure-Object -Minimum -Average -Maximum
    return [ordered]@{
        min = [math]::Round($m.Minimum, 2)
        avg = [math]::Round($m.Average, 2)
        max = [math]::Round($m.Maximum, 2)
    }
}

$summary = [ordered]@{}
foreach ($name in $TargetNames) {
    $g = $groupStats[$name]
    $cntM = ($g.processCountSamples | Measure-Object -Maximum).Maximum
    $summary[$name] = [ordered]@{
        maxProcessCount = $cntM
        cpuPct = Summarize $g.cpuPctSamples
        gpuEnginePct = Summarize $g.gpuPctSamples
        workingSetMB = Summarize $g.wsMbSamples
        privateMemoryMB = Summarize $g.privateMbSamples
        dedicatedVramMB = Summarize $g.vramMbSamples
    }
}

$nvGpuUtils = @($samples | Where-Object { $_.nvidia -ne $null } | ForEach-Object { $_.nvidia.gpuUtilPct })
$nvVrams    = @($samples | Where-Object { $_.nvidia -ne $null } | ForEach-Object { $_.nvidia.vramUsedMiB })

$outObj = [ordered]@{
    capturedAt = (Get-Date).ToString('o')
    durationSeconds = $DurationSeconds
    intervalSeconds = $IntervalSeconds
    logicalCores = $LogicalCores
    nvidiaSummary = if ($nvGpuUtils.Count -gt 0) {
        [ordered]@{
            gpuUtilPct = Summarize $nvGpuUtils
            vramUsedMiB = Summarize $nvVrams
        }
    } else { $null }
    summary = $summary
    samples = $samples
}

$outDir = Split-Path -Parent $OutJson
if (-not (Test-Path -LiteralPath $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}
$outObj | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $OutJson -Encoding UTF8

Write-Output "=== Live Process Sample Summary (${DurationSeconds}s, ${LogicalCores} logical cores) ==="
foreach ($name in $TargetNames) {
    $s = $summary[$name]
    Write-Output ("{0,-10} | procs={1,-2} | CPU avg/max={2,5}%/{3,5}% | GPU avg/max={4,5}%/{5,5}% | WS avg={6,7} MB | Priv avg={7,7} MB | VRAM avg={8,6} MB" -f `
        $name, $s.maxProcessCount, $s.cpuPct.avg, $s.cpuPct.max, $s.gpuEnginePct.avg, $s.gpuEnginePct.max, $s.workingSetMB.avg, $s.privateMemoryMB.avg, $s.dedicatedVramMB.avg)
}
if ($outObj.nvidiaSummary) {
    Write-Output ("nvidia-smi | GPU util avg/max={0}%/{1}% | VRAM used avg/max={2}/{3} MiB" -f `
        $outObj.nvidiaSummary.gpuUtilPct.avg, $outObj.nvidiaSummary.gpuUtilPct.max, $outObj.nvidiaSummary.vramUsedMiB.avg, $outObj.nvidiaSummary.vramUsedMiB.max)
}
Write-Output "Saved JSON -> $OutJson"
