import { ROOMS } from "./config";
import type { RoomStats } from "./events";
import { type AppServer, moderators } from "./shared";
import { membersOf, openPollIn, stateOf, voteOf } from "./store";

// B3 : pour chaque salle, nombre de présents et nombre d'entre eux ayant voté au sondage ouvert.
export function roomStats(): RoomStats[] {
  return ROOMS.map((room) => {
    const members = membersOf(room);
    const poll = openPollIn(room);
    return {
      room,
      present: members.length,
      members,
      pollId: poll?.id ?? null,
      votedPresent: poll ? members.filter((pseudo) => voteOf(poll.id, pseudo)).length : 0,
      totalVotes: poll ? stateOf(poll).totalVotes : 0,
    };
  });
}

// Envoyé uniquement à l'espace animateur, à chaque changement de présence, de vote ou de sondage.
export function emitRoomStats(io: AppServer): void {
  moderators(io).emit("rooms:stats", roomStats());
}
