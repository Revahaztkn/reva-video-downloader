$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Receive-Asset($Repo, $Release, $Name, $Target) {
    $details = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/$Release" -TimeoutSec 30 -Headers @{'User-Agent'='Reva-Video-Setup'}
    $asset = $details.assets | Where-Object name -Like $Name | Select-Object -First 1
    if (!$asset -or $asset.digest -notmatch '^sha256:([a-f0-9]{64})$') {
        throw "Dosyanın SHA-256 özeti bulunamadı: $Name"
    }
    $expected = $Matches[1]
    Write-Host "İndiriliyor $($asset.name)"
    Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $Target -UseBasicParsing -TimeoutSec 900
    if ((Get-FileHash -LiteralPath $Target -Algorithm SHA256).Hash -ne $expected) {
        throw "Dosya doğrulanamadı: $Name"
    }
}

# The FFmpeg builds are replaced daily and an address can be missing meanwhile, so try a second one.
function Receive-FFmpeg($Platform, $Target) {
    try {
        Receive-Asset 'yt-dlp/FFmpeg-Builds' 'tags/latest' "ffmpeg-master-latest-$Platform-gpl.zip" $Target
    } catch {
        Write-Host 'FFmpeg ilk adresten indirilemedi, ikinci adres deneniyor.'
        Receive-Asset 'FFmpeg-Builds/FFmpeg-Builds' 'latest' "ffmpeg-N-*-$Platform-gpl.zip" $Target
    }
}

try {
    $arch = $env:PROCESSOR_ARCHITEW6432
    if (!$arch) { $arch = $env:PROCESSOR_ARCHITECTURE }
    if ($arch -notin @('AMD64', 'ARM64')) { throw 'Windows x64 veya ARM64 gerekli.' }
    $arm = $arch -eq 'ARM64'
    $root = Join-Path $env:LOCALAPPDATA 'YesilVideo'
    $null = New-Item -ItemType Directory -Path $root -Force
    $stage = Join-Path $root ([guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Path $stage
    try {
        $yt = if ($arm) { 'yt-dlp_arm64.exe' } else { 'yt-dlp.exe' }
        $deno = if ($arm) { 'deno-aarch64-pc-windows-msvc.zip' } else { 'deno-x86_64-pc-windows-msvc.zip' }
        $ff = if ($arm) { 'winarm64' } else { 'win64' }
        Receive-Asset 'yt-dlp/yt-dlp' 'latest' $yt "$stage\yt-dlp.exe"
        # An earlier setup already checked these large files. Only yt-dlp has to be new every time.
        $tools = @('deno.exe', 'ffmpeg.exe', 'ffprobe.exe')
        $previous = Get-ChildItem $root -Directory -Filter 'bin-*' | Sort-Object Name -Descending | Where-Object {
            $folder = $_.FullName
            !($tools | Where-Object { !(Test-Path -LiteralPath "$folder\$_") })
        } | Select-Object -First 1
        if ($previous) {
            Write-Host 'Deno ve FFmpeg önceki kurulumdan alınıyor.'
            $files = $tools | ForEach-Object { "$($previous.FullName)\$_" }
        } else {
            Receive-Asset 'denoland/deno' 'latest' $deno "$stage\deno.zip"
            Write-Host 'Sıradaki dosya yaklaşık 200 MB. Birkaç dakika sürebilir, pencereyi kapatma.'
            Receive-FFmpeg $ff "$stage\ffmpeg.zip"
            Write-Host 'Dosyalar açılıyor...'
            Expand-Archive -LiteralPath "$stage\deno.zip" -DestinationPath "$stage\deno"
            Expand-Archive -LiteralPath "$stage\ffmpeg.zip" -DestinationPath "$stage\ffmpeg"
            $files = foreach ($tool in $tools) {
                $found = Get-ChildItem "$stage\deno", "$stage\ffmpeg" -Filter $tool -Recurse | Select-Object -First 1
                if (!$found) { throw "İndirilen arşivlerde $tool bulunamadı." }
                $found.FullName
            }
        }
        $bin = Join-Path $root ('bin-' + [DateTime]::UtcNow.ToString('yyyyMMddHHmmssfff'))
        $null = New-Item -ItemType Directory -Path $bin
        Copy-Item -LiteralPath (@("$stage\yt-dlp.exe", "$PSScriptRoot\Downloader.exe") + $files) -Destination $bin
        $hostName = 'com.yesilvideo.downloader'
        $manifest = Join-Path $bin 'native-host.json'
        $data = @{
            name = $hostName
            description = 'Reva Video Downloader for Windows'
            path = (Join-Path $bin 'Downloader.exe')
            type = 'stdio'
            allowed_origins = @('chrome-extension://aodlcpjlojlfbkilmegjejjjknkdokbo/')
        } | ConvertTo-Json -Compress
        [IO.File]::WriteAllText($manifest, $data, [Text.UTF8Encoding]::new($false))
        foreach ($view in @([Microsoft.Win32.RegistryView]::Registry32, [Microsoft.Win32.RegistryView]::Registry64)) {
            $registry = [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser, $view)
            try {
                foreach ($browser in @('BraveSoftware\Brave-Browser', 'Google\Chrome', 'Microsoft\Edge')) {
                    $key = $registry.CreateSubKey("Software\$browser\NativeMessagingHosts\$hostName")
                    try { $key.SetValue('', $manifest) }
                    finally { $key.Dispose() }
                }
            } finally {
                $registry.Dispose()
            }
        }
    } finally {
        Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
    }
    Write-Host 'Yardımcı kuruldu. Şimdi Brave, Chrome veya Edge üzerinden eklenti klasörünü yükle.'
    exit 0
} catch {
    Write-Host ("Kurulum başarısız: " + $_.Exception.Message) -ForegroundColor Red
    exit 1
}

