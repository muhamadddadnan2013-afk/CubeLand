@echo off
cd /d "%~dp0"
if not exist cloudflared.exe (
  echo Downloading the tunnel tool, one moment...
  curl -L -o cloudflared.exe https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe
)
start "Blockforge server" cmd /k node server.js
timeout /t 3 >nul
echo.
echo ================================================================
echo  Wait a few seconds. Below, find the link that ends with
echo  trycloudflare.com  and send it to your friends. They open it
echo  and press Play. Keep BOTH windows open while playing.
echo ================================================================
echo.
cloudflared.exe tunnel --url http://localhost:3000
pause
