import { createHash, timingSafeEqual } from "node:crypto";
import { MODERATOR_TOKEN, ROOMS } from "./config";
import type { PollState } from "./events";
import { sendPrivateMessage } from "./messages";
import { validatePollInput } from "./polls";
import { type AppServer, moderators, reply, roomChannel } from "./shared";
import { emitRoomStats, roomStats } from "./stats";
import { closePollRecord, createPoll, isKnownRoom, latestPollIn, openPollIn, stateOf } from "./store";
import type { Poll } from "./types";

const digest = (value: string): Buffer => createHash("sha256").update(value).digest();

// F4 : comparaison en temps constant du token fourni avec celui de l'environnement.
function isValidToken(token: unknown): boolean {
  if (MODERATOR_TOKEN.length === 0 || typeof token !== "string") return false;
  return timingSafeEqual(digest(token), digest(MODERATOR_TOKEN));
}

// B2 : minuteurs de clôture automatique, par id de sondage.
const closeTimers = new Map<number, NodeJS.Timeout>();

// F6 : clôture (manuelle ou automatique) ; plus aucun vote accepté, la salle reçoit les résultats finaux.
function closePoll(io: AppServer, poll: Poll, reason: "manuelle" | "automatique"): PollState {
  const timer = closeTimers.get(poll.id);
  if (timer) clearTimeout(timer);
  closeTimers.delete(poll.id);
  closePollRecord(poll);
  const state = stateOf(poll);
  io.to(roomChannel(poll.room)).emit("poll:closed", state);
  moderators(io).emit("poll:closed", state);
  emitRoomStats(io);
  console.log(`[sondage] #${poll.id} clos dans ${poll.room} (clôture ${reason})`);
  return state;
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
      const { room, question, choices, durationSeconds = null } = validation.input;
      if (openPollIn(room)) {
        return reply(ack, { ok: false, error: `Un sondage est déjà ouvert dans « ${room} ».` });
      }
      const durationMs = durationSeconds === null ? null : durationSeconds * 1000;
      const poll = createPoll(room, question, choices, durationMs);
      if (durationMs !== null) {
        // B2 : le serveur clôt seul le sondage à la fin de la durée.
        closeTimers.set(
          poll.id,
          setTimeout(() => {
            if (poll.open) closePoll(io, poll, "automatique");
          }, durationMs),
        );
      }
      const state: PollState = stateOf(poll);
      reply(ack, { ok: true, data: state });
      // F7 : les membres de la salle reçoivent le sondage dès son ouverture.
      io.to(roomChannel(room)).emit("poll:opened", state);
      nsp.emit("poll:opened", state);
      emitRoomStats(io);
      console.log(`[sondage] #${poll.id} ouvert dans ${room}${durationSeconds ? ` pour ${durationSeconds} s` : ""}`);
    });

    socket.on("poll:close", (room: unknown, ack: unknown) => {
      if (typeof room !== "string" || !isKnownRoom(room)) {
        return reply(ack, { ok: false, error: "Salle inconnue." });
      }
      const poll = openPollIn(room);
      if (!poll) return reply(ack, { ok: false, error: `Aucun sondage ouvert dans « ${room} ».` });
      reply(ack, { ok: true, data: closePoll(io, poll, "manuelle") });
    });

    // B4 : message privé à un seul participant présent dans une salle.
    socket.on("message:send", (raw: unknown, ack: unknown) => {
      const result = sendPrivateMessage(io, raw);
      reply(ack, result.ok ? { ok: true, data: null } : { ok: false, error: result.error });
    });

    socket.on("disconnect", () => console.log(`[animateur] déconnecté ${socket.id}`));
  });
}
