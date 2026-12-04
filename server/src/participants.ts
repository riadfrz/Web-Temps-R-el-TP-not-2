import type { Server, Socket } from "socket.io";
import { PSEUDO_MAX_LENGTH, ROOMS } from "./config";
import type {
  Ack,
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from "./events";
import {
  addParticipant,
  getParticipant,
  isKnownRoom,
  isPseudoTaken,
  membersOf,
  removeParticipant,
} from "./store";

export type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

// Canal socket.io d'une salle (préfixé pour ne pas entrer en collision avec les id de socket).
export const roomChannel = (room: string): string => `room:${room}`;

export function reply<T>(ack: unknown, res: Ack<T>): void {
  if (typeof ack === "function") ack(res);
}

// F1 : refus de la connexion si le pseudo est absent, vide, trop long ou déjà pris.
export function validatePseudo(raw: unknown): { ok: true; pseudo: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: "Pseudo absent." };
  const pseudo = raw.trim();
  if (pseudo.length === 0) return { ok: false, error: "Le pseudo ne peut pas être vide." };
  if (pseudo.length > PSEUDO_MAX_LENGTH) {
    return { ok: false, error: `Le pseudo ne doit pas dépasser ${PSEUDO_MAX_LENGTH} caractères.` };
  }
  if (isPseudoTaken(pseudo)) return { ok: false, error: `Le pseudo « ${pseudo} » est déjà pris.` };
  return { ok: true, pseudo };
}

export function registerParticipantHandlers(io: AppServer): void {
  io.use((socket, next) => {
    const auth: Record<string, unknown> = socket.handshake.auth;
    const result = validatePseudo(auth.pseudo);
    if (!result.ok) return next(new Error(result.error));
    // Réservation immédiate du pseudo pour éviter deux connexions simultanées.
    addParticipant(result.pseudo);
    socket.data.pseudo = result.pseudo;
    next();
  });

  io.on("connection", (socket: AppSocket) => {
    const { pseudo } = socket.data;
    console.log(`[participant] ${pseudo} connecté`);
    socket.emit("session", { pseudo, rooms: [...ROOMS] });

    const broadcastPresence = (room: string): void => {
      io.to(roomChannel(room)).emit("room:presence", { room, members: membersOf(room) });
    };

    // Retire le participant de sa salle actuelle (s'il en a une) et prévient les présents.
    const leaveCurrentRoom = (): void => {
      const participant = getParticipant(pseudo);
      if (!participant?.room) return;
      const previous = participant.room;
      participant.room = null;
      socket.leave(roomChannel(previous));
      broadcastPresence(previous);
    };

    // F2 : rejoindre une salle (ou en changer) ; jamais deux salles à la fois.
    socket.on("room:join", (room: unknown, ack: unknown) => {
      if (typeof room !== "string" || !isKnownRoom(room)) {
        return reply(ack, { ok: false, error: "Salle inconnue." });
      }
      const participant = getParticipant(pseudo);
      if (!participant) return reply(ack, { ok: false, error: "Participant inconnu." });
      if (participant.room === room) {
        return reply(ack, { ok: true, data: { room, members: membersOf(room) } });
      }
      leaveCurrentRoom();
      participant.room = room;
      socket.join(roomChannel(room));
      reply(ack, { ok: true, data: { room, members: membersOf(room) } });
      broadcastPresence(room);
    });

    socket.on("room:leave", (ack: unknown) => {
      leaveCurrentRoom();
      reply(ack, { ok: true, data: null });
    });

    // F3 : la déconnexion met à jour la liste des présents.
    socket.on("disconnect", () => {
      leaveCurrentRoom();
      removeParticipant(pseudo);
      console.log(`[participant] ${pseudo} déconnecté`);
    });
  });
}
