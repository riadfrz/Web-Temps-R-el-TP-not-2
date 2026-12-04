export const PORT = Number(process.env.PORT ?? 4000);
export const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? "http://localhost:3000";

// Token de l'animateur, lu dans l'environnement (F4). Sans token, l'espace animateur reste fermé.
export const MODERATOR_TOKEN = process.env.MODERATOR_TOKEN ?? "";

// Salles du salon (F2 : au moins 3).
export const ROOMS: readonly string[] = ["Amphithéâtre", "Salle Turing", "Salle Lovelace"];

export const PSEUDO_MAX_LENGTH = 20;
export const QUESTION_MAX_LENGTH = 200;
export const CHOICE_MAX_LENGTH = 80;
export const MIN_CHOICES = 2;
export const MAX_CHOICES = 4;
// B2 : durée facultative d'un sondage, en secondes.
export const MIN_DURATION_SECONDS = 5;
export const MAX_DURATION_SECONDS = 3600;
// B4 : longueur maximale d'un message privé.
export const MESSAGE_MAX_LENGTH = 300;
