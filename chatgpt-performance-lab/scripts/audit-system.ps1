#requires -Version 5.1
<#
.SYNOPSIS
  Read-only System, GPU, Display, Registry, Event Log, Brave, ChatGPT/WebView2, HWiNFO64 & Firefox diagnostics audit.
  STRICT SAFETY RULE: Read-only inspection ONLY. Never reads cookies, tokens, auth headers, browsing history, or private conversations.
#>

[CmdletBinding()]
param(
    [string]$OutJson = (Join-Path (Split-Path -Parent $PSScriptRoot) 'logs\system-audit.json'),
    [string]$OutMd   = (Join-Path (Split-Path -Parent $PSScriptRoot) 'reports\system-audit.md'),
    [int]$SampleCount = 8,
    [int]$SampleIntervalMs = 700
)

Set-StrictMode -Off
$ErrorActionPreference = 'Continue'

function Get-RegValues {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) {
        return [ordered]@{ exists = $false; path = $Path; values = [ordered]@{} }
    }
    try {
        $item = Get-ItemProperty -LiteralPath $Path -ErrorAction Stop
        $vals = [ordered]@{}
        foreach ($prop in $item.PSObject.Properties) {
            if ($prop.Name -in @('PSPath', 'PSParentPath', 'PSChildName', 'PSDrive', 'PSProvider')) { continue }
            $v = $prop.Value
            if ($v -is [byte[]]) {
                $vals[$prop.Name] = ($v | ForEach-Object { $_.ToString('X2') }) -join ' '
            } else {
                $vals[$prop.Name] = $v
            }
        }
        return [ordered]@{ exists = $true; path = $Path; values = $vals }
    } catch {
        return [ordered]@{ exists = $true; path = $Path; error = $_.Exception.Message; values = [ordered]@{} }
    }
}

function Get-Stats {
    param([double[]]$Values)
    $arr = @($Values)
    if ($arr.Count -eq 0) {
        return [ordered]@{ count = 0; min = $null; avg = $null; max = $null }
    }
    $m = $arr | Measure-Object -Minimum -Average -Maximum
    return [ordered]@{
        count = $arr.Count
        min   = [math]::Round($m.Minimum, 2)
        avg   = [math]::Round($m.Average, 2)
        max   = [math]::Round($m.Maximum, 2)
    }
}

function Sanitize-CommandLine {
    param([string]$CmdLine)
    if ([string]::IsNullOrWhiteSpace($CmdLine)) { return '' }
    # Redact any query strings or bearer/token-like arguments if accidentally present
    $sanitized = [regex]::Replace($CmdLine, '(https?://[^\s"?]+)\?[^\s"]+', '$1?<REDACTED>')
    $sanitized = [regex]::Replace($sanitized, '(?i)(token|auth|bearer|cookie|session|key)=([^\s"&]+)', '$1=<REDACTED>')
    return $sanitized
}

function Resolve-ManifestName {
    param([string]$RawName, [string]$VersionDir)
    if ([string]::IsNullOrWhiteSpace($RawName)) { return $RawName }
    if ($RawName -match '^__MSG_(.+)__$') {
        $msgKey = $Matches[1]
        foreach ($loc in @('en', 'en_US', 'pt_BR', 'pt')) {
            $msgFile = Join-Path $VersionDir "_locales\$loc\messages.json"
            if (Test-Path -LiteralPath $msgFile) {
                try {
                    $json = Get-Content -LiteralPath $msgFile -Raw -Encoding UTF8 | ConvertFrom-Json
                    $prop = $json.PSObject.Properties | Where-Object { $_.Name -ieq $msgKey } | Select-Object -First 1
                    if ($prop -and $prop.Value.message) {
                        return "$($prop.Value.message) ($RawName)"
                    }
                } catch {}
            }
        }
    }
    return $RawName
}

# Read-only P/Invoke for EnumDisplaySettings to inspect active monitor modes (refresh rate, resolution, flags)
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Collections.Generic;

public class DisplayProbe {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public struct DISPLAY_DEVICE {
        public int cb;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string DeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string DeviceString;
        public int StateFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string DeviceID;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string DeviceKey;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public struct DEVMODE {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string dmDeviceName;
        public short dmSpecVersion;
        public short dmDriverVersion;
        public short dmSize;
        public short dmDriverExtra;
        public int dmFields;
        public int dmPositionX;
        public int dmPositionY;
        public int dmDisplayOrientation;
        public int dmDisplayFixedOutput;
        public short dmColor;
        public short dmDuplex;
        public short dmYResolution;
        public short dmTTOption;
        public short dmCollate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string dmFormName;
        public short dmLogPixels;
        public int dmBitsPerPel;
        public int dmPelsWidth;
        public int dmPelsHeight;
        public int dmDisplayFlags;
        public int dmDisplayFrequency;
        public int dmICMMethod;
        public int dmICMIntent;
        public int dmMediaType;
        public int dmDitherType;
        public int dmReserved1;
        public int dmReserved2;
        public int dmPanningWidth;
        public int dmPanningHeight;
    }

    [DllImport("user32.dll", CharSet = CharSet.Ansi)]
    public static extern bool EnumDisplayDevices(string lpDevice, uint iDevNum, ref DISPLAY_DEVICE lpDisplayDevice, uint dwFlags);

    [DllImport("user32.dll", CharSet = CharSet.Ansi)]
    public static extern bool EnumDisplaySettings(string lpszDeviceName, int iModeNum, ref DEVMODE lpDevMode);

    public static List<Dictionary<string, object>> GetDisplays() {
        var list = new List<Dictionary<string, object>>();
        uint i = 0;
        while (true) {
            var dd = new DISPLAY_DEVICE();
            dd.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
            if (!EnumDisplayDevices(null, i, ref dd, 0)) break;
            i++;
            if ((dd.StateFlags & 0x1) == 0) continue; // AttachedToDesktop only
            var dm = new DEVMODE();
            dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
            if (EnumDisplaySettings(dd.DeviceName, -1, ref dm)) {
                var d = new Dictionary<string, object>();
                d["deviceName"] = dd.DeviceName;
                d["adapterString"] = dd.DeviceString;
                d["isPrimary"] = (dd.StateFlags & 0x4) != 0;
                d["width"] = dm.dmPelsWidth;
                d["height"] = dm.dmPelsHeight;
                d["refreshHz"] = dm.dmDisplayFrequency;
                d["bitsPerPel"] = dm.dmBitsPerPel;
                d["posX"] = dm.dmPositionX;
                d["posY"] = dm.dmPositionY;
                d["displayFlags"] = dm.dmDisplayFlags;
                list.Add(d);
            }
        }
        return list;
    }
}
"@ -ErrorAction SilentlyContinue

Write-Host "[1/7] Collecting OS, CPU, RAM, Pagefile, and sampling perf counters ($SampleCount samples)..."
$os = Get-CimInstance Win32_OperatingSystem
$ntVer = Get-RegValues 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$powerScheme = (powercfg /getactivescheme 2>&1) -join ' '

$dimms = @(Get-CimInstance Win32_PhysicalMemory -ErrorAction SilentlyContinue | ForEach-Object {
    [ordered]@{
        bankLabel       = $_.BankLabel
        deviceLocator   = $_.DeviceLocator
        capacityGB      = [math]::Round($_.Capacity / 1GB, 2)
        speedMHz        = $_.Speed
        configuredMHz   = $_.ConfiguredClockSpeed
        manufacturer    = $_.Manufacturer
    }
})

$pagefileSettings = @(Get-CimInstance Win32_PageFileSetting -ErrorAction SilentlyContinue | ForEach-Object {
    [ordered]@{
        name        = $_.Name
        initialMB   = $_.InitialSize
        maximumMB   = $_.MaximumSize
    }
})
$pagefileUsage = @(Get-CimInstance Win32_PageFileUsage -ErrorAction SilentlyContinue | ForEach-Object {
    [ordered]@{
        name           = $_.Name
        allocatedMB    = $_.AllocatedBaseSize
        currentUsageMB = $_.CurrentUsage
        peakUsageMB    = $_.PeakUsage
    }
})
$memMgmtReg = Get-RegValues 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management'

# Multi-sample CPU per-core, ProcessorInformation, Memory, and dwm
$coreSamples = @{}
$cpuPerfSamples = [System.Collections.Generic.List[double]]::new()
$cpuFreqSamples = [System.Collections.Generic.List[double]]::new()
$availMemSamples = [System.Collections.Generic.List[double]]::new()
$pageReadsSamples = [System.Collections.Generic.List[double]]::new()
$pagesInputSamples = [System.Collections.Generic.List[double]]::new()
$pageFaultsSamples = [System.Collections.Generic.List[double]]::new()
$dwmCpuSamples = [System.Collections.Generic.List[double]]::new()

for ($s = 0; $s -lt $SampleCount; $s++) {
    $procs = Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -ErrorAction SilentlyContinue
    foreach ($p in $procs) {
        if (-not $coreSamples.ContainsKey($p.Name)) {
            $coreSamples[$p.Name] = [System.Collections.Generic.List[double]]::new()
        }
        [void]$coreSamples[$p.Name].Add([double]$p.PercentProcessorTime)
    }

    $pInfo = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'" -ErrorAction SilentlyContinue
    if ($pInfo) {
        [void]$cpuPerfSamples.Add([double]$pInfo.PercentProcessorPerformance)
        [void]$cpuFreqSamples.Add([double]$pInfo.ProcessorFrequency)
    }

    $memPerf = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory -ErrorAction SilentlyContinue
    if ($memPerf) {
        [void]$availMemSamples.Add([double]$memPerf.AvailableMBytes)
        [void]$pageReadsSamples.Add([double]$memPerf.PageReadsPersec)
        [void]$pagesInputSamples.Add([double]$memPerf.PagesInputPersec)
        [void]$pageFaultsSamples.Add([double]$memPerf.PageFaultsPersec)
    }

    $dwmPerf = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Filter "Name='dwm'" -ErrorAction SilentlyContinue
    if ($dwmPerf) {
        $sumDwm = ($dwmPerf | Measure-Object -Property PercentProcessorTime -Sum).Sum
        [void]$dwmCpuSamples.Add([double]$sumDwm)
    }

    if ($s -lt ($SampleCount - 1)) {
        Start-Sleep -Milliseconds $SampleIntervalMs
    }
}

$perCoreStats = [ordered]@{}
$coreNames = $coreSamples.Keys | Sort-Object {
    if ($_ -eq '_Total') { -1 } else { [int]$_ }
}
foreach ($k in $coreNames) {
    $perCoreStats[$k] = Get-Stats -Values ($coreSamples[$k].ToArray())
}

$dwmProcesses = @(Get-CimInstance Win32_Process -Filter "Name='dwm.exe'" -ErrorAction SilentlyContinue | ForEach-Object {
    $gp = Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue
    [ordered]@{
        pid             = $_.ProcessId
        parentPid       = $_.ParentProcessId
        executablePath  = $_.ExecutablePath
        workingSetMB    = [math]::Round($_.WorkingSetSize / 1MB, 2)
        privateMB       = [math]::Round($_.PrivatePageCount / 1MB, 2)
        threadCount     = $_.ThreadCount
        handleCount     = $_.HandleCount
        totalCpuSec     = if ($gp) { [math]::Round($gp.CPU, 2) } else { $null }
    }
})

Write-Host "[2/7] Collecting GPU & Display info..."
$nvidiaCsvRaw = (nvidia-smi --query-gpu=name,driver_version,pstate,temperature.gpu,clocks.gr,clocks.mem,utilization.gpu,utilization.memory,memory.used,memory.total --format=csv 2>&1) -join "`n"
$nvidiaCsvParsed = @()
try {
    $nvidiaCsvParsed = $nvidiaCsvRaw | ConvertFrom-Csv
} catch {}

$nvidiaQRasRaw = (nvidia-smi -q 2>&1) -join "`n"
$nvidiaQKeyLines = @($nvidiaQRasRaw -split "`r?`n" | Where-Object {
    $_ -match '(Driver Version|CUDA Version|Product Name|Display Mode|Display Active|Persistence Mode|Performance State|Temperature|GPU Current Temp|Power Draw|Clocks|Graphics|Memory|Video|Utilization|FB Memory Usage|Used|Free|Total|Link Width|Link Gen|G-SYNC|VRR|PowerMizer)'
})

$videoControllers = @(Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | ForEach-Object {
    [ordered]@{
        name                        = $_.Name
        driverVersion               = $_.DriverVersion
        driverDate                  = if ($_.DriverDate) { $_.DriverDate.ToString('o') } else { $null }
        status                      = $_.Status
        currentHorizontalResolution = $_.CurrentHorizontalResolution
        currentVerticalResolution   = $_.CurrentVerticalResolution
        currentRefreshRate          = $_.CurrentRefreshRate
        minRefreshRate              = $_.MinRefreshRate
        maxRefreshRate              = $_.MaxRefreshRate
        videoModeDescription        = $_.VideoModeDescription
        adapterRAMMB                = if ($_.AdapterRAM) { [math]::Round($_.AdapterRAM / 1MB, 2) } else { $null }
        pnpDeviceID                 = $_.PNPDeviceID
    }
})

$activeDisplays = @()
try {
    $activeDisplays = @([DisplayProbe]::GetDisplays())
} catch {}

$wmiMonitors = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorBasicDisplayParams -ErrorAction SilentlyContinue | ForEach-Object {
    [ordered]@{
        instanceName    = $_.InstanceName
        active          = $_.Active
        maxHSizeCm      = $_.MaxHorizontalImageSize
        maxVSizeCm      = $_.MaxVerticalImageSize
    }
})

$displayClassReg = @()
Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}' -ErrorAction SilentlyContinue |
    Where-Object { $_.PSChildName -match '^\d{4}$' } | ForEach-Object {
        $props = Get-RegValues $_.PSPath
        $interesting = [ordered]@{}
        foreach ($k in $props.values.Keys) {
            if ($k -match '^(DriverDesc|DriverVersion|DriverDate|FeatureScore|EnableMsHybrid|PerfLevelSrc|PowerMizer|RM|VRR|GSync|D3D)') {
                $interesting[$k] = $props.values[$k]
            }
        }
        $displayClassReg += [ordered]@{
            subkey = $_.PSChildName
            values = $interesting
        }
    }

Write-Host "[3/7] Inspecting Registry (READ-ONLY) & comparing with MWR_Problema_e_Solucoes.txt..."
$regGraphicsDrivers = Get-RegValues 'HKLM:\SYSTEM\CurrentControlSet\Control\GraphicsDrivers'
$regDwm             = Get-RegValues 'HKLM:\SOFTWARE\Microsoft\Windows\Dwm'
$regUserGpuPref     = Get-RegValues 'HKCU:\Software\Microsoft\DirectX\UserGpuPreferences'
$regGameConfig      = Get-RegValues 'HKCU:\System\GameConfigStore'
$regGameBar         = Get-RegValues 'HKCU:\Software\Microsoft\GameBar'

$mwrPath = Join-Path $env:USERPROFILE 'Desktop\MWR_Problema_e_Solucoes.txt'
$mwrComparison = [ordered]@{
    noteFileExists = (Test-Path -LiteralPath $mwrPath)
    documentedValues = [ordered]@{
        TdrDelay  = 10
        TdrLevel  = 3
        HwSchMode = 1
    }
    liveValues = [ordered]@{
        TdrDelay        = $regGraphicsDrivers.values['TdrDelay']
        TdrLevel        = $regGraphicsDrivers.values['TdrLevel']
        TdrDdiDelay     = $regGraphicsDrivers.values['TdrDdiDelay']
        HwSchMode       = $regGraphicsDrivers.values['HwSchMode']
        OverlayTestMode = $regDwm.values['OverlayTestMode']
    }
}

Write-Host "[4/7] Querying Event Logs (last 30 days, read-only) & LiveKernelReports..."
$since = (Get-Date).AddDays(-30)

$sysEventsRaw = Get-WinEvent -FilterHashtable @{
    LogName      = 'System'
    StartTime    = $since
    ProviderName = @('nvlddmkm', 'Display', 'WHEA-Logger', 'LiveKernelEvent', 'Microsoft-Windows-WER-SystemErrorReporting')
} -ErrorAction SilentlyContinue

$sysEvents = @($sysEventsRaw | Select-Object -First 200 | ForEach-Object {
    [ordered]@{
        timeCreated = $_.TimeCreated.ToString('o')
        id          = $_.Id
        provider    = $_.ProviderName
        level       = $_.LevelDisplayName
        message     = if ($_.Message) { ($_.Message -replace '\s+', ' ').Trim().Substring(0, [Math]::Min(400, ($_.Message -replace '\s+', ' ').Trim().Length)) } else { '' }
    }
})

$appEventsRaw = @(Get-WinEvent -FilterHashtable @{
    LogName      = 'Application'
    StartTime    = $since
    ProviderName = @('Application Error', 'Application Hang', 'Windows Error Reporting')
} -ErrorAction SilentlyContinue)

$targetExePattern = '(brave\.exe|ChatGPT\.exe|msedgewebview2\.exe|dwm\.exe)'
$appTargetExeEvents = @($appEventsRaw | Where-Object { $_.Message -match $targetExePattern } | ForEach-Object {
    $msgClean = ($_.Message -replace '\s+', ' ').Trim()
    [ordered]@{
        timeCreated = $_.TimeCreated.ToString('o')
        id          = $_.Id
        provider    = $_.ProviderName
        level       = $_.LevelDisplayName
        message     = $msgClean.Substring(0, [Math]::Min(500, $msgClean.Length))
    }
})

$werBuckets = @{}
foreach ($ev in $appEventsRaw) {
    $msg = ($ev.Message -replace '\s+', ' ').Trim()
    $sig = "$($ev.ProviderName)|ID:$($ev.Id)"
    if ($msg -match 'Nome do Evento:\s*([^\s]+)') {
        $evName = $Matches[1]
        $p1 = if ($msg -match 'P1:\s*([^\s]+)') { $Matches[1] } else { '' }
        $sig = "$($ev.ProviderName)|$evName|P1:$p1"
    } elseif ($msg -match 'aplicativo com falha:\s*([^,\s]+)') {
        $sig = "$($ev.ProviderName)|$($Matches[1])"
    }
    if (-not $werBuckets.ContainsKey($sig)) {
        $werBuckets[$sig] = [ordered]@{
            signature = $sig
            count     = 0
            latest    = $ev.TimeCreated.ToString('o')
            earliest  = $ev.TimeCreated.ToString('o')
            sampleMsg = $msg.Substring(0, [Math]::Min(350, $msg.Length))
        }
    }
    $b = $werBuckets[$sig]
    $b.count++
    $ts = $ev.TimeCreated.ToString('o')
    if ($ts -gt $b.latest) { $b.latest = $ts }
    if ($ts -lt $b.earliest) { $b.earliest = $ts }
}
$appTargetEvents = @($werBuckets.Values | Sort-Object -Property { $_['count'] } -Descending)

$appAllSummary = @($appEventsRaw | Group-Object ProviderName | ForEach-Object {
    [ordered]@{ provider = $_.Name; countLast30Days = $_.Count }
})

$lkrDir = 'C:\Windows\LiveKernelReports'
$lkrFiles = @()
$lkrError = $null
if (Test-Path -LiteralPath $lkrDir) {
    try {
        $lkrFiles = @(Get-ChildItem -LiteralPath $lkrDir -Recurse -File -ErrorAction Stop | ForEach-Object {
            [ordered]@{
                fullName      = $_.FullName
                lengthBytes   = $_.Length
                lastWriteTime = $_.LastWriteTime.ToString('o')
            }
        })
    } catch {
        $lkrError = $_.Exception.Message
    }
}

Write-Host "[5/7] Collecting Brave inventory (READ-ONLY, NO cookies/history/tokens)..."
$braveExePaths = @(@(
    "$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe",
    "${env:ProgramFiles(x86)}\BraveSoftware\Brave-Browser\Application\brave.exe",
    "$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\Application\brave.exe"
) | Where-Object { Test-Path -LiteralPath $_ })

$braveVersionInfo = $null
if ($braveExePaths.Count -gt 0) {
    $fvi = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($braveExePaths[0])
    $braveVersionInfo = [ordered]@{
        path           = $braveExePaths[0]
        fileVersion    = $fvi.FileVersion
        productVersion = $fvi.ProductVersion
    }
}

$braveProcs = @(Get-CimInstance Win32_Process -Filter "Name='brave.exe'" -ErrorAction SilentlyContinue | ForEach-Object {
    $cmd = Sanitize-CommandLine $_.CommandLine
    $procType = if ($cmd -match '--type=([^\s"]+)') { $Matches[1] } else { 'browser' }
    $flags = @()
    foreach ($pat in @('--use-angle=[^\s"]+', '--use-gl=[^\s"]+', '--enable-features=[^\s"]+', '--disable-features=[^\s"]+', '--disable-gpu[^\s"]*', '--gpu[^\s"]*', '--ozone-platform[^\s"]*', '--ignore-gpu-blocklist')) {
        $ms = [regex]::Matches($cmd, $pat)
        foreach ($m in $ms) { $flags += $m.Value }
    }
    [ordered]@{
        pid          = $_.ProcessId
        parentPid    = $_.ParentProcessId
        role         = $procType
        workingSetMB = [math]::Round($_.WorkingSetSize / 1MB, 2)
        privateMB    = [math]::Round($_.PrivatePageCount / 1MB, 2)
        gpuFlags     = @($flags | Select-Object -Unique)
        commandLine  = $cmd
    }
})

# Read ONLY hardware_acceleration_mode and browser.enabled_labs_experiments from Local State
$localStatePath = "$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\User Data\Local State"
$braveLocalStateSafe = [ordered]@{
    path                       = $localStatePath
    exists                     = (Test-Path -LiteralPath $localStatePath)
    hardware_acceleration_mode = $null
    enabled_labs_experiments   = @()
}
if ($braveLocalStateSafe.exists) {
    try {
        $lsRaw = Get-Content -LiteralPath $localStatePath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($lsRaw.PSObject.Properties['hardware_acceleration_mode']) {
            $braveLocalStateSafe.hardware_acceleration_mode = $lsRaw.hardware_acceleration_mode
        }
        if ($lsRaw.browser -and $lsRaw.browser.PSObject.Properties['enabled_labs_experiments']) {
            $braveLocalStateSafe.enabled_labs_experiments = @($lsRaw.browser.enabled_labs_experiments)
        }
    } catch {
        $braveLocalStateSafe['error'] = $_.Exception.Message
    }
}

# Read ONLY manifest.json in Extensions folders across Brave profiles
$braveUserData = "$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\User Data"
$braveExtensions = @()
if (Test-Path -LiteralPath $braveUserData) {
    $profileDirs = Get-ChildItem -LiteralPath $braveUserData -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -eq 'Default' -or $_.Name -match '^Profile \d+$' }
    foreach ($pDir in $profileDirs) {
        $extRoot = Join-Path $pDir.FullName 'Extensions'
        if (-not (Test-Path -LiteralPath $extRoot)) { continue }
        $extIds = Get-ChildItem -LiteralPath $extRoot -Directory -ErrorAction SilentlyContinue
        foreach ($extIdDir in $extIds) {
            $verDirs = Get-ChildItem -LiteralPath $extIdDir.FullName -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
            $latestVerDir = $verDirs | Select-Object -First 1
            if (-not $latestVerDir) { continue }
            $manifestPath = Join-Path $latestVerDir.FullName 'manifest.json'
            if (-not (Test-Path -LiteralPath $manifestPath)) { continue }
            try {
                $mf = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
                $resolvedName = Resolve-ManifestName -RawName $mf.name -VersionDir $latestVerDir.FullName
                $csMatches = @()
                if ($mf.content_scripts) {
                    foreach ($cs in $mf.content_scripts) {
                        if ($cs.matches) { $csMatches += @($cs.matches) }
                    }
                }
                $braveExtensions += [ordered]@{
                    profile              = $pDir.Name
                    extensionId          = $extIdDir.Name
                    name                 = $resolvedName
                    version              = $mf.version
                    manifestVersion      = $mf.manifest_version
                    permissions          = if ($mf.permissions) { @($mf.permissions) } else { @() }
                    hostPermissions      = if ($mf.host_permissions) { @($mf.host_permissions) } else { @() }
                    contentScriptMatches = @($csMatches | Select-Object -Unique)
                }
            } catch {
                $braveExtensions += [ordered]@{
                    profile     = $pDir.Name
                    extensionId = $extIdDir.Name
                    error       = $_.Exception.Message
                }
            }
        }
    }
}

Write-Host "[6/7] Collecting ChatGPT Official App & WebView2 inventory..."
$chatgptProcs = @(Get-CimInstance Win32_Process -Filter "Name LIKE 'ChatGPT%' OR Name='msedgewebview2.exe'" -ErrorAction SilentlyContinue | ForEach-Object {
    $cmd = Sanitize-CommandLine $_.CommandLine
    $procType = if ($cmd -match '--type=([^\s"]+)') { $Matches[1] } else { 'main/host' }
    [ordered]@{
        name           = $_.Name
        pid            = $_.ProcessId
        parentPid      = $_.ParentProcessId
        role           = $procType
        executablePath = $_.ExecutablePath
        workingSetMB   = [math]::Round($_.WorkingSetSize / 1MB, 2)
        privateMB      = [math]::Round($_.PrivatePageCount / 1MB, 2)
        commandLine    = $cmd
    }
})

$appxPackages = @(Get-AppxPackage -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '(OpenAI|ChatGPT|Codex|WebView)' } |
    ForEach-Object {
        [ordered]@{
            name            = $_.Name
            packageFullName = $_.PackageFullName
            version         = $_.Version
            architecture    = $_.Architecture
            installLocation = $_.InstallLocation
        }
    })

$webviewRegPaths = @(
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
)
$webviewRegInfo = @($webviewRegPaths | ForEach-Object { Get-RegValues $_ })

$wvExeCandidates = @()
$wvExeCandidates += @($chatgptProcs | Where-Object { $_['name'] -eq 'msedgewebview2.exe' -and $_['executablePath'] } | ForEach-Object { $_['executablePath'] } | Select-Object -Unique)
$wvProgramFiles = Get-ChildItem "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application" -Filter 'msedgewebview2.exe' -Recurse -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }
if ($wvProgramFiles) { $wvExeCandidates += @($wvProgramFiles) }
$wvExeInfo = @($wvExeCandidates | Select-Object -Unique | ForEach-Object {
    if (Test-Path -LiteralPath $_) {
        $fvi = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($_)
        [ordered]@{
            path           = $_
            fileVersion    = $fvi.FileVersion
            productVersion = $fvi.ProductVersion
        }
    }
})

Write-Host "[7/7] Checking HWiNFO64 and Firefox..."
$hwinfoProcs = @(Get-CimInstance Win32_Process -Filter "Name LIKE '%HWiNFO%'" -ErrorAction SilentlyContinue | ForEach-Object {
    [ordered]@{
        name           = $_.Name
        pid            = $_.ProcessId
        executablePath = $_.ExecutablePath
        workingSetMB   = [math]::Round($_.WorkingSetSize / 1MB, 2)
        privateMB      = [math]::Round($_.PrivatePageCount / 1MB, 2)
    }
})

$searchDirs = @("$env:USERPROFILE\Desktop", "$env:USERPROFILE\Documents", "$env:USERPROFILE\Downloads") | Where-Object { Test-Path -LiteralPath $_ }
$hwinfoCsvFiles = @()
foreach ($sd in $searchDirs) {
    $hits = Get-ChildItem -LiteralPath $sd -Filter '*.csv' -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '(hwinfo|sensor|log)' -or $_.LastWriteTime -ge (Get-Date).AddDays(-14) }
    foreach ($h in $hits) {
        $firstLine = ''
        try {
            $firstLine = (Get-Content -LiteralPath $h.FullName -TotalCount 1 -ErrorAction SilentlyContinue)
        } catch {}
        $hwinfoCsvFiles += [ordered]@{
            fullName      = $h.FullName
            lengthBytes   = $h.Length
            lastWriteTime = $h.LastWriteTime.ToString('o')
            headerPreview = if ($firstLine) { $firstLine.Substring(0, [Math]::Min(200, $firstLine.Length)) } else { '' }
        }
    }
}

$firefoxPaths = @(@(
    "$env:ProgramFiles\Mozilla Firefox\firefox.exe",
    "${env:ProgramFiles(x86)}\Mozilla Firefox\firefox.exe",
    "$env:LOCALAPPDATA\Mozilla Firefox\firefox.exe"
) | Where-Object { Test-Path -LiteralPath $_ })

$firefoxAppx = @(Get-AppxPackage -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'Firefox|Mozilla' } | ForEach-Object { $_.PackageFullName })
$firefoxReg = @()
foreach ($uninst in @(
    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
)) {
    $matches = Get-ItemProperty $uninst -ErrorAction SilentlyContinue | Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -match 'Firefox' }
    foreach ($m in $matches) {
        $firefoxReg += [ordered]@{ displayName = $m.DisplayName; displayVersion = $m.DisplayVersion; installLocation = $m.InstallLocation }
    }
}

$audit = [ordered]@{
    generatedAt = (Get-Date).ToString('o')
    osAndCpu = [ordered]@{
        osCaption          = $os.Caption
        osVersion          = $os.Version
        osBuildNumber      = $os.BuildNumber
        osUBR              = $ntVer.values['UBR']
        osDisplayVersion   = $ntVer.values['DisplayVersion']
        lastBootUpTime     = $os.LastBootUpTime.ToString('o')
        cpuName            = $cpu.Name.Trim()
        physicalCores      = $cpu.NumberOfCores
        logicalProcessors  = $cpu.NumberOfLogicalProcessors
        wmiCurrentClockMHz = $cpu.CurrentClockSpeed
        wmiMaxClockMHz     = $cpu.MaxClockSpeed
        powerPlan          = $powerScheme.Trim()
        sampling           = [ordered]@{ sampleCount = $SampleCount; intervalMs = $SampleIntervalMs }
        perCoreCpuPct      = $perCoreStats
        cpuPerformancePct  = Get-Stats -Values ($cpuPerfSamples.ToArray())
        cpuBaseFreqMHz     = Get-Stats -Values ($cpuFreqSamples.ToArray())
        ramTotalVisibleMB  = [math]::Round($os.TotalVisibleMemorySize / 1KB, 2)
        ramFreeAtStartMB   = [math]::Round($os.FreePhysicalMemory / 1KB, 2)
        ramDimms           = $dimms
        availableMBytes    = Get-Stats -Values ($availMemSamples.ToArray())
        pageReadsPerSec    = Get-Stats -Values ($pageReadsSamples.ToArray())
        pagesInputPerSec   = Get-Stats -Values ($pagesInputSamples.ToArray())
        pageFaultsPerSec   = Get-Stats -Values ($pageFaultsSamples.ToArray())
        pagefileSettings   = $pagefileSettings
        pagefileUsage      = $pagefileUsage
        pagingFilesReg     = $memMgmtReg.values['PagingFiles']
        dwmProcesses       = $dwmProcesses
        dwmCpuTotalPct     = Get-Stats -Values ($dwmCpuSamples.ToArray())
    }
    gpuAndDisplay = [ordered]@{
        nvidiaSmiCsvRaw    = $nvidiaCsvRaw
        nvidiaSmiCsvParsed = $nvidiaCsvParsed
        nvidiaSmiQHighlights = $nvidiaQKeyLines
        nvidiaSmiQFull     = $nvidiaQRasRaw
        videoControllers   = $videoControllers
        activeDisplays     = $activeDisplays
        wmiMonitors        = $wmiMonitors
        displayClassReg    = $displayClassReg
    }
    registryReadOnly = [ordered]@{
        graphicsDrivers    = $regGraphicsDrivers
        dwm                = $regDwm
        userGpuPreferences = $regUserGpuPref
        gameConfigStore    = $regGameConfig
        gameBar            = $regGameBar
        mwrComparison      = $mwrComparison
    }
    eventLogs30Days = [ordered]@{
        since                  = $since.ToString('o')
        systemGpuWheaEvents    = $sysEvents
        appTargetExeCrashHangs = $appTargetExeEvents
        appCrashWerSignatures  = $appTargetEvents
        appProviderCounts      = $appAllSummary
        liveKernelReportsDir   = [ordered]@{
            exists = (Test-Path -LiteralPath $lkrDir)
            error  = $lkrError
            files  = $lkrFiles
        }
    }
    braveInventory = [ordered]@{
        version          = $braveVersionInfo
        localState       = $braveLocalStateSafe
        processCount     = $braveProcs.Count
        processes        = $braveProcs
        extensionsCount  = $braveExtensions.Count
        extensions       = $braveExtensions
    }
    chatgptAndWebView2 = [ordered]@{
        processCount     = $chatgptProcs.Count
        processes        = $chatgptProcs
        appxPackages     = $appxPackages
        webview2Registry = $webviewRegInfo
        webview2Binaries = $wvExeInfo
    }
    hwinfoAndFirefox = [ordered]@{
        hwinfoProcesses = $hwinfoProcs
        recentCsvFiles  = $hwinfoCsvFiles
        firefoxInstalled = ($firefoxPaths.Count -gt 0 -or $firefoxAppx.Count -gt 0 -or $firefoxReg.Count -gt 0)
        firefoxPaths     = $firefoxPaths
        firefoxAppx      = $firefoxAppx
        firefoxRegistry  = $firefoxReg
    }
}

$jsonDir = Split-Path -Parent $OutJson
$mdDir   = Split-Path -Parent $OutMd
if (-not (Test-Path -LiteralPath $jsonDir)) { New-Item -ItemType Directory -Path $jsonDir -Force | Out-Null }
if (-not (Test-Path -LiteralPath $mdDir))   { New-Item -ItemType Directory -Path $mdDir -Force | Out-Null }

$audit | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $OutJson -Encoding UTF8

# Build concise Markdown summary
$md = [System.Collections.Generic.List[string]]::new()
$md.Add('# System, GPU, Registry & App Diagnostics Audit')
$md.Add('')
$md.Add("- **Generated**: $($audit.generatedAt)")
$md.Add("- **OS**: $($audit.osAndCpu.osCaption) $($audit.osAndCpu.osDisplayVersion) (Build $($audit.osAndCpu.osBuildNumber).$($audit.osAndCpu.osUBR))")
$md.Add("- **CPU**: $($audit.osAndCpu.cpuName) ($($audit.osAndCpu.physicalCores)C / $($audit.osAndCpu.logicalProcessors)T)")
$md.Add("- **Power Plan**: $($audit.osAndCpu.powerPlan)")
$md.Add('')
$md.Add('## 1. CPU, Memory, Pagefile & DWM Snapshot')
$md.Add('')
$md.Add("- **CPU Total (`_Total`) over $SampleCount samples**: avg $($perCoreStats['_Total'].avg)% (min $($perCoreStats['_Total'].min)%, max $($perCoreStats['_Total'].max)%)")
$md.Add("- **CPU Perf / Base Freq**: avg $($audit.osAndCpu.cpuPerformancePct.avg)% of $($audit.osAndCpu.cpuBaseFreqMHz.avg) MHz (WMI max $($audit.osAndCpu.wmiMaxClockMHz) MHz)")
$md.Add("- **RAM**: $($audit.osAndCpu.ramTotalVisibleMB) MB visible | Available avg $($audit.osAndCpu.availableMBytes.avg) MB (min $($audit.osAndCpu.availableMBytes.min) MB)")
$md.Add("- **Hard Page Faults**: Pages Input/sec avg $($audit.osAndCpu.pagesInputPerSec.avg) (max $($audit.osAndCpu.pagesInputPerSec.max)) | Page Reads/sec avg $($audit.osAndCpu.pageReadsPerSec.avg) | Total Page Faults/sec avg $($audit.osAndCpu.pageFaultsPerSec.avg)")
$pfDesc = ($pagefileUsage | ForEach-Object { "$($_.name): $($_.currentUsageMB)/$($_.allocatedMB) MB (peak $($_.peakUsageMB) MB)" }) -join '; '
$md.Add("- **Pagefile**: $pfDesc (Registry PagingFiles: $($audit.osAndCpu.pagingFilesReg -join ', '))")
foreach ($d in $dwmProcesses) {
    $md.Add("- **dwm.exe (PID $($d.pid))**: WS $($d.workingSetMB) MB, Private $($d.privateMB) MB, Threads $($d.threadCount), Handles $($d.handleCount), Sampled CPU avg $($audit.osAndCpu.dwmCpuTotalPct.avg)% (max $($audit.osAndCpu.dwmCpuTotalPct.max)%)")
}
$md.Add('')
$md.Add('### Per-Core CPU Utilization (%)')
$md.Add('')
$md.Add('| Core | Min (%) | Avg (%) | Max (%) |')
$md.Add('| --- | ---: | ---: | ---: |')
foreach ($k in $coreNames) {
    $st = $perCoreStats[$k]
    $md.Add("| $k | $($st.min) | $($st.avg) | $($st.max) |")
}
$md.Add('')
$md.Add('## 2. GPU & Display')
$md.Add('')
$md.Add('### `nvidia-smi --query-gpu`')
$md.Add('```csv')
$md.Add($nvidiaCsvRaw.Trim())
$md.Add('```')
$md.Add('')
$md.Add('### Active Displays (`EnumDisplaySettings`)')
$md.Add('')
$md.Add('| Device | Adapter | Primary | Resolution | Refresh (Hz) | BPP | Position |')
$md.Add('| --- | --- | --- | --- | ---: | ---: | --- |')
foreach ($disp in $activeDisplays) {
    $md.Add("| $($disp['deviceName']) | $($disp['adapterString']) | $($disp['isPrimary']) | $($disp['width'])x$($disp['height']) | $($disp['refreshHz']) | $($disp['bitsPerPel']) | ($($disp['posX']), $($disp['posY'])) |")
}
$md.Add('')
$md.Add('## 3. Registry (Read-Only) & MWR Comparison')
$md.Add('')
$md.Add('| Key | Value | Observed | MWR Note (`MWR_Problema_e_Solucoes.txt`) |')
$md.Add('| --- | --- | --- | --- |')
$md.Add("| GraphicsDrivers | `TdrDelay` | $($regGraphicsDrivers.values['TdrDelay']) | 10 |")
$md.Add("| GraphicsDrivers | `TdrLevel` | $($regGraphicsDrivers.values['TdrLevel']) | 3 |")
$md.Add("| GraphicsDrivers | `TdrDdiDelay` | $($regGraphicsDrivers.values['TdrDdiDelay']) | (not set in note) |")
$md.Add("| GraphicsDrivers | `HwSchMode` (HAGS) | $($regGraphicsDrivers.values['HwSchMode']) (1=Off, 2=On) | 1 (Disabled) |")
$md.Add("| Dwm | `OverlayTestMode` (MPO) | $($regDwm.values['OverlayTestMode']) | (not mentioned) |")
$md.Add("| DirectX\\UserGpuPreferences | `DirectXUserGlobalSettings` | $($regUserGpuPref.values['DirectXUserGlobalSettings']) | - |")
$md.Add("| GameConfigStore | `GameDVR_Enabled` / `GameDVR_FSEBehaviorMode` | $($regGameConfig.values['GameDVR_Enabled']) / $($regGameConfig.values['GameDVR_FSEBehaviorMode']) | - |")
$md.Add("| GameBar | `AutoGameModeEnabled` | $($regGameBar.values['AutoGameModeEnabled']) | - |")
$md.Add('')
$md.Add('## 4. Event Logs (Last 30 Days) & LiveKernelReports')
$md.Add('')
$md.Add("- **System GPU/Display/WHEA/LKE Events**: $($sysEvents.Count) found")
foreach ($ev in ($sysEvents | Select-Object -First 25)) {
    $md.Add("  - ``$($ev.timeCreated)`` | **$($ev.provider)** ID $($ev.id) ($($ev.level)): $($ev.message)")
}
$md.Add("- **Application Crashes/Hangs mentioning brave/ChatGPT/msedgewebview2/dwm**: $($appTargetExeEvents.Count) found")
foreach ($ev in ($appTargetExeEvents | Select-Object -First 25)) {
    $md.Add("  - ``$($ev.timeCreated)`` | **$($ev.provider)** ID $($ev.id): $($ev.message)")
}
$md.Add("- **Application Error / Hang / WER Signatures (all events, 30 days)**: $($appTargetEvents.Count) distinct signature(s)")
foreach ($sig in $appTargetEvents) {
    $md.Add("  - **$($sig.signature)**: $($sig.count)x ($($sig.earliest) .. $($sig.latest)) — $($sig.sampleMsg)")
}
$md.Add("- **LiveKernelReports files**: $($lkrFiles.Count) file(s)" + $(if ($lkrError) { " (Error: $lkrError)" } else { '' }))
foreach ($f in ($lkrFiles | Select-Object -First 20)) {
    $md.Add("  - ``$($f.fullName)`` ($($f.lengthBytes) bytes, $($f.lastWriteTime))")
}
$md.Add('')
$md.Add('## 5. Brave Inventory (Read-Only)')
$md.Add('')
if ($braveVersionInfo) {
    $md.Add("- **Brave Binary**: ``$($braveVersionInfo.path)`` v$($braveVersionInfo.fileVersion)")
}
$md.Add("- **Local State `hardware_acceleration_mode`**: $($braveLocalStateSafe.hardware_acceleration_mode)")
$md.Add("- **Local State `enabled_labs_experiments`**: $(if ($braveLocalStateSafe.enabled_labs_experiments.Count -gt 0) { $braveLocalStateSafe.enabled_labs_experiments -join ', ' } else { '(none)' })")
$md.Add("- **Running Brave Processes**: $($braveProcs.Count)")
$md.Add('')
$md.Add('| PID | Role | WS (MB) | Private (MB) | GPU / Renderer Flags |')
$md.Add('| ---: | --- | ---: | ---: | --- |')
foreach ($bp in $braveProcs) {
    $fl = if ($bp.gpuFlags.Count -gt 0) { $bp.gpuFlags -join ' ' } else { '-' }
    $md.Add("| $($bp.pid) | $($bp.role) | $($bp.workingSetMB) | $($bp.privateMB) | ``$fl`` |")
}
$md.Add('')
$md.Add("### Brave Installed Extensions ($($braveExtensions.Count))")
$md.Add('')
$md.Add('| Profile | ID | Name | Version | Content Script Host Matches |')
$md.Add('| --- | --- | --- | --- | --- |')
foreach ($ext in $braveExtensions) {
    $cs = if ($ext.contentScriptMatches -and $ext.contentScriptMatches.Count -gt 0) { ($ext.contentScriptMatches -join ', ') } else { '-' }
    $md.Add("| $($ext.profile) | ``$($ext.extensionId)`` | $($ext.name) | $($ext.version) | $cs |")
}
$md.Add('')
$md.Add('## 6. ChatGPT Official App & WebView2 Inventory')
$md.Add('')
$md.Add("- **Appx Packages**: $($appxPackages.Count)")
foreach ($pkg in $appxPackages) {
    $md.Add("  - ``$($pkg.packageFullName)`` (v$($pkg.version), $($pkg.architecture))")
}
$md.Add("- **WebView2 Binaries**:")
foreach ($wb in $wvExeInfo) {
    $md.Add("  - ``$($wb.path)`` v$($wb.fileVersion)")
}
$md.Add("- **Running ChatGPT & WebView2 Processes**: $($chatgptProcs.Count)")
$md.Add('')
$md.Add('| Name | PID | Role | WS (MB) | Private (MB) | Executable |')
$md.Add('| --- | ---: | --- | ---: | ---: | --- |')
foreach ($cp in $chatgptProcs) {
    $md.Add("| $($cp.name) | $($cp.pid) | $($cp.role) | $($cp.workingSetMB) | $($cp.privateMB) | ``$($cp.executablePath)`` |")
}
$md.Add('')
$md.Add('## 7. HWiNFO64 & Firefox')
$md.Add('')
$md.Add("- **HWiNFO64 Running Processes**: $($hwinfoProcs.Count)")
foreach ($hp in $hwinfoProcs) {
    $md.Add("  - $($hp.name) PID $($hp.pid) (WS $($hp.workingSetMB) MB, Private $($hp.privateMB) MB) ``$($hp.executablePath)``")
}
$md.Add("- **Recent CSV Files (Desktop/Documents/Downloads)**: $($hwinfoCsvFiles.Count)")
foreach ($cf in $hwinfoCsvFiles) {
    $md.Add("  - ``$($cf.fullName)`` ($($cf.lengthBytes) bytes, $($cf.lastWriteTime))")
}
$md.Add("- **Firefox Installed**: $($audit.hwinfoAndFirefox.firefoxInstalled)")

$md -join "`n" | Set-Content -LiteralPath $OutMd -Encoding UTF8
Write-Host "Saved $OutJson and $OutMd"
