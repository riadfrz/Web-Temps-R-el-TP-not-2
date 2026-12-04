import type { Namespace, Server, Socket } from "socket.io";
import type { Ack, ClientToServerEvents, InterServerEvents, ServerToClientEvents, SocketData } from "./events";

export type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export type AppNamespace = Namespace<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

export const MODERATOR_NAMESPACE = "/moderator";

// Canal socket.io d'une salle (préfixé pour ne pas entrer en collision avec les id de socket).
export const roomChannel = (room: string): string => `room:${room}`;

// Répond au client si celui-ci a fourni un callback d'acquittement.
export function reply<T>(ack: unknown, res: Ack<T>): void {
  if (typeof ack === "function") ack(res);
}

export const moderators = (io: AppServer): AppNamespace => io.of(MODERATOR_NAMESPACE);
