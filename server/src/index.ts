import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";
import { CLIENT_ORIGIN, PORT } from "./config";
import type { ClientToServerEvents, InterServerEvents, ServerToClientEvents, SocketData } from "./events";
import { registerModeratorHandlers } from "./moderator";
import { registerParticipantHandlers } from "./participants";

const app = express();

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

const httpServer = createServer(app);

// WebSocket uniquement : ni polling ni long polling.
const io = new Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(httpServer, {
  transports: ["websocket"],
  cors: { origin: CLIENT_ORIGIN },
});

registerParticipantHandlers(io);
registerModeratorHandlers(io);

httpServer.listen(PORT, () => {
  console.log(`Serveur socket.io sur le port ${PORT} (origine client : ${CLIENT_ORIGIN})`);
});
