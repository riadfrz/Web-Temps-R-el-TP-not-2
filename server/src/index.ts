import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";

const PORT = Number(process.env.PORT ?? 4000);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? "http://localhost:3000";

const app = express();

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

const httpServer = createServer(app);

// WebSocket uniquement : pas de long polling.
const io = new Server(httpServer, {
  transports: ["websocket"],
  cors: { origin: CLIENT_ORIGIN },
});

io.on("connection", (socket) => {
  console.log(`[socket] connecté ${socket.id}`);
  socket.on("disconnect", (reason) => {
    console.log(`[socket] déconnecté ${socket.id} (${reason})`);
  });
});

httpServer.listen(PORT, () => {
  console.log(`Serveur socket.io sur le port ${PORT} (origine client : ${CLIENT_ORIGIN})`);
});
