import type { ParticipantPollState, PollState } from "./events";
import { type AppServer, moderators, reply, roomChannel } from "./shared";
import { emitRoomStats } from "./stats";
import { addVote, getParticipant, getPoll, latestPollIn, stateOf, voteOf } from "./store";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Sondage de la salle tel qu'un participant doit le voir (avec son propre vote).
export function participantStateFor(room: string, pseudo: string): ParticipantPollState | null {
  const poll = latestPollIn(room);
  if (!poll) return null;
  return { ...stateOf(poll), myChoice: voteOf(poll.id, pseudo)?.choice ?? null };
}

type VoteOutcome = { ok: true; state: PollState; choice: string } | { ok: false; error: string };

// F8 : validation du vote par le serveur.
export function castVote(pseudo: string, raw: unknown): VoteOutcome {
  if (!isRecord(raw) || typeof raw.pollId !== "number" || typeof raw.choice !== "string") {
    return { ok: false, error: "Vote invalide." };
  }
  const { pollId, choice } = raw;
  const poll = getPoll(pollId);
  if (!poll) return { ok: false, error: "Sondage inconnu." };
  const participant = getParticipant(pseudo);
  if (!participant || participant.room !== poll.room) {
    return { ok: false, error: "Vous n'êtes pas dans la salle de ce sondage." };
  }
  if (!poll.open) return { ok: false, error: "Le sondage est clos." };
  if (!poll.choices.includes(choice)) return { ok: false, error: "Choix inconnu." };
  if (voteOf(poll.id, pseudo)) return { ok: false, error: "Vous avez déjà voté pour ce sondage." };

  addVote({ pollId: poll.id, pseudo, choice });
  return { ok: true, state: stateOf(poll), choice };
}

export function handleVote(io: AppServer, pseudo: string, raw: unknown, ack: unknown): void {
  const outcome = castVote(pseudo, raw);
  if (!outcome.ok) return reply(ack, { ok: false, error: outcome.error });
  // Réponse directe au votant…
  const { state, choice } = outcome;
  reply(ack, { ok: true, data: { ...state, myChoice: choice } });
  // …puis F9 : résultats en direct pour la salle concernée et l'animateur, nulle part ailleurs.
  io.to(roomChannel(state.poll.room)).emit("poll:results", state);
  moderators(io).emit("poll:results", state);
  emitRoomStats(io);
}
