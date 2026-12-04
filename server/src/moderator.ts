import { createHash, timingSafeEqual } from "node:crypto";
import { MODERATOR_TOKEN, ROOMS } from "./config";
import type { PollState } from "./events";
import { validatePollInput } from "./polls";
import { type AppServer, moderators, reply, roomChannel } from "./shared";
import { emitRoomStats, roomStats } from "./stats";
import { createPoll, isKnownRoom, latestPollIn, openPollIn, stateOf } from "./store";
import type { Poll } from "./types";

const digest = (value: string): Buffer => createHash("sha256").update(value).digest();

// F4 : comparaison en temps constant du token fourni avec celui de l'environnement.
function isValidToken(token: unknown): boolean {
  if (MODERATOR_TOKEN.length === 0 || typeof token !== "string") return false;
  return timingSafeEqual(digest(token), digest(MODERATOR_TOKEN));
}

export function registerModeratorHandlers(io: AppServer): void {
  const nsp = moderators(io);

  if (MODERATOR_TOKEN.length === 0) {
    console.warn("[animateur] MODERATOR_TOKEN absent : l'espace animateur refusera toute connexion.");
  }

  nsp.use((socket, next) => {
    const auth: Record<string, unknown> = socket.handshake.auth;
    if (auth.token === undefined || auth.token === "") return next(new Error("Token animateur manquant."));
    if (!isValidToken(auth.token)) return next(new Error("Token animateur invalide."));
    next();
  });

  nsp.on("connection", (socket) => {
    console.log(`[animateur] connecté ${socket.id}`);
    const polls = ROOMS.map(latestPollIn)
      .filter((p): p is Poll => p !== undefined)
      .map(stateOf);
    socket.emit("moderator:welcome", { rooms: [...ROOMS], polls, stats: roomStats() });

    // F5 : ouverture d'un sondage, confirmée ou refusée avec la raison.
    socket.on("poll:open", (raw: unknown, ack: unknown) => {
      const validation = validatePollInput(raw);
      if (!validation.ok) return reply(ack, { ok: false, error: validation.error });
      const { room, question, choices } = validation.input;
      if (openPollIn(room)) {
        return reply(ack, { ok: false, error: `Un sondage est déjà ouvert dans « ${room} ».` });
      }
      const state: PollState = stateOf(createPoll(room, question, choices));
      reply(ack, { ok: true, data: state });
      // F7 : les membres de la salle reçoivent le sondage dès son ouverture.
      io.to(roomChannel(room)).emit("poll:opened", state);
      nsp.emit("poll:opened", state);
      emitRoomStats(io);
      console.log(`[sondage] #${state.poll.id} ouvert dans ${room}`);
    });

    // F6 : clôture ; plus aucun vote accepté, la salle reçoit les résultats finaux.
    socket.on("poll:close", (room: unknown, ack: unknown) => {
      if (typeof room !== "string" || !isKnownRoom(room)) {
        return reply(ack, { ok: false, error: "Salle inconnue." });
      }
      const poll = openPollIn(room);
      if (!poll) return reply(ack, { ok: false, error: `Aucun sondage ouvert dans « ${room} ».` });
      poll.open = false;
      const state = stateOf(poll);
      reply(ack, { ok: true, data: state });
      io.to(roomChannel(room)).emit("poll:closed", state);
      nsp.emit("poll:closed", state);
      emitRoomStats(io);
      console.log(`[sondage] #${poll.id} clos dans ${room}`);
    });

    socket.on("disconnect", () => console.log(`[animateur] déconnecté ${socket.id}`));
  });
}
