# Sets the Solana key Holyfake uses for both admin and resolver.
# The key is read with hidden input, written to .env and to a key file inside WSL,
# and never printed. Only the public address is shown.
#
#   powershell -ExecutionPolicy Bypass -File scripts\set-key.ps1

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Numerics

$Alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
$WslKeyFile = '.config/holyfake/key.json'

function ConvertTo-Base58([byte[]]$Bytes) {
    $value = [System.Numerics.BigInteger]::Zero
    foreach ($b in $Bytes) { $value = $value * 256 + $b }
    $text = ''
    while ($value -gt 0) {
        $rem = [int]($value % 58)
        $value = [System.Numerics.BigInteger]::Divide($value, 58)
        $text = $Alphabet[$rem] + $text
    }
    foreach ($b in $Bytes) { if ($b -eq 0) { $text = '1' + $text } else { break } }
    return $text
}

function ConvertFrom-Base58([string]$Text) {
    $value = [System.Numerics.BigInteger]::Zero
    foreach ($c in $Text.ToCharArray()) {
        $digit = $Alphabet.IndexOf($c)
        if ($digit -lt 0) { throw 'That is not a base58 key.' }
        $value = $value * 58 + $digit
    }
    $bytes = New-Object System.Collections.Generic.List[byte]
    while ($value -gt 0) {
        $bytes.Insert(0, [byte]($value % 256))
        $value = [System.Numerics.BigInteger]::Divide($value, 256)
    }
    foreach ($c in $Text.ToCharArray()) { if ($c -eq '1') { $bytes.Insert(0, 0) } else { break } }
    return $bytes.ToArray()
}

function Read-KeyBytes([string]$Text) {
    $trimmed = $Text.Trim()
    if ($trimmed.StartsWith('[')) {
        $bytes = [byte[]]@($trimmed.Trim('[', ']').Split(',') | ForEach-Object { [byte]$_.Trim() })
    } else {
        $bytes = [byte[]](ConvertFrom-Base58 $trimmed)
    }
    if ($bytes.Length -ne 64) { throw "A Solana secret key has 64 bytes. This one has $($bytes.Length)." }
    return $bytes
}

function Set-EnvValue([string]$Path, [string]$Name, [string]$Value) {
    $lines = @(Get-Content $Path)
    $found = $false
    $lines = @($lines | ForEach-Object {
        if ($_ -match "^$Name=") { $found = $true; "$Name=$Value" } else { $_ }
    })
    if (-not $found) { $lines += "$Name=$Value" }
    Set-Content -Path $Path -Value $lines -Encoding ascii
}

function Set-HolyfakeKey([byte[]]$Bytes, [string]$EnvPath) {
    $json = '[' + ($Bytes -join ',') + ']'
    Set-EnvValue $EnvPath 'RESOLVER_KEYPAIR' $json
    Set-EnvValue $EnvPath 'ADMIN_KEYPAIR' $json
    if (-not (Select-String -Path $EnvPath -Pattern '^SOLANA_RPC_URL=.+' -Quiet)) {
        Set-EnvValue $EnvPath 'SOLANA_RPC_URL' 'https://api.devnet.solana.com'
    }
    return ConvertTo-Base58 ([byte[]]$Bytes[32..63])
}

if ($MyInvocation.InvocationName -eq '.') { return }

$repo = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $repo '.env'
if (-not (Test-Path $envPath)) { Copy-Item (Join-Path $repo '.env.example') $envPath }

Write-Host 'Paste your Solana secret key (the [..] array from a keypair file, or a base58 key), then press Enter.'
Write-Host 'Leave it empty and press Enter to create a new key.'
$secure = Read-Host -AsSecureString 'Key'
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $text = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }

if ([string]::IsNullOrWhiteSpace($text)) {
    wsl -d Ubuntu -- bash -lc "mkdir -p ~/.config/holyfake && solana-keygen new --no-bip39-passphrase --silent --force -o ~/$WslKeyFile" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not create a key in Ubuntu. Is the Solana CLI installed there?' }
    $text = (wsl -d Ubuntu -- bash -lc "cat ~/$WslKeyFile") -join ''
    $bytes = Read-KeyBytes $text
} else {
    $bytes = Read-KeyBytes $text
    '[' + ($bytes -join ',') + ']' | wsl -d Ubuntu -- bash -c "mkdir -p ~/.config/holyfake && umask 077 && cat > ~/$WslKeyFile"
}
$text = $null

$address = Set-HolyfakeKey $bytes $envPath
Write-Host ''
Write-Host "Saved. Public address: $address"
Write-Host "The key is in .env (RESOLVER_KEYPAIR and ADMIN_KEYPAIR) and in Ubuntu at ~/$WslKeyFile."
Write-Host 'Next: send devnet SOL to that address at https://faucet.solana.com (about 5 SOL covers the deploy).'
