import { ROOMS } from "./config";
import type { Participant } from "./types";

// Données en mémoire : participants connectés, indexés par pseudo.
const participants = new Map<string, Participant>();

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
