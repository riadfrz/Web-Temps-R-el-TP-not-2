export const PORT = Number(process.env.PORT ?? 4000);
export const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? "http://localhost:3000";

// Salles du salon (F2 : au moins 3).
export const ROOMS: readonly string[] = ["Amphithéâtre", "Salle Turing", "Salle Lovelace"];

export const PSEUDO_MAX_LENGTH = 20;
