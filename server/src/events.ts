// Contrat des événements socket.io (documenté dans le README).

// Réponse directe (acknowledgement) à une demande du client.
export type Ack<T> = { ok: true; data: T } | { ok: false; error: string };

export type Presence = {
  room: string;
  members: string[];
};

export type Session = {
  pseudo: string;
  rooms: string[];
};

export interface ClientToServerEvents {
  "room:join": (room: string, ack: (res: Ack<Presence>) => void) => void;
  "room:leave": (ack: (res: Ack<null>) => void) => void;
}

export interface ServerToClientEvents {
  session: (session: Session) => void;
  "room:presence": (presence: Presence) => void;
}

export type InterServerEvents = Record<string, never>;

export type SocketData = {
  pseudo: string;
};
