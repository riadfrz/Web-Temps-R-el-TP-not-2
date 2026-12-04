// Serveur du client : application séparée qui sert les pages statiques.
const path = require("node:path");
const express = require("express");

const PORT = Number(process.env.PORT ?? 3000);
// URL du serveur socket.io telle que le navigateur doit la joindre.
const SERVER_URL = process.env.SERVER_URL ?? "http://localhost:4000";

const app = express();

// Configuration injectée dans le navigateur.
app.get("/config.js", (_req, res) => {
  res.type("application/javascript");
  res.send(`window.APP_CONFIG = ${JSON.stringify({ serverUrl: SERVER_URL })};`);
});

// Bibliothèque socket.io-client servie localement (dossier dist du paquet).
const socketIoClientDist = path.dirname(require.resolve("socket.io-client/dist/socket.io.js"));
app.get("/vendor/socket.io.min.js", (_req, res) => {
  res.sendFile(path.join(socketIoClientDist, "socket.io.min.js"));
});

// Pages : / (participant) et /moderator (animateur).
app.use(express.static(path.join(__dirname, "public"), { extensions: ["html"] }));

app.listen(PORT, () => {
  console.log(`Client sur http://localhost:${PORT} (serveur socket.io : ${SERVER_URL})`);
});
