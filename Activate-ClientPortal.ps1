param([string]$SupabaseCli = (Join-Path $PSScriptRoot '..\supabase-cli\supabase.exe'))
$ErrorActionPreference = 'Stop'
$projectRef = 'zudrespwkbgevcanbrap'
$secretFolder = Join-Path $env:LOCALAPPDATA 'softwaresoft\DeviceDesk'
$protectedKey = Join-Path $secretFolder 'portal-key.dpapi'
if (!(Test-Path -LiteralPath $SupabaseCli)) { throw 'Supabase CLI was not found. Install the official Supabase CLI and pass its executable with -SupabaseCli.' }
function Invoke-SupabaseCommand {
  param([string[]]$Arguments)
  & $SupabaseCli @Arguments
  if ($LASTEXITCODE -ne 0) { throw "Supabase command failed with exit code $LASTEXITCODE. Setup stopped." }
}
Push-Location $PSScriptRoot
try {
  Write-Host 'Sign in to the Supabase account that owns softwaresoft inc Device Desk.'
  Invoke-SupabaseCommand -Arguments @('login','--agent','no')
  Write-Host "Preparing the private database in project $projectRef."
  Invoke-SupabaseCommand -Arguments @('db','push',"--remote=$projectRef",'--skip-vault','--yes')
  New-Item -ItemType Directory -Path $secretFolder -Force | Out-Null
  if (Test-Path -LiteralPath $protectedKey) {
    $secureKey = Get-Content -LiteralPath $protectedKey -Raw | ConvertTo-SecureString
  } else {
    $random = [byte[]]::new(32)
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $generator.GetBytes($random) } finally { $generator.Dispose() }
    $secureKey = ConvertTo-SecureString ([Convert]::ToBase64String($random)) -AsPlainText -Force
    $secureKey | ConvertFrom-SecureString | Set-Content -LiteralPath $protectedKey
    [Array]::Clear($random, 0, $random.Length)
  }
  $keyText = [System.Net.NetworkCredential]::new('', $secureKey).Password
  $tempFile = Join-Path $secretFolder ([guid]::NewGuid().ToString() + '.env')
  try {
    [System.IO.File]::WriteAllText($tempFile, "PORTAL_ADMIN_KEY=$keyText`n", [System.Text.UTF8Encoding]::new($false))
    Invoke-SupabaseCommand -Arguments @('secrets','set',"--remote=$projectRef","--env-file=$tempFile",'--yes')
  } finally {
    if (Test-Path -LiteralPath $tempFile) { Remove-Item -LiteralPath $tempFile -Force }
  }
  Invoke-SupabaseCommand -Arguments @('functions','deploy','client-portal',"--remote=$projectRef",'--use-api','--no-verify-jwt','--yes')
  Set-Clipboard -Value $keyText
  $keyText = $null
  Write-Host 'Setup completed. The staff sync key is copied to your clipboard.'
  Write-Host 'Open Device Desk Settings, paste it into Staff cloud sync key, and save. Then enable and share a client view.'
} finally { Pop-Location }
