# Run the whole site on this computer and give it a temporary public HTTPS link
# through a Cloudflare Quick Tunnel, so the owner can open it from his phone.
#
#   Double-click deploy\share_local.bat, or from PowerShell:
#     .\deploy\share_local.ps1
#     .\deploy\share_local.ps1 -Email owner@gmail.com   # only this person can open the link
#
# The first run installs what is missing (Python, cloudflared, the packages),
# prepares the database with demo data and asks you for a dashboard password.
# Close the window or press Enter to stop: the link stops working at once.
param(
    [string[]]$Email = @(),
    [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root 'backend'
$Logs = Join-Path $Backend '.share_local'
New-Item -ItemType Directory -Force -Path $Logs | Out-Null

function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }
function Step($text) { Write-Host "`n>> $text" -ForegroundColor Yellow }
function Refresh-Path {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
function Winget-Install($id) {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
        throw "winget مش موجود على الجهاز. نزّل '$id' بإيدك وشغّل السكريبت تاني."
    }
    winget install -e --id $id --accept-source-agreements --accept-package-agreements --silent | Out-Host
    Refresh-Path
}

# 1. Python ---------------------------------------------------------------
Step 'بتأكد من Python'
$python = $null
foreach ($candidate in @('py', 'python')) {
    $cmd = Get-Command $candidate -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source -notlike '*WindowsApps*') { $python = $cmd.Source; break }
}
if (-not $python) {
    Say 'Python مش متثبت. بثبّته دلوقتي...'
    Winget-Install 'Python.Python.3.12'
    $python = (Get-Command py -ErrorAction SilentlyContinue).Source
    if (-not $python) { throw 'اتثبت Python بس الويندوز لسه مش شايفه. اقفل الشباك ده وشغّل السكريبت تاني.' }
}
$pyArgs = @()
if ((Split-Path -Leaf $python) -eq 'py.exe') { $pyArgs = @('-3') }

# 2. cloudflared ----------------------------------------------------------
Step 'بتأكد من cloudflared'
function Find-Cloudflared {
    $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    foreach ($path in @("${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe", "$env:ProgramFiles\cloudflared\cloudflared.exe")) {
        if (Test-Path $path) { return $path }
    }
    return $null
}
$cloudflared = Find-Cloudflared
if (-not $cloudflared) {
    Say 'cloudflared مش متثبت. بثبّته دلوقتي...'
    Winget-Install 'Cloudflare.cloudflared'
    $cloudflared = Find-Cloudflared
    if (-not $cloudflared) { throw 'اتثبت cloudflared بس مش لاقيه. اقفل الشباك ده وشغّل السكريبت تاني.' }
}

# 3. Packages -------------------------------------------------------------
Set-Location $Backend
$venvPython = Join-Path $Backend '.venv\Scripts\python.exe'
if (-not (Test-Path $venvPython)) {
    Step 'بعمل بيئة Python للموقع (أول مرة بس)'
    & $python @pyArgs -m venv .venv
}
$reqHash = (Get-FileHash requirements.txt).Hash
$reqStamp = Join-Path $Logs 'requirements.sha'
if (-not (Test-Path $reqStamp) -or (Get-Content $reqStamp) -ne $reqHash) {
    Step 'بنزّل مكتبات الموقع'
    & $venvPython -m pip install --upgrade pip -q
    & $venvPython -m pip install -r requirements.txt -q
    if ($LASTEXITCODE -ne 0) { throw 'تنزيل المكتبات فشل. اتأكد إن النت شغال وجرّب تاني.' }
    Set-Content $reqStamp $reqHash
}

# 4. Settings and database ------------------------------------------------
if (-not (Test-Path '.env')) {
    Step 'بعمل ملف الإعدادات .env'
    Copy-Item '.env.example' '.env'
}
& $venvPython manage.py generate_vapid_keys --env .env | Out-Null

Step 'بجهّز قاعدة البيانات'
& $venvPython manage.py migrate --noinput | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'تجهيز قاعدة البيانات فشل.' }

$state = & $venvPython manage.py shell -c "from restaurant.models import Product; from django.contrib.auth import get_user_model as U; print(Product.objects.exists(), U().objects.filter(is_superuser=True).exists())"
$hasMenu, $hasOwner = ($state | Select-Object -Last 1).Split(' ')
if ($hasMenu -ne 'True') {
    Step 'بحط منيو وطلبات تجريبية للعرض'
    & $venvPython manage.py prepare_demo
}
if ($hasOwner -ne 'True') {
    Step 'اعمل حساب صاحب المطعم للوحة التحكم'
    Say 'اكتب اسم دخول وكلمة سر (الإيميل ممكن تسيبه فاضي):'
    & $venvPython manage.py createsuperuser
}

# 5. Start the site -------------------------------------------------------
# Accept the tunnel's address and trust its HTTPS header, for this run only.
$env:ALLOWED_HOSTS = 'localhost,127.0.0.1,[::1],.trycloudflare.com'
$env:CSRF_TRUSTED_ORIGINS = "https://*.trycloudflare.com,http://localhost:$Port,http://127.0.0.1:$Port"
$env:USE_X_FORWARDED_PROTO = '1'

Step 'بشغّل الموقع'
$serverLog = Join-Path $Logs 'server.log'
$server = Start-Process -FilePath $venvPython -ArgumentList @('manage.py', 'runserver', "127.0.0.1:$Port", '--noreload') `
    -WorkingDirectory $Backend -RedirectStandardOutput $serverLog -RedirectStandardError "$serverLog.err" -PassThru -WindowStyle Hidden
$tunnel = $null
try {
    $ready = $false
    for ($i = 0; $i -lt 60 -and -not $ready; $i++) {
        Start-Sleep -Milliseconds 500
        if ($server.HasExited) { throw "الموقع وقف. شوف التفاصيل في $serverLog.err" }
        try { $ready = (Invoke-WebRequest "http://127.0.0.1:$Port/api/settings/" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } catch { }
    }
    if (-not $ready) { throw "الموقع مردّش. شوف التفاصيل في $serverLog.err" }
    Say "الموقع شغال على http://localhost:$Port" 'Green'

    # 6. Tunnel -----------------------------------------------------------
    Step 'بطلّع لينك للموقع من كلاودفلير'
    $tunnelLog = Join-Path $Logs 'tunnel.log'
    Remove-Item $tunnelLog, "$tunnelLog.out" -ErrorAction SilentlyContinue
    $tunnelArgs = @('tunnel', '--no-autoupdate', '--url', "http://127.0.0.1:$Port")
    foreach ($mail in $Email) { $tunnelArgs += @('--allowed-mail', $mail) }
    $tunnel = Start-Process -FilePath $cloudflared -ArgumentList $tunnelArgs -RedirectStandardError $tunnelLog `
        -RedirectStandardOutput "$tunnelLog.out" -PassThru -WindowStyle Hidden
    $url = $null
    for ($i = 0; $i -lt 90 -and -not $url; $i++) {
        Start-Sleep -Milliseconds 500
        if ($tunnel.HasExited) { break }
        $text = Get-Content $tunnelLog -Raw -ErrorAction SilentlyContinue
        if ($text -match 'https://[a-z0-9-]+\.trycloudflare\.com') { $url = $Matches[0] }
    }
    if (-not $url) { throw "اللينك مطلعش. شوف التفاصيل في $tunnelLog" }

    try { Set-Clipboard $url } catch { }
    Write-Host ''
    Write-Host '==============================================================' -ForegroundColor Green
    Write-Host "  اللينك: $url" -ForegroundColor Green
    Write-Host "  لوحة التحكم: $url/dashboard" -ForegroundColor Green
    Write-Host "  شاشة المطبخ: $url/dashboard/kitchen" -ForegroundColor Green
    Write-Host '  (اتنسخ، الصقه في الواتساب)' -ForegroundColor Green
    if ($Email.Count) { Write-Host "  مسموح بس لـ: $($Email -join ', ')" -ForegroundColor Green }
    Write-Host '==============================================================' -ForegroundColor Green
    Say 'اللينك بيشتغل خلال ثواني. سيب الشباك ده مفتوح طول العرض.'
    Start-Process $url
    Read-Host "`nدوس Enter عشان تقفل الموقع واللينك"
}
finally {
    foreach ($process in @($tunnel, $server)) {
        if ($process -and -not $process.HasExited) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
    }
    Say 'اتقفل. اللينك مبقاش شغال.' 'Yellow'
}
