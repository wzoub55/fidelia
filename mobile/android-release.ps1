# Run from the Windows account that owns the Rudia upload key.
param([switch]$CreateKey)
$ErrorActionPreference = 'Stop'
$signingDir = Join-Path $env:LOCALAPPDATA 'YUKY\Rudia\signing'
$store = Join-Path $signingDir 'rudia-upload.p12'
$credential = Join-Path $signingDir 'password.dpapi'
$env:JAVA_HOME = if (Test-Path 'C:\Program Files\Android\Android Studio\jbr') { 'C:\Program Files\Android\Android Studio\jbr' } else { $env:JAVA_HOME }
$env:ANDROID_HOME = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
if ($CreateKey -and !(Test-Path $store) -and !(Test-Path $credential)) {
    New-Item -ItemType Directory -Force $signingDir | Out-Null
    $bytes = New-Object byte[] 36
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $secure = ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force
    ConvertFrom-SecureString $secure | Set-Content -LiteralPath $credential -NoNewline
    $env:RUDIA_UPLOAD_PASSWORD = [Net.NetworkCredential]::new('', $secure).Password
    try {
        & (Join-Path $env:JAVA_HOME 'bin/keytool.exe') -genkeypair -storetype PKCS12 -alias rudia-upload -keyalg RSA -keysize 4096 -validity 10000 -dname 'CN=Rudia Upload, O=YUKY, C=FR' -keystore $store -storepass:env RUDIA_UPLOAD_PASSWORD
        if ($LASTEXITCODE -ne 0) { throw 'Échec de création de la clé.' }
    } finally { Remove-Item Env:RUDIA_UPLOAD_PASSWORD -ErrorAction SilentlyContinue }
}
if (!(Test-Path $store) -or !(Test-Path $credential)) { throw 'Clé et/ou mot de passe protégé absents.' }
$env:RUDIA_UPLOAD_STORE = $store
$env:RUDIA_UPLOAD_PASSWORD = [Net.NetworkCredential]::new('', (ConvertTo-SecureString (Get-Content -Raw -LiteralPath $credential))).Password
Push-Location (Join-Path $PSScriptRoot 'android')
try {
    & .\gradlew.bat :app:assembleRelease :app:bundleRelease --no-daemon --console=plain
    if ($LASTEXITCODE -ne 0) { throw 'Échec du build Android.' }
    $out = Join-Path $PSScriptRoot 'artifacts\android'
    New-Item -ItemType Directory -Force $out | Out-Null
    Copy-Item -LiteralPath 'app/build/outputs/apk/release/app-release.apk' -Destination (Join-Path $out 'Rudia-1.0.apk')
    Copy-Item -LiteralPath 'app/build/outputs/bundle/release/app-release.aab' -Destination (Join-Path $out 'Rudia-1.0.aab')
} finally {
    Pop-Location
    Remove-Item Env:RUDIA_UPLOAD_PASSWORD,Env:RUDIA_UPLOAD_STORE -ErrorAction SilentlyContinue
}
