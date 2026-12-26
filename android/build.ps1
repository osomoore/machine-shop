# Builds the signed app: android\out\MachineShop.apk. With -Install it also goes onto a device: .\android\build.ps1 -Install -Device 192.168.1.50:5555
param([switch]$Install, [string]$Device)
$ErrorActionPreference = 'Stop'
$dev = Join-Path $env:USERPROFILE 'AndroidDev'
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = Join-Path $dev 'jdk17' }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $dev 'sdk' }
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
Set-Content -Path (Join-Path $PSScriptRoot 'local.properties') -Value "sdk.dir=$($env:ANDROID_HOME -replace '\\', '/')" -Encoding ascii

# The signing key is made once and stays outside the repository. Without it an installed app can only be updated by removing it first.
$store = Join-Path $dev 'machineshop-release.jks'
$props = Join-Path $dev 'machineshop-keystore.properties'
if (-not (Test-Path $props)) {
    if (Test-Path $store) { throw "$store is there but $props is missing" }
    $bytes = New-Object byte[] 18
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $pw = [Convert]::ToBase64String($bytes) -replace '[^A-Za-z0-9]', 'x'
    & "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -keystore $store -alias machineshop -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Machine Shop' -storepass $pw -keypass $pw
    if ($LASTEXITCODE -ne 0) { throw 'keytool failed' }
    Set-Content -Path $props -Encoding ascii -Value @("storeFile=$($store -replace '\\', '/')", "storePassword=$pw", 'keyAlias=machineshop', "keyPassword=$pw")
    Write-Host "Made the signing key $store. Back it up together with $props."
}

$ErrorActionPreference = 'Continue'   # Gradle prints notes to stderr
Push-Location $PSScriptRoot
& .\gradlew.bat assembleRelease
$code = $LASTEXITCODE
Pop-Location
if ($code -ne 0) { throw 'gradle build failed' }
New-Item -ItemType Directory -Force (Join-Path $PSScriptRoot 'out') | Out-Null
$apk = Join-Path $PSScriptRoot 'out\MachineShop.apk'
Copy-Item (Join-Path $PSScriptRoot 'app\build\outputs\apk\release\app-release.apk') $apk -Force
Write-Host "App: $apk"
if ($Install) {
    $adb = Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe'
    if ($Device) { & $adb connect $Device; & $adb -s $Device install -r $apk } else { & $adb install -r $apk }
    if ($LASTEXITCODE -ne 0) { throw 'install failed; is the device connected? (adb devices)' }
}
