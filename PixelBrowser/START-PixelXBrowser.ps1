$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Host 'Node.js and npm are required. Install the current LTS version from https://nodejs.org/.' -ForegroundColor Yellow
    Read-Host 'Press Enter to close'
    exit 1
}

if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules'))) {
    Write-Host 'Installing PixelXBrowser dependencies for the first start...' -ForegroundColor Cyan
    npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'Dependency installation failed.' -ForegroundColor Red
        Read-Host 'Press Enter to close'
        exit $LASTEXITCODE
    }
}

npm start
if ($LASTEXITCODE -ne 0) {
    Write-Host 'PixelXBrowser closed with an error.' -ForegroundColor Red
    Read-Host 'Press Enter to close'
}
