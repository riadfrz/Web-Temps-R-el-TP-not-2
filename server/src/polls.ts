import {
  CHOICE_MAX_LENGTH,
  MAX_CHOICES,
  MAX_DURATION_SECONDS,
  MIN_CHOICES,
  MIN_DURATION_SECONDS,
  QUESTION_MAX_LENGTH,
} from "./config";
import type { PollInput } from "./events";
import { isKnownRoom } from "./store";

type Validation = { ok: true; input: PollInput } | { ok: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// F5 : un sondage valide a une salle connue, une question et 2 à 4 choix distincts non vides.
export function validatePollInput(raw: unknown): Validation {
  if (!isRecord(raw)) return { ok: false, error: "Données du sondage invalides." };
  const { room, question, choices, durationSeconds } = raw;

  if (typeof room !== "string" || !isKnownRoom(room)) return { ok: false, error: "Salle inconnue." };

  if (typeof question !== "string" || question.trim().length === 0) {
    return { ok: false, error: "La question est obligatoire." };
  }
  if (question.trim().length > QUESTION_MAX_LENGTH) {
    return { ok: false, error: `La question ne doit pas dépasser ${QUESTION_MAX_LENGTH} caractères.` };
  }

  if (!Array.isArray(choices) || !choices.every((c): c is string => typeof c === "string")) {
    return { ok: false, error: "Les choix doivent être une liste de textes." };
  }
  const cleaned = choices.map((c) => c.trim());
  if (cleaned.length < MIN_CHOICES || cleaned.length > MAX_CHOICES) {
    return { ok: false, error: `Un sondage doit avoir entre ${MIN_CHOICES} et ${MAX_CHOICES} choix.` };
  }
  if (cleaned.some((c) => c.length === 0)) return { ok: false, error: "Un choix ne peut pas être vide." };
  if (cleaned.some((c) => c.length > CHOICE_MAX_LENGTH)) {
    return { ok: false, error: `Un choix ne doit pas dépasser ${CHOICE_MAX_LENGTH} caractères.` };
  }
  if (new Set(cleaned.map((c) => c.toLowerCase())).size !== cleaned.length) {
    return { ok: false, error: "Les choix doivent être tous différents." };
  }

  // B2 : durée facultative, en secondes entières.
  let duration: number | null = null;
  if (durationSeconds !== undefined && durationSeconds !== null) {
    if (
      typeof durationSeconds !== "number" ||
      !Number.isInteger(durationSeconds) ||
      durationSeconds < MIN_DURATION_SECONDS ||
      durationSeconds > MAX_DURATION_SECONDS
    ) {
      return {
        ok: false,
        error: `La durée doit être un nombre entier de secondes entre ${MIN_DURATION_SECONDS} et ${MAX_DURATION_SECONDS}.`,
      };
    }
    duration = durationSeconds;
  }

  return { ok: true, input: { room, question: question.trim(), choices: cleaned, durationSeconds: duration } };
}
