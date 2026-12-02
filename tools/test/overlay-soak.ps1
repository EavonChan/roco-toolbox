<#
.SYNOPSIS
  Overlay soak test for the Android foreground-service decode host (debug only, 2026-12-02).

.DESCRIPTION
  Verifies that the overlay keeps decoding for 10 minutes while the app is in background.
  No game, no login, no real VpnService.

  Steps:
    1. npm run build, copy dist/ into android-shell/app/src/debug/assets/soak-web (debug APK only);
    2. copy a real pcap from src/pcap/__fixtures__ into debug assets/soak-fixtures;
    3. build the debug APK (internal channel + test-only flags, skipping the release manifest check);
    4. install -> allow overlay app-op -> start SoakActivity (headless: copies the fixture,
       sets CaptureState=capturing, grows the file every second, starts NativeDecodeHost and
       binds a real BattleOverlayController);
    5. wait for the page, press HOME, wait N minutes;
    6. pull logcat: assert "host round=" keeps growing and there is no "no ack" / "reload";
       capture start/end screenshots into tmp-soak/.

  Exit codes: 0 pass; 1 assertion failed; 2 no device attached (implementation + build done,
  but no delivery conclusion yet).

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File tools/test/overlay-soak.ps1
  powershell -NoProfile -ExecutionPolicy Bypass -File tools/test/overlay-soak.ps1 -Minutes 10 -Fixture src/pcap/__fixtures__/paged-eggs-capture.pcap
#>
param(
    [int]$Minutes = 10,
    [string]$Fixture = '',
    [int]$GrowKb = 32,
    [string]$Package = 'com.localdatatool.toolbox.internal',
    [string]$Serial = '',
    [string]$OutDir = '',
    [switch]$SkipBuild,
    [switch]$KeepInstalled
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $OutDir) { $OutDir = Join-Path $repo 'tmp-soak' }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$soakAssets = Join-Path $repo 'android-shell\app\src\debug\assets'
$webDest = Join-Path $soakAssets 'soak-web'
$fixtureDest = Join-Path $soakAssets 'soak-fixtures'
$apk = Join-Path $repo 'android-shell\app\build\outputs\apk\debug\app-debug.apk'
$component = "$Package/com.localdatatool.toolbox.debug.SoakActivity"
$service = "$Package/com.localdatatool.toolbox.debug.SoakService"
# 多设备时用 -Serial 指定（例如 -Serial emulator-5554）；不传就让 adb 自己选
$adbPrefix = @()
if ($Serial) { $adbPrefix = @('-s', $Serial.Trim()) }

# Chinese log keywords built from code points: this script must stay pure ASCII so that
# Windows PowerShell 5.1 (ANSI default) and pwsh 7 (UTF-8) parse it the same way.
$NoAckText = [string]([char]0x65E0) + [char]0x56DE + [char]0x6267             # "wu hui zhi"
$RebuildText = [string]([char]0x91CD) + [char]0x5EFA                         # "chong jian"
$LoadedText = [string]([char]0x9875) + [char]0x9762 + [char]0x52A0 + [char]0x8F7D + [char]0x5B8C + [char]0x6210

# adb may not be on PATH: fall back to ANDROID_HOME/platform-tools
$adbExe = $null
$adbCommand = Get-Command adb -ErrorAction SilentlyContinue
if ($adbCommand) {
    $adbExe = $adbCommand.Source
} else {
    $sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { 'D:\dev\android-sdk' }
    foreach ($name in @('adb.exe', 'adb')) {
        $candidate = Join-Path $sdk ("platform-tools\" + $name)
        if (Test-Path $candidate) { $adbExe = $candidate; break }
    }
}

function Resolve-Fixture([string]$explicit) {
    if ($explicit) {
        if (-not (Test-Path $explicit)) { throw "fixture not found: $explicit" }
        return (Resolve-Path $explicit).Path
    }
    $candidates = @(
        (Join-Path $repo 'src\pcap\__fixtures__\paged-eggs-capture.pcap'),
        (Join-Path $repo 'src\pcap\__fixtures__\account-switch-capture.pcap'),
        (Join-Path $repo 'src\pcap\__fixtures__\synthetic-capture.pcap')
    )
    foreach ($candidate in $candidates) {
        if (Test-Path $candidate) { return $candidate }
    }
    $extra = Join-Path $repo ([string]([char]0x8865) + [char]0x5145 + [char]0x6570 + [char]0x636E)  # "bu chong shu ju"
    if (Test-Path $extra) {
        $found = Get-ChildItem -Path $extra -Filter *.pcap -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { return $found.FullName }
    }
    throw 'no pcap fixture: put one under src/pcap/__fixtures__ or pass -Fixture'
}

function Read-U32([byte[]]$bytes, [int]$offset, [bool]$little) {
    if ($little) {
        return [uint32]([uint32]$bytes[$offset] -bor ([uint32]$bytes[$offset + 1] -shl 8) -bor
            ([uint32]$bytes[$offset + 2] -shl 16) -bor ([uint32]$bytes[$offset + 3] -shl 24))
    }
    return [uint32]([uint32]$bytes[$offset + 3] -bor ([uint32]$bytes[$offset + 2] -shl 8) -bor
        ([uint32]$bytes[$offset + 1] -shl 16) -bor ([uint32]$bytes[$offset] -shl 24))
}

<#
  Build a ~1MB fixture from a real capture without breaking record boundaries:
  keep the 24-byte pcap global header once, walk complete records, then repeat that
  record payload until the requested size. The result is still a valid pcap stream.
#>
function Expand-PcapFixture([string]$source, [string]$dest, [long]$targetBytes = 1048576) {
    $bytes = [System.IO.File]::ReadAllBytes($source)
    if ($bytes.Length -lt 24) { throw "pcap too small: $source" }
    # Compare the 4 magic bytes directly: PowerShell 5.1 parses 0xA1B2C3D4 as a negative Int32,
    # so a numeric comparison against UInt32 would never match.
    if ($bytes[0] -eq 0xD4 -and $bytes[1] -eq 0xC3 -and $bytes[2] -eq 0xB2 -and $bytes[3] -eq 0xA1) {
        $little = $true
    } elseif ($bytes[0] -eq 0xA1 -and $bytes[1] -eq 0xB2 -and $bytes[2] -eq 0xC3 -and $bytes[3] -eq 0xD4) {
        $little = $false
    } else {
        throw ("unsupported pcap magic {0:X2}{1:X2}{2:X2}{3:X2} in {4}" -f
            $bytes[0], $bytes[1], $bytes[2], $bytes[3], $source)
    }

    $offset = 24
    $records = 0
    while (($offset + 16) -le $bytes.Length) {
        $incl = [int64](Read-U32 $bytes ($offset + 8) $little)
        if (($offset + 16 + $incl) -gt $bytes.Length) { break }   # stop before a truncated record
        $offset += 16 + [int]$incl
        $records += 1
    }
    $payloadLength = $offset - 24
    if ($payloadLength -le 0 -or $records -eq 0) { throw "no complete pcap records in $source" }
    $header = New-Object byte[] 24
    [Array]::Copy($bytes, 0, $header, 0, 24)
    $payload = New-Object byte[] $payloadLength
    [Array]::Copy($bytes, 24, $payload, 0, $payloadLength)

    $stream = New-Object System.IO.MemoryStream
    try {
        $stream.Write($header, 0, 24)
        while ($stream.Length -lt $targetBytes) { $stream.Write($payload, 0, $payload.Length) }
        [System.IO.File]::WriteAllBytes($dest, $stream.ToArray())
    } finally {
        $stream.Dispose()
    }
    Write-Host ("fixture expanded: {0} -> {1} bytes ({2} records/pass, complete records only)" -f
        $source, (Get-Item $dest).Length, $records)
}

function Invoke-Adb {
    param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Command)
    $all = $script:adbPrefix + $Command
    & $script:adbExe @all
    if ($LASTEXITCODE -ne 0) { throw ("adb " + ($all -join ' ') + " failed (exit $LASTEXITCODE)") }
}

function Capture-Screen([string]$name) {
    $remote = "/sdcard/roco-soak-$name.png"
    $local = Join-Path $OutDir "soak-$name.png"
    & $script:adbExe @($script:adbPrefix + @('shell', 'screencap', '-p', $remote)) | Out-Null
    & $script:adbExe @($script:adbPrefix + @('pull', $remote, $local)) | Out-Null
    & $script:adbExe @($script:adbPrefix + @('shell', 'rm', '-f', $remote)) | Out-Null
    Write-Host "screenshot: $local"
    return $local
}

try {
    # 1) web build + fixture -> debug assets (debug only)
    $fixturePath = Resolve-Fixture $Fixture
    if (-not $SkipBuild) {
        Write-Host '== web build (npm run build) =='
        Push-Location $repo
        try { npm run build } finally { Pop-Location }
        if (-not (Test-Path (Join-Path $repo 'dist\index.html'))) { throw 'npm run build produced no dist/index.html' }
        if (Test-Path $webDest) { Remove-Item -Recurse -Force $webDest }
        New-Item -ItemType Directory -Force -Path $webDest | Out-Null
        Copy-Item -Path (Join-Path $repo 'dist\*') -Destination $webDest -Recurse -Force
    }
    if (-not (Test-Path (Join-Path $webDest 'index.html'))) {
        throw "missing $webDest\index.html: run once without -SkipBuild so it is copied from dist"
    }
    New-Item -ItemType Directory -Force -Path $fixtureDest | Out-Null
    Expand-PcapFixture $fixturePath (Join-Path $fixtureDest 'soak.pcap')
    Write-Host ("fixture source: {0} ({1} bytes)" -f $fixturePath, (Get-Item $fixturePath).Length)

    # 2) debug APK
    Write-Host '== build debug APK (assembleDebug) =='
    # JAVA_HOME may point at an old JDK 8 from another project (and may carry stray spaces)
    $javaHome = if ($env:JAVA_HOME) { $env:JAVA_HOME.Trim() } else { '' }
    if (-not $javaHome -or -not (Test-Path (Join-Path $javaHome 'bin\java.exe'))) {
        $javaHome = 'D:\dev\jdk-17.0.21.1+2'
    }
    if (-not (Test-Path (Join-Path $javaHome 'bin\java.exe'))) {
        throw "JAVA_HOME is invalid: $javaHome (JDK 17 required)"
    }
    $env:JAVA_HOME = $javaHome
    $androidHome = if ($env:ANDROID_HOME) { $env:ANDROID_HOME.Trim() } else { '' }
    if (-not $androidHome -or -not (Test-Path $androidHome)) {
        $androidHome = 'D:\dev\android-sdk'
    }
    $env:ANDROID_HOME = $androidHome
    Push-Location (Join-Path $repo 'android-shell')
    try {
        cmd /c "gradlew.bat :app:assembleDebug -PtestBuild=true -PtestOnlyBuild=true --offline"
        if ($LASTEXITCODE -ne 0) { throw "assembleDebug failed (exit $LASTEXITCODE)" }
    } finally { Pop-Location }
    if (-not (Test-Path $apk)) { throw "APK not found: $apk" }

    # 3) device check: no device -> exit 2, never claim a pass
    if (-not $adbExe) {
        Write-Host 'NO_DEVICE: adb not found (ANDROID_HOME/platform-tools not on PATH). Build is ready; rerun with a device.'
        Write-Host ("APK: {0}" -f $apk)
        exit 2
    }
    $deviceLines = & $adbExe @($adbPrefix + @('devices'))
    $online = @($deviceLines | Where-Object { $_ -match "\tdevice$" })
    if ($Serial) {
        $wanted = [regex]::Escape($Serial.Trim())
        $online = @($online | Where-Object { $_ -match ("^" + $wanted + "\s") })
    }
    if ($online.Count -eq 0) {
        Write-Host 'NO_DEVICE: no online device in `adb devices`. Build is ready; rerun with a device.'
        Write-Host ("APK: {0}" -f $apk)
        exit 2
    }

    # 4) install + permissions + keep screen on
    Write-Host '== install and grant =='
    & $adbExe @($adbPrefix + @('install', '-r', '-t', $apk)) | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'adb install failed' }
    & $adbExe @($adbPrefix + @('shell', 'appops', 'set', $Package, 'SYSTEM_ALERT_WINDOW', 'allow')) | Out-Null
    & $adbExe @($adbPrefix + @('shell', 'pm', 'grant', $Package, 'android.permission.POST_NOTIFICATIONS')) 2>$null | Out-Null
    & $adbExe @($adbPrefix + @('shell', 'settings', 'put', 'system', 'screen_off_timeout', '1800000')) | Out-Null
    & $adbExe @($adbPrefix + @('shell', 'svc', 'power', 'stayon', 'true')) | Out-Null
    & $adbExe @($adbPrefix + @('shell', 'am', 'force-stop', $Package)) | Out-Null
    & $adbExe @($adbPrefix + @('logcat', '-c'))

    # 5) start the replay entry and give it 25s to load the page
    Write-Host '== start soak replay =='
    Invoke-Adb shell am start -n $component --es fixture soak.pcap --ei growKb $GrowKb
    Start-Sleep -Seconds 25
    $shotStart = Capture-Screen 'start'

    # 6) background soak
    Write-Host ("== HOME, background soak {0} minutes ==" -f $Minutes)
    Invoke-Adb shell input keyevent KEYCODE_HOME
    Start-Sleep -Seconds ($Minutes * 60)
    $shotEnd = Capture-Screen 'end'

    # 7) stop + pull logcat
    & $adbExe @($adbPrefix + @('shell', 'am', 'stopservice', '-n', $service)) | Out-Null
    Start-Sleep -Seconds 3
    $logPath = Join-Path $OutDir ("logcat-{0}.txt" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
    & $adbExe @($adbPrefix + @('logcat', '-d', '-s', 'RocoPerf')) | Out-File -FilePath $logPath -Encoding utf8
    & $adbExe @($adbPrefix + @('shell', 'svc', 'power', 'stayon', 'false')) | Out-Null
    if (-not $KeepInstalled) { & $adbExe @($adbPrefix + @('shell', 'am', 'force-stop', $Package)) | Out-Null }

    # 8) assertions
    $text = Get-Content $logPath -Raw
    $roundLines = [regex]::Matches($text, 'host round=(\d+) pushes=(\d+) bytes=(\d+)')
    if ($roundLines.Count -lt 2) {
        Write-Host "FAIL: not enough 'host round' lines in logcat ($($roundLines.Count)). Log: $logPath"
        exit 1
    }
    $first = $roundLines[0]
    $last = $roundLines[$roundLines.Count - 1]
    $firstRound = [int]$first.Groups[1].Value
    $lastRound = [int]$last.Groups[1].Value
    $firstBytes = [int64]$first.Groups[3].Value
    $lastBytes = [int64]$last.Groups[3].Value
    $lastPushes = [int]$last.Groups[2].Value
    $expected = [Math]::Max(20, [int]($Minutes * 60 / 5 * 0.6))
    $grew = ($lastRound - $firstRound) -ge $expected
    $bad = ($text -match $NoAckText) -or ($text -match 'reload') -or ($text -match $RebuildText)
    $loaded = $text -match $LoadedText

    Write-Host ''
    Write-Host '================ soak result ================'
    Write-Host ("package     : {0}" -f $Package)
    Write-Host ("duration    : {0} min in background (HOME)" -f $Minutes)
    Write-Host ("round       : first {0} -> last {1} (+{2}, required +{3})" -f $firstRound, $lastRound, ($lastRound - $firstRound), $expected)
    Write-Host ("bytes       : first {0} -> last {1}" -f $firstBytes, $lastBytes)
    Write-Host ("pushes      : last {0}" -f $lastPushes)
    Write-Host ("page loaded : {0}" -f $loaded)
    Write-Host ("no-ack/rebuild/reload: {0}" -f $bad)
    Write-Host ("log         : {0}" -f $logPath)
    Write-Host ("screenshots : {0} ; {1}" -f $shotStart, $shotEnd)
    Write-Host '============================================='
    if (-not $loaded -or -not $grew -or $bad) {
        Write-Host 'RESULT: FAIL (see log)'
        exit 1
    }
    Write-Host 'RESULT: PASS - host round kept growing in background, no no-ack/reload'
    exit 0
} finally {
    if ($adbExe) {
        try { & $adbExe @($adbPrefix + @('shell', 'svc', 'power', 'stayon', 'false')) 2>$null | Out-Null } catch { }
    }
}
