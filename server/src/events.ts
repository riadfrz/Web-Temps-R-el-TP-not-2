// Contrat des événements socket.io (documenté dans le README).
import type { Poll } from "./types";

// Réponse directe (acknowledgement) à une demande du client.
export type Ack<T> = { ok: true; data: T } | { ok: false; error: string };

export type Presence = {
  room: string;
  members: string[];
};

export type SessionInfo = {
  pseudo: string;
  rooms: string[];
  sessionKey: string; // B1 : à renvoyer dans auth.sessionKey pour reprendre la session
  room: string | null; // salle restaurée après une reconnexion, sinon null
  resumed: boolean;
};

// Sondage accompagné de ses résultats (nombre de votes par choix).
export type PollState = {
  poll: Poll;
  results: Record<string, number>;
  totalVotes: number;
  // B2 : temps restant avant clôture automatique (ms), ou null si le sondage n'a pas de durée.
  remainingMs: number | null;
};

// Sondage envoyé personnellement à un participant : inclut son propre vote éventuel.
export type ParticipantPollState = PollState & {
  myChoice: string | null;
};

export type VoteInput = {
  pollId: number;
  choice: string;
};

export type PollInput = {
  room: string;
  question: string;
  choices: string[];
  durationSeconds?: number | null; // B2 : facultatif
};

// B3 : vue d'ensemble d'une salle pour l'animateur.
export type RoomStats = {
  room: string;
  present: number; // participants actuellement dans la salle
  members: string[]; // leurs pseudos (B4 : choix du destinataire d'un message)
  pollId: number | null; // sondage ouvert, ou null
  votedPresent: number; // présents ayant déjà voté au sondage ouvert
  totalVotes: number; // votes reçus par le sondage ouvert (y compris des partis depuis)
};

// B4 : message de l'animateur à un seul participant.
export type PrivateMessageInput = {
  room: string;
  pseudo: string;
  text: string;
};

export type PrivateMessage = {
  text: string;
  sentAt: number; // timestamp ms
};

export type ModeratorWelcome = {
  rooms: string[];
  polls: PollState[];
  stats: RoomStats[];
};

// Événements émis par les clients (namespace "/" pour les participants, "/moderator" pour l'animateur).
export interface ClientToServerEvents {
  // Participant
  "room:join": (room: string, ack: (res: Ack<Presence>) => void) => void;
  "room:leave": (ack: (res: Ack<null>) => void) => void;
  "vote:cast": (input: VoteInput, ack: (res: Ack<ParticipantPollState>) => void) => void;
  // Animateur
  "poll:open": (input: PollInput, ack: (res: Ack<PollState>) => void) => void;
  "poll:close": (room: string, ack: (res: Ack<PollState>) => void) => void;
  "message:send": (input: PrivateMessageInput, ack: (res: Ack<null>) => void) => void;
}

// Événements émis par le serveur.
export interface ServerToClientEvents {
  // Participant
  session: (session: SessionInfo) => void;
  "room:presence": (presence: Presence) => void;
  "poll:current": (state: ParticipantPollState | null) => void;
  "message:private": (message: PrivateMessage) => void;
  // Participant (salle concernée) et animateur
  "poll:opened": (state: PollState) => void;
  "poll:results": (state: PollState) => void;
  "poll:closed": (state: PollState) => void;
  // Animateur
  "moderator:welcome": (welcome: ModeratorWelcome) => void;
  "rooms:stats": (stats: RoomStats[]) => void;
}

export type InterServerEvents = Record<string, never>;

export type SocketData = {
  // Défini uniquement pour les sockets participants.
  pseudo?: string;
  resumed?: boolean;
  replacedSocketId?: string | null;
};
