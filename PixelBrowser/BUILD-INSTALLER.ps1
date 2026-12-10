$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Host 'Node.js and npm are required. Install the current LTS version from https://nodejs.org/.' -ForegroundColor Yellow
    Read-Host 'Press Enter to close'
    exit 1
}

Write-Host 'Installing PixelBrowser Gaming dependencies...' -ForegroundColor Cyan
npm install
if ($LASTEXITCODE -ne 0) {
    Write-Host 'Dependency installation failed. Check your internet connection and try again.' -ForegroundColor Red
    Read-Host 'Press Enter to close'
    exit $LASTEXITCODE
}

Write-Host 'Building the Windows installer...' -ForegroundColor Cyan
npm run dist
if ($LASTEXITCODE -ne 0) {
    Write-Host 'The Windows installer build failed.' -ForegroundColor Red
    Read-Host 'Press Enter to close'
    exit $LASTEXITCODE
}

Write-Host ''
Write-Host 'Build complete. Look in the release folder for PixelBrowser Setup.' -ForegroundColor Green
Read-Host 'Press Enter to close'
