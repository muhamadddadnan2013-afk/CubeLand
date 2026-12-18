#!/bin/sh
cd "$(dirname "$0")"
command -v cloudflared >/dev/null || { echo "Install cloudflared first (Mac: brew install cloudflared)"; exit 1; }
node server.js &
sleep 2
echo "Find the link ending in trycloudflare.com below and send it to your friends."
cloudflared tunnel --url http://localhost:3000
