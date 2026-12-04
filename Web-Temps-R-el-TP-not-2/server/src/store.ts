import { ROOMS } from "./config";
import type { PollState } from "./events";
import type { Participant, Poll, Vote } from "./types";

// Données en mémoire.
const participants = new Map<string, Participant>(); // participants connectés, par pseudo
const polls: Poll[] = [];
const votes: Vote[] = [];
let nextPollId = 1;
const deadlines = new Map<number, number>(); // B2 : échéance (timestamp ms) des sondages minutés

// --- Participants ---

export function isPseudoTaken(pseudo: string): boolean {
  return participants.has(pseudo);
}

export function addParticipant(pseudo: string): Participant {
  const participant: Participant = { pseudo, room: null };
  participants.set(pseudo, participant);
  return participant;
}

export function removeParticipant(pseudo: string): void {
  participants.delete(pseudo);
}

export function getParticipant(pseudo: string): Participant | undefined {
  return participants.get(pseudo);
}

export function isKnownRoom(room: string): boolean {
  return ROOMS.includes(room);
}

export function membersOf(room: string): string[] {
  return [...participants.values()]
    .filter((p) => p.room === room)
    .map((p) => p.pseudo)
    .sort((a, b) => a.localeCompare(b));
}

// --- Sessions (B1) ---
// Clé secrète remise au participant pour reprendre son pseudo et sa salle après une coupure.
export type Session = {
  key: string;
  socketId: string | null; // socket actif portant ce pseudo
  lastRoom: string | null; // salle à restaurer à la reconnexion
};

const sessions = new Map<string, Session>();

export function getSession(pseudo: string): Session | undefined {
  return sessions.get(pseudo);
}

export function setSession(pseudo: string, session: Session): void {
  sessions.set(pseudo, session);
}

// --- Sondages ---

export function openPollIn(room: string): Poll | undefined {
  return polls.find((p) => p.room === room && p.open);
}

// Dernier sondage de la salle (ouvert, ou clos dont les résultats restent affichés).
export function latestPollIn(room: string): Poll | undefined {
  return [...polls].reverse().find((p) => p.room === room);
}

export function createPoll(room: string, question: string, choices: string[], durationMs: number | null): Poll {
  const poll: Poll = { id: nextPollId++, room, question, choices, open: true };
  polls.push(poll);
  if (durationMs !== null) deadlines.set(poll.id, Date.now() + durationMs);
  return poll;
}

export function closePollRecord(poll: Poll): void {
  poll.open = false;
  deadlines.delete(poll.id);
}

export function getPoll(id: number): Poll | undefined {
  return polls.find((p) => p.id === id);
}

// F10 : le vote est rattaché au pseudo, il survit donc aux déconnexions.
export function voteOf(pollId: number, pseudo: string): Vote | undefined {
  return votes.find((v) => v.pollId === pollId && v.pseudo === pseudo);
}

export function addVote(vote: Vote): void {
  votes.push(vote);
}

export function stateOf(poll: Poll): PollState {
  const results: Record<string, number> = {};
  for (const choice of poll.choices) results[choice] = 0;
  const pollVotes = votes.filter((v) => v.pollId === poll.id);
  for (const vote of pollVotes) results[vote.choice] += 1;
  const deadline = poll.open ? deadlines.get(poll.id) : undefined;
  return {
    poll: { ...poll, choices: [...poll.choices] },
    results,
    totalVotes: pollVotes.length,
    remainingMs: deadline === undefined ? null : Math.max(0, deadline - Date.now()),
  };
}
