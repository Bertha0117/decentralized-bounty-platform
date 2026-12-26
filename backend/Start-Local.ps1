[CmdletBinding()]
param(
    [ValidatePattern('^[a-zA-Z0-9.-]+$')][string]$DbHost = '127.0.0.1',
    [ValidateRange(1,65535)][int]$DbPort = 3306,
    [ValidatePattern('^[a-zA-Z0-9_]{1,64}$')][string]$DbName = 'bounty_platform',
    [string]$DbUser,
    [ValidateRange(1,65535)][int]$Port = 8080,
    [switch]$UseBuiltJar
)

$ErrorActionPreference = 'Stop'

function Get-BountyLocalJwtSecret {
    param([string]$KeyPath)
    if (Test-Path -LiteralPath $KeyPath) {
        $protectedKey = Import-Clixml -LiteralPath $KeyPath
        if ($protectedKey -isnot [Security.SecureString]) {
            throw 'JWT key file has an invalid format.'
        }
    } else {
        $parentDirectory = Split-Path -Parent $KeyPath
        New-Item -ItemType Directory -Path $parentDirectory -Force | Out-Null
        $randomBytes = New-Object byte[] 48
        $randomGenerator = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $randomGenerator.GetBytes($randomBytes) } finally { $randomGenerator.Dispose() }
        # Use .NET directly so Windows PowerShell does not need to autoload
        # Microsoft.PowerShell.Security from an incompatible module search path.
        $protectedKey = [Security.SecureString]::new()
        $encodedKey = [Convert]::ToBase64String($randomBytes)
        foreach ($character in $encodedKey.ToCharArray()) { $protectedKey.AppendChar($character) }
        $protectedKey.MakeReadOnly()
        $encodedKey = $null
        $protectedKey | Export-Clixml -LiteralPath $KeyPath
    }
    return ([Net.NetworkCredential]::new('', $protectedKey)).Password
}

if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
    throw 'This script stores the JWT key with Windows user encryption. Use the README configuration on other systems.'
}

if (-not $UseBuiltJar -and -not (Get-Command mvn -ErrorAction SilentlyContinue)) {
    throw 'Maven was not found. Check the Maven installation and PATH.'
}

Write-Host '使用在 Navicat 中能够成功连接 MySQL 的账号。密码只在本机终端输入。'
if ([string]::IsNullOrWhiteSpace($DbUser)) {
    $DbUser = Read-Host 'MySQL 用户名（直接回车使用 root）'
    if ([string]::IsNullOrWhiteSpace($DbUser)) { $DbUser = 'root' }
}
$databasePassword = Read-Host 'MySQL 密码' -AsSecureString

$environmentNames = @('DB_URL','DB_USERNAME','DB_PASSWORD','JWT_SECRET','SERVER_PORT','FRONTEND_ORIGINS')
$previousEnvironment = @{}
foreach ($name in $environmentNames) {
    $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name,'Process')
}

Push-Location $PSScriptRoot
try {
    $env:DB_URL = "jdbc:mysql://${DbHost}:${DbPort}/${DbName}?useUnicode=true&characterEncoding=UTF-8&serverTimezone=UTC"
    $env:DB_USERNAME = $DbUser
    $env:DB_PASSWORD = ([Net.NetworkCredential]::new('', $databasePassword)).Password
    $env:JWT_SECRET = Get-BountyLocalJwtSecret -KeyPath (Join-Path $PSScriptRoot 'data/local-jwt-key.xml')
    $env:SERVER_PORT = [string]$Port
    if ([string]::IsNullOrWhiteSpace($env:FRONTEND_ORIGINS)) { $env:FRONTEND_ORIGINS = 'http://localhost:5173' }
    Write-Host "即将连接 MySQL ${DbHost}:${DbPort}，数据库 ${DbName}。请先在 Navicat 中创建这个空库。"
    Write-Host 'JWT 密钥已在本机准备好，无需复制或发送给前端。首次启动会自动创建项目表。'
    Write-Host '正在启动后端，首次运行可能需要下载依赖。按 Ctrl+C 停止。'
    if ($UseBuiltJar) {
        $jarPath=Join-Path $PSScriptRoot 'target/bounty-backend-0.4.0.jar'
        if (-not (Test-Path -LiteralPath $jarPath)) { throw '请先运行 mvn package 生成启动文件。' }
        & java -jar $jarPath
    } else {
        & mvn spring-boot:run
    }
    if ($LASTEXITCODE -ne 0) { throw '后端未正常启动，请查看上方错误。确认数据库已创建，并检查账号、密码和端口。' }
} finally {
    foreach ($name in $environmentNames) {
        [Environment]::SetEnvironmentVariable($name,$previousEnvironment[$name],'Process')
    }
    Pop-Location
}
