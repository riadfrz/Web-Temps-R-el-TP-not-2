import { randomUUID } from "node:crypto";
import { PSEUDO_MAX_LENGTH, ROOMS } from "./config";
import { type AppServer, type AppSocket, reply, roomChannel } from "./shared";
import {
  addParticipant,
  getParticipant,
  getSession,
  isKnownRoom,
  isPseudoTaken,
  membersOf,
  removeParticipant,
  setSession,
} from "./store";
import { emitRoomStats } from "./stats";
import { handleVote, participantStateFor } from "./votes";

type Admission =
  | { ok: true; pseudo: string; resumed: boolean; replacedSocketId: string | null }
  | { ok: false; error: string };

// F1 : refus de la connexion si le pseudo est absent, vide, trop long ou déjà pris.
// B1 : un pseudo déjà pris est accepté si la bonne clé de session est fournie (reprise après coupure).
export function admit(rawPseudo: unknown, rawSessionKey: unknown, socketId: string): Admission {
  if (typeof rawPseudo !== "string") return { ok: false, error: "Pseudo absent." };
  const pseudo = rawPseudo.trim();
  if (pseudo.length === 0) return { ok: false, error: "Le pseudo ne peut pas être vide." };
  if (pseudo.length > PSEUDO_MAX_LENGTH) {
    return { ok: false, error: `Le pseudo ne doit pas dépasser ${PSEUDO_MAX_LENGTH} caractères.` };
  }

  const session = getSession(pseudo);
  const resumed = session !== undefined && typeof rawSessionKey === "string" && rawSessionKey === session.key;

  if (isPseudoTaken(pseudo)) {
    if (!resumed) return { ok: false, error: `Le pseudo « ${pseudo} » est déjà pris.` };
    // L'ancien socket n'a pas encore été détecté comme coupé : le nouveau prend sa place.
    const replacedSocketId = session.socketId;
    session.socketId = socketId;
    return { ok: true, pseudo, resumed, replacedSocketId };
  }

  // Réservation immédiate du pseudo pour éviter deux connexions simultanées.
  addParticipant(pseudo);
  if (resumed) session.socketId = socketId;
  else setSession(pseudo, { key: randomUUID(), socketId, lastRoom: null });
  return { ok: true, pseudo, resumed, replacedSocketId: null };
}

export function registerParticipantHandlers(io: AppServer): void {
  io.use((socket, next) => {
    const auth: Record<string, unknown> = socket.handshake.auth;
    const admission = admit(auth.pseudo, auth.sessionKey, socket.id);
    if (!admission.ok) return next(new Error(admission.error));
    socket.data.pseudo = admission.pseudo;
    socket.data.resumed = admission.resumed;
    socket.data.replacedSocketId = admission.replacedSocketId;
    next();
  });

  io.on("connection", (socket: AppSocket) => {
    const { pseudo, resumed = false, replacedSocketId = null } = socket.data;
    const session = pseudo === undefined ? undefined : getSession(pseudo);
    if (pseudo === undefined || session === undefined) {
      socket.disconnect(true);
      return;
    }

    // Ce socket est-il toujours celui qui porte le pseudo ? (faux après une reprise ailleurs)
    const isCurrent = (): boolean => session.socketId === socket.id;

    const broadcastPresence = (room: string): void => {
      io.to(roomChannel(room)).emit("room:presence", { room, members: membersOf(room) });
      emitRoomStats(io);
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

    const enterRoom = (room: string): void => {
      const participant = getParticipant(pseudo);
      if (!participant) return;
      participant.room = room;
      session.lastRoom = room;
      socket.join(roomChannel(room));
    };

    // Prévient les présents de l'arrivée ; l'arrivant reçoit aussitôt le sondage
    // de la salle avec les résultats actuels (F7).
    const announceArrival = (room: string): void => {
      broadcastPresence(room);
      socket.emit("poll:current", participantStateFor(room, pseudo));
    };

    // B1 : l'ancien socket (coupé mais pas encore détecté) est remplacé par celui-ci.
    if (replacedSocketId) io.sockets.sockets.get(replacedSocketId)?.disconnect(true);

    // B1 : en cas de reprise, retour automatique dans la salle d'avant la coupure.
    const participant = getParticipant(pseudo);
    const restoredRoom = resumed ? (participant?.room ?? session.lastRoom) : null;
    console.log(`[participant] ${pseudo} ${resumed ? "reconnecté" : "connecté"}`);
    socket.emit("session", {
      pseudo,
      rooms: [...ROOMS],
      sessionKey: session.key,
      room: restoredRoom,
      resumed,
    });
    if (restoredRoom) {
      if (participant?.room === restoredRoom) {
        // Reprise d'un socket encore inscrit : la liste des présents ne change pas.
        socket.join(roomChannel(restoredRoom));
        socket.emit("room:presence", { room: restoredRoom, members: membersOf(restoredRoom) });
        socket.emit("poll:current", participantStateFor(restoredRoom, pseudo));
      } else {
        enterRoom(restoredRoom);
        announceArrival(restoredRoom);
      }
    }

    // F2 : rejoindre une salle (ou en changer) ; jamais deux salles à la fois.
    socket.on("room:join", (room: unknown, ack: unknown) => {
      if (typeof room !== "string" || !isKnownRoom(room)) {
        return reply(ack, { ok: false, error: "Salle inconnue." });
      }
      const current = getParticipant(pseudo);
      if (!current || !isCurrent()) return reply(ack, { ok: false, error: "Session inactive." });
      if (current.room === room) {
        return reply(ack, { ok: true, data: { room, members: membersOf(room) } });
      }
      leaveCurrentRoom();
      enterRoom(room);
      reply(ack, { ok: true, data: { room, members: membersOf(room) } });
      announceArrival(room);
    });

    socket.on("room:leave", (ack: unknown) => {
      if (!isCurrent()) return reply(ack, { ok: false, error: "Session inactive." });
      leaveCurrentRoom();
      session.lastRoom = null;
      reply(ack, { ok: true, data: null });
    });

    // F8 : vote, avec réponse directe au participant.
    socket.on("vote:cast", (raw: unknown, ack: unknown) => {
      if (!isCurrent()) return reply(ack, { ok: false, error: "Session inactive." });
      handleVote(io, pseudo, raw, ack);
    });

    // F3 : la déconnexion met à jour la liste des présents.
    socket.on("disconnect", (reason) => {
      // Socket remplacé par une reprise (B1) : le participant reste présent via le nouveau socket.
      if (!isCurrent()) return;
      session.socketId = null;
      leaveCurrentRoom(); // session.lastRoom est conservée pour une éventuelle reprise
      removeParticipant(pseudo);
      console.log(`[participant] ${pseudo} déconnecté (${reason})`);
    });
  });
}
