BLOCKFORGE - game + dedicated server
====================================

Files
  bbb.html      the game (the server sends it to players)
  server.js     the multiplayer server (no npm install needed)
  start.bat     double-click to start on Windows
  start.sh      start on Mac / Linux
  world.json    created automatically, stores everyone's block edits

Run
  1. Install Node.js 16+ from https://nodejs.org
  2. Windows: double-click start.bat   |   Mac/Linux: ./start.sh   |   or: node server.js
  3. Open http://localhost:3000 in the browser, press Join next to "Dedicated server".
  4. Friends on the same Wi-Fi open http://YOUR-LAN-IP:3000 (find it with ipconfig / ifconfig).

Other port:   PORT=8080 node server.js   (Windows cmd: set PORT=8080 && node server.js)
Reset world:  stop the server and delete world.json

Online for everyone (Render / Railway / Fly.io)
  Upload this folder, start command: node server.js
  Players then open https://yourapp.example.com (it connects by itself).
  Over https the game uses wss:// automatically.

One-click for everyone (deploy once)
  The game connects to the server by itself when you open the server's address.
  1. Put this folder on GitHub (new repo, upload the files).
  2. render.com > New > Blueprint (or Web Service) > pick the repo. render.yaml is already set up.
  3. When it finishes you get https://something.onrender.com . Share that link:
     open it, press Play, you are in the shared world. Nothing to install.
  Note: free hosting sleeps when idle (first load takes ~30s) and may lose world.json on redeploy.

Play with friends on different Wi-Fi, no accounts (from your own PC)
  Windows: double-click start-online.bat. It downloads a small tunnel tool the first time,
  starts the server, and prints a link ending in trycloudflare.com. Send that link to friends.
  Everyone opens it and presses Play. Keep both windows open. The link changes each run.
