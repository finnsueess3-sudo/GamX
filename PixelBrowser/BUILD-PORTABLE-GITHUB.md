# PixelXBrowser — Portable Windows EXE

This project is configured to produce a portable Windows 10/11 x64 executable named `PixelXBrowser.exe`. The portable build does not require an installation on the target PC. Steam, Outlook and GeForce NOW remain web integrations inside PixelXBrowser and still require internet access and their respective accounts.

## Build without installing Node.js or npm on your PC

The included GitHub Actions workflow builds the EXE on a hosted Windows runner:

1. Create a new GitHub repository and upload the contents of this folder to its `main` branch.
2. Open the repository's **Actions** tab.
3. Select **Build PixelXBrowser Portable EXE**.
4. Choose **Run workflow** if it has not started automatically after upload.
5. When the run is complete, open it and download the artifact **PixelXBrowser-Portable-Windows-x64**.
6. Extract the artifact ZIP and double-click `PixelXBrowser.exe`.

No npm, Node.js, PowerShell script, or compiler is needed on the PC that runs the finished EXE. GitHub performs the one-time build. A GitHub account is required to use GitHub Actions.

## Local build (optional)

If a developer machine already has Node.js and npm, run:

```powershell
npm install
npm run dist:portable
```

The executable is written to `release/`.
