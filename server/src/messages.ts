import { MESSAGE_MAX_LENGTH } from "./config";
import type { PrivateMessageInput } from "./events";
import type { AppServer } from "./shared";
import { getParticipant, getSession, isKnownRoom } from "./store";

type Validation = { ok: true; input: PrivateMessageInput; socketId: string } | { ok: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// B4 : le destinataire doit être présent dans la salle choisie.
function validateMessage(raw: unknown): Validation {
  if (!isRecord(raw)) return { ok: false, error: "Message invalide." };
  const { room, pseudo, text } = raw;
  if (typeof room !== "string" || !isKnownRoom(room)) return { ok: false, error: "Salle inconnue." };
  if (typeof pseudo !== "string" || pseudo.length === 0) return { ok: false, error: "Destinataire manquant." };
  if (typeof text !== "string" || text.trim().length === 0) return { ok: false, error: "Le message est vide." };
  if (text.trim().length > MESSAGE_MAX_LENGTH) {
    return { ok: false, error: `Le message ne doit pas dépasser ${MESSAGE_MAX_LENGTH} caractères.` };
  }
  const socketId = getSession(pseudo)?.socketId;
  if (getParticipant(pseudo)?.room !== room || !socketId) {
    return { ok: false, error: `« ${pseudo} » n'est pas présent dans « ${room} ».` };
  }
  return { ok: true, input: { room, pseudo, text: text.trim() }, socketId };
}

export function sendPrivateMessage(io: AppServer, raw: unknown): { ok: true } | { ok: false; error: string } {
  const validation = validateMessage(raw);
  if (!validation.ok) return validation;
  // Émission vers le seul socket du destinataire : personne d'autre ne reçoit le message.
  io.to(validation.socketId).emit("message:private", { text: validation.input.text, sentAt: Date.now() });
  console.log(`[message] animateur → ${validation.input.pseudo}`);
  return { ok: true };
}
