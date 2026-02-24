const express = require("express");
const http = require("http");
const WebSocket = require("ws");

const PORT = Number(process.env.PORT || 3000);
const DEFAULT_TIKTOK_USER = "lokverx";
const TIKTOK_USER = (process.env.TIKTOK_USER || DEFAULT_TIKTOK_USER).trim();

const app = express();
app.use(express.static(__dirname));

app.get("/", (_req, res) => {
  res.redirect("/overlay.html");
});

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

function broadcast(payload) {
  const msg = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}

wss.on("connection", (ws) => {
  ws.send(JSON.stringify({ type: "hello", ts: Date.now() }));
});

app.get("/grow", (req, res) => {
  const amount = Math.max(0, Number.parseInt(req.query.amount || "0", 10) || 0);
  if (amount > 0) {
    broadcast({ type: "grow", amount });
  }
  res.json({ ok: true, amount });
});

app.get("/like", (req, res) => {
  const likes = Math.max(0, Number.parseInt(req.query.likes || "0", 10) || 0);
  const amount = Math.floor(likes / 20);
  if (amount > 0) {
    broadcast({ type: "grow", amount, likes });
  }
  res.json({ ok: true, likes, amount });
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runTikTokLoop() {
  let Connector;
  try {
    Connector = require("tiktok-live-connector").WebcastPushConnection;
  } catch (err) {
    console.error("[TT] tiktok-live-connector is not installed. Run: npm i tiktok-live-connector");
    return;
  }

  while (true) {
    const tiktok = new Connector(TIKTOK_USER);

    tiktok.on("connected", (state) => {
      console.log(`[TT] connected as ${TIKTOK_USER}, room ${state.roomId}`);
    });

    tiktok.on("error", (err) => {
      console.error("[TT] error:", err?.message || err);
    });

    tiktok.on("disconnected", () => {
      console.error("[TT] disconnected.");
    });

    tiktok.on("like", (data) => {
      const likeCount = Number(data.likeCount || 0);
      const amount = Math.max(0, Math.floor(likeCount / 20));
      if (amount > 0) {
        broadcast({ type: "grow", amount });
      }
    });

    try {
      console.log(`[TT] connecting to @${TIKTOK_USER}...`);
      await tiktok.connect();
      await new Promise((resolve) => {
        const stop = () => resolve();
        tiktok.on("streamEnd", stop);
        tiktok.on("disconnected", stop);
      });
    } catch (err) {
      console.error("[TT] connect failed:", err?.message || err);
    }

    console.log("[TT] reconnecting in 4s...");
    try {
      await tiktok.disconnect();
    } catch (_err) {}
    await sleep(4000);
  }
}

server.listen(PORT, () => {
  console.log(`Overlay: http://localhost:${PORT}/overlay.html`);
  runTikTokLoop().catch((err) => {
    console.error("[TT] fatal loop error:", err?.message || err);
  });
});
