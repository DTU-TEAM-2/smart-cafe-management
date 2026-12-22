param(
    [string]$EnvFile = 'backend/.env',
    [switch]$NoBrowser,
    [switch]$Stop,
    [switch]$KeepAlive
)

$ErrorActionPreference = 'Stop'
$taskRoot = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$taskRootPrefix = $taskRoot.TrimEnd('\') + '\'
$taskBackendScript = Join-Path $taskRoot 'start-be.ps1'
$taskFirebaseScript = Join-Path $taskRoot 'backend\firebase-emulator\node_modules\firebase-tools\lib\bin\firebase.js'
$taskEnv = if ([IO.Path]::IsPathRooted($EnvFile)) { $EnvFile } else { Join-Path $taskRoot $EnvFile }
$taskChildren = @()

function Stop-ProcessTree([int[]]$RootIds) {
    if (-not $RootIds -or $RootIds.Count -eq 0) { return @() }
    $taskSnapshot = Get-CimInstance Win32_Process
    $taskProcessIds = @($RootIds | Where-Object { $_ -ne $PID })
    do {
        $taskNext = @($taskSnapshot | Where-Object { $_.ParentProcessId -in $taskProcessIds -and $_.ProcessId -notin $taskProcessIds -and $_.ProcessId -ne $PID } | ForEach-Object ProcessId)
        $taskProcessIds += $taskNext
    } while ($taskNext.Count -gt 0)
    $taskTargetIds = @($taskProcessIds | Sort-Object -Descending -Unique)
    foreach ($taskId in $taskTargetIds) {
        Stop-Process -Id $taskId -Force -ErrorAction SilentlyContinue
    }
    return $taskTargetIds
}

function Test-CafeRepoProcess($Process) {
    if ($Process.ProcessId -eq $PID) { return $false }
    $taskCommand = ([string]$Process.CommandLine).Replace('/', '\')
    if ($Process.Name -eq 'java.exe' -and $taskCommand.Contains('vn.codegym.smartcafe.SmartCafeApplication')) {
        foreach ($taskMatch in [regex]::Matches([string]$Process.CommandLine, '(?:"@([^"]+)"|@"([^"]+)"|@([^\s"]+))')) {
            $taskArgumentFile = @($taskMatch.Groups[1].Value, $taskMatch.Groups[2].Value, $taskMatch.Groups[3].Value) | Where-Object { $_ } | Select-Object -First 1
            if ([IO.Path]::GetFileName($taskArgumentFile) -like 'spring-boot-*.argfile' -and (Test-Path -LiteralPath $taskArgumentFile -PathType Leaf)) {
                $taskCommand += ' ' + [IO.File]::ReadAllText($taskArgumentFile).Replace('\\', '\').Replace('/', '\')
            }
        }
    }
    if ($taskCommand.IndexOf($taskRootPrefix, [StringComparison]::OrdinalIgnoreCase) -lt 0) {
        return $false
    }
    switch -Wildcard ($Process.Name) {
        'java.exe' {
            return $taskCommand.Contains('vn.codegym.smartcafe.SmartCafeApplication') -or
                $taskCommand.Contains('spring-boot:run') -or
                $taskCommand.Contains('storage-rules') -or
                $taskCommand.Contains('firebase-emulator')
        }
        'node.exe' {
            return $taskCommand.IndexOf('vite\bin\vite.js', [StringComparison]::OrdinalIgnoreCase) -ge 0 -or
                $taskCommand.IndexOf('firebase-tools\lib\bin\firebase.js', [StringComparison]::OrdinalIgnoreCase) -ge 0
        }
        'powershell.exe' {
            return $taskCommand.IndexOf($taskBackendScript, [StringComparison]::OrdinalIgnoreCase) -ge 0
        }
        'pwsh.exe' {
            return $taskCommand.IndexOf($taskBackendScript, [StringComparison]::OrdinalIgnoreCase) -ge 0
        }
    }
    return $false
}

function Stop-CafeRepoProcesses {
    $taskMatches = @(Get-CimInstance Win32_Process | Where-Object { Test-CafeRepoProcess $_ })
    if ($taskMatches.Count -eq 0) { return 0 }
    $taskKilledIds = @(Stop-ProcessTree -RootIds @($taskMatches | ForEach-Object ProcessId))
    $taskDeadline = (Get-Date).AddSeconds(5)
    do {
        $taskAliveIds = @($taskKilledIds | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
        $taskRemaining = @(Get-CimInstance Win32_Process | Where-Object { Test-CafeRepoProcess $_ })
        if ($taskAliveIds.Count -eq 0 -and $taskRemaining.Count -eq 0) { break }
        if ($taskRemaining.Count -gt 0) {
            $taskKilledIds = @($taskKilledIds + (Stop-ProcessTree -RootIds @($taskRemaining | ForEach-Object ProcessId)) | Select-Object -Unique)
        }
        Start-Sleep -Milliseconds 250
    } while ((Get-Date) -lt $taskDeadline)
    $taskAliveIds = @($taskKilledIds | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
    $taskRemaining = @(Get-CimInstance Win32_Process | Where-Object { Test-CafeRepoProcess $_ })
    if ($taskAliveIds.Count -gt 0 -or $taskRemaining.Count -gt 0) {
        throw 'Some Smart Cafe processes are still running. Run stop.bat again.'
    }
    return $taskMatches.Count
}

function Find-RunningFrontendPort {
    $taskViteProcs = @(Get-CimInstance Win32_Process | Where-Object {
        $_.Name -eq 'node.exe' -and
        ([string]$_.CommandLine).Replace('/', '\').IndexOf($taskRootPrefix, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
        ([string]$_.CommandLine).Replace('/', '\').IndexOf('vite\bin\vite.js', [StringComparison]::OrdinalIgnoreCase) -ge 0
    })
    if ($taskViteProcs.Count -eq 0) { return $null }
    $taskVitePids = @($taskViteProcs | ForEach-Object ProcessId)
    for ($p = 5173; $p -le 5193; $p++) {
        $conn = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -in $taskVitePids }
        if ($conn) { return $p }
    }
    return $null
}

try {
    if ($Stop) {
        $taskStoppedCount = Stop-CafeRepoProcesses
        if ($taskStoppedCount -eq 0) {
            Write-Host 'Smart Cafe is already stopped.'
        } else {
            Write-Host "Stopped $taskStoppedCount Smart Cafe process(es)."
        }
        exit 0
    }

    if (-not (Test-Path -LiteralPath $taskEnv -PathType Leaf)) {
        throw 'Configure backend/.env first, or pass -EnvFile with your configured environment file.'
    }
    foreach ($taskCommand in @('java', 'node', 'npm.cmd')) {
        Get-Command $taskCommand -ErrorAction Stop | Out-Null
    }

    # Check MySQL availability (warn early if port 3306 is not listening)
    if (-not (Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue)) {
        Write-Host 'Warning: MySQL does not appear to be listening on port 3306. Backend startup may fail if DB_URL points to local MySQL.' -ForegroundColor Yellow
    }

    # Only inspect startup settings. Credentials remain with start-be.ps1.
    $taskSettings = @{}
    foreach ($taskLine in Get-Content -LiteralPath $taskEnv -Encoding UTF8) {
        if ($taskLine -match '^\s*(SERVER_PORT|SPRING_PROFILES_ACTIVE)\s*=(.*)$') {
            $taskSettings[$Matches[1]] = $Matches[2].Trim().Trim('"', "'")
        }
    }
    $taskPort = if ($env:SERVER_PORT) { $env:SERVER_PORT } elseif ($taskSettings.SERVER_PORT) { $taskSettings.SERVER_PORT } else { '8080' }
    if ($taskPort -notmatch '^\d+$' -or [int]$taskPort -lt 1 -or [int]$taskPort -gt 65535) {
        throw 'SERVER_PORT must be a valid TCP port (1-65535).'
    }
    $taskProfile = if ($env:SPRING_PROFILES_ACTIVE) { $env:SPRING_PROFILES_ACTIVE } else { $taskSettings.SPRING_PROFILES_ACTIVE }
    $taskEmulator = ($taskProfile -split ',').Trim() -contains 'firebase-emulator'

    # If Smart Cafe is already healthy and running, simply open the browser for demo convenience.
    $taskExistingFrontendPort = Find-RunningFrontendPort
    if ($taskExistingFrontendPort) {
        try {
            $taskHealth = Invoke-RestMethod -Uri "http://127.0.0.1:$taskPort/actuator/health" -TimeoutSec 2
            if ($taskHealth.status -eq 'UP') {
                $taskUrl = "http://127.0.0.1:$taskExistingFrontendPort/"
                Write-Host "Smart Cafe is already running!" -ForegroundColor Green
                Write-Host "Website: $taskUrl | Backend: http://127.0.0.1:$taskPort"
                if (-not $NoBrowser) {
                    Start-Process $taskUrl
                }
                exit 0
            }
        } catch { }
    }

    $taskFrontendPort = 5173
    while ($taskFrontendPort -eq [int]$taskPort -or (Get-NetTCPConnection -LocalPort $taskFrontendPort -State Listen -ErrorAction SilentlyContinue)) {
        $taskFrontendPort++
        if ($taskFrontendPort -gt 5193) { throw 'No frontend port available between 5173 and 5193.' }
    }

    $taskPorts = @([int]$taskPort)
    $taskStoragePort = $null
    if ($taskEmulator) {
        $taskConfig = Get-Content -Raw -LiteralPath (Join-Path $taskRoot 'backend/firebase-emulator/firebase.json') | ConvertFrom-Json
        $taskStoragePort = [int]$taskConfig.emulators.storage.port
        $taskPorts += @($taskStoragePort, [int]$taskConfig.emulators.hub.port, [int]$taskConfig.emulators.logging.port)
    }
    foreach ($taskListenPort in $taskPorts) {
        if (Get-NetTCPConnection -LocalPort $taskListenPort -State Listen -ErrorAction SilentlyContinue) {
            throw "Port $taskListenPort is already in use. Stop the running instance (double-click stop.bat), then run start.bat again."
        }
    }

    $taskFrontend = Join-Path $taskRoot 'frontend'
    $taskStorage = Join-Path $taskRoot 'backend/firebase-emulator'
    $taskInstall = @()
    if (-not (Test-Path -LiteralPath (Join-Path $taskFrontend 'node_modules/.bin/vite.cmd'))) { $taskInstall += $taskFrontend }
    if ($taskEmulator -and -not (Test-Path -LiteralPath $taskFirebaseScript)) { $taskInstall += $taskStorage }
    foreach ($taskDirectory in $taskInstall) {
        Write-Host "Installing dependencies in $taskDirectory..."
        Push-Location -LiteralPath $taskDirectory
        try {
            & npm.cmd ci
            if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed in $taskDirectory." }
        } finally { Pop-Location }
    }

    $taskLogs = Join-Path $taskRoot '.cache\run'
    New-Item -ItemType Directory -Force -Path $taskLogs | Out-Null

    Write-Host "Starting Smart Cafe from $taskRoot ..." -ForegroundColor Cyan

    $taskStorageProcess = $null
    if ($taskEmulator) {
        $taskStorageProcess = Start-Process -FilePath 'cmd.exe' -ArgumentList '/d /c npm.cmd start' -WorkingDirectory $taskStorage -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $taskLogs 'storage.log') -RedirectStandardError (Join-Path $taskLogs 'storage-error.log') -PassThru
        $taskChildren += $taskStorageProcess
    }

    $taskBackendArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
        ('"' + $taskBackendScript + '"'), '-EnvFile', ('"' + $taskEnv + '"'))
    $taskBackendProcess = Start-Process -FilePath 'powershell.exe' -ArgumentList $taskBackendArgs `
        -WorkingDirectory $taskRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $taskLogs 'backend.log') `
        -RedirectStandardError (Join-Path $taskLogs 'backend-error.log') -PassThru
    $taskChildren += $taskBackendProcess

    Write-Host "Waiting for Backend (port $taskPort)..."
    $taskReady = $false
    for ($taskAttempt = 0; $taskAttempt -lt 120; $taskAttempt++) {
        if ($taskBackendProcess.HasExited -or ($taskStorageProcess -and $taskStorageProcess.HasExited)) { break }
        try {
            $taskHealth = Invoke-RestMethod -Uri "http://127.0.0.1:$taskPort/actuator/health" -TimeoutSec 2
            $taskStorageOk = (-not $taskEmulator) -or @(Get-NetTCPConnection -LocalPort $taskStoragePort -State Listen -ErrorAction SilentlyContinue).Count -gt 0
            if ($taskHealth.status -eq 'UP' -and $taskStorageOk) { $taskReady = $true; break }
        } catch { }
        if ($taskAttempt -gt 0 -and ($taskAttempt % 10 -eq 0)) {
            Write-Host "  still starting backend (${taskAttempt}s)..."
        }
        Start-Sleep -Seconds 1
    }
    if (-not $taskReady) {
        throw "Backend did not become healthy. See $taskLogs\backend.log and backend-error.log."
    }
    Write-Host "Backend is UP (http://127.0.0.1:$taskPort)" -ForegroundColor Green

    $taskPreviousProxy = $env:VITE_API_PROXY_TARGET
    $taskFrontendProcess = $null
    try {
        $env:VITE_API_PROXY_TARGET = "http://127.0.0.1:$taskPort"
        $taskFrontendArgs = "/d /c npm.cmd run dev -- --host 127.0.0.1 --port $taskFrontendPort --strictPort"
        $taskFrontendProcess = Start-Process -FilePath 'cmd.exe' -ArgumentList $taskFrontendArgs `
            -WorkingDirectory $taskFrontend -WindowStyle Hidden -RedirectStandardOutput (Join-Path $taskLogs 'frontend.log') `
            -RedirectStandardError (Join-Path $taskLogs 'frontend-error.log') -PassThru
        $taskChildren += $taskFrontendProcess
    } finally { $env:VITE_API_PROXY_TARGET = $taskPreviousProxy }

    Write-Host "Waiting for Frontend (port $taskFrontendPort)..."
    $taskFrontendReady = $false
    for ($taskAttempt = 0; $taskAttempt -lt 45; $taskAttempt++) {
        if ($taskFrontendProcess.HasExited -or $taskBackendProcess.HasExited -or ($taskStorageProcess -and $taskStorageProcess.HasExited)) { break }
        try {
            if ((Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$taskFrontendPort/" -TimeoutSec 2).StatusCode -eq 200) {
                $taskFrontendReady = $true
                break
            }
        } catch { }
        Start-Sleep -Seconds 1
    }
    if (-not $taskFrontendReady) {
        throw "Frontend did not become ready. See $taskLogs\frontend.log and frontend-error.log."
    }

    $taskUrl = "http://127.0.0.1:$taskFrontendPort/"
    Write-Host ""
    Write-Host "==============================================" -ForegroundColor Green
    Write-Host " Smart Cafe is READY for demo!" -ForegroundColor Green
    Write-Host " Website : $taskUrl" -ForegroundColor White
    Write-Host " Backend : http://127.0.0.1:$taskPort" -ForegroundColor White
    Write-Host " Logs    : $taskLogs" -ForegroundColor Gray
    Write-Host " Stop    : Double-click stop.bat" -ForegroundColor Yellow
    Write-Host "==============================================" -ForegroundColor Green

    if (-not $NoBrowser) {
        Start-Process $taskUrl
    }

    if ($KeepAlive) {
        while (-not $taskBackendProcess.HasExited -and -not $taskFrontendProcess.HasExited) {
            Start-Sleep -Seconds 2
        }
    }
} catch {
    $taskChildIds = @($taskChildren | Where-Object { -not $_.HasExited } | ForEach-Object Id)
    $null = Stop-ProcessTree -RootIds $taskChildIds
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
