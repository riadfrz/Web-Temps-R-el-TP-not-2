# Sondages en direct — TP noté 2 (Web Temps Réel)

Outil de sondages en direct pour un salon de conférences : plusieurs salles, un animateur qui ouvre et clôt des sondages, des participants qui votent depuis leur téléphone et voient les résultats évoluer sans rechargement. Tout le temps réel passe par **socket.io en WebSocket uniquement** (ni SSE, ni polling, ni long polling).

**Dépôt Git : https://github.com/riadfrz/Web-Temps-R-el-TP-not-2**

## Lancement

Seul Docker est nécessaire :

```bash
docker compose up --build -d
```

| Page | URL |
| --- | --- |
| Participants | http://localhost:3000 |
| Animateur | http://localhost:3000/moderator |
| Serveur socket.io (utilisé par le client) | http://localhost:4000 |

**Token de test de l'animateur : `esgi-moderateur-2026`**

Le token est lu côté serveur dans la variable d'environnement `MODERATOR_TOKEN`. `docker-compose.yml` fournit cette valeur de test par défaut, le projet démarre donc sans fichier `.env`. Pour la changer, copier `.env.example` en `.env` et modifier `MODERATOR_TOKEN` (le token de test ci-dessus ne fonctionne alors plus).

Arrêt : `docker compose down`. Les données sont en mémoire et repartent de zéro à chaque redémarrage du serveur.

## Architecture

```
.
├── docker-compose.yml      # services "server" (port 4000) et "client" (port 3000)
├── .env.example            # variables surchargeables
├── server/                 # Node.js 20, Express 5, TypeScript (strict, sans any), socket.io
│   └── src/
│       ├── types.ts        # les trois types imposés : Participant, Poll, Vote
│       ├── events.ts       # contrat typé de tous les événements socket.io
│       ├── index.ts        # Express + socket.io (transports: ["websocket"])
│       ├── participants.ts # connexion par pseudo, salles, présence, reprise de session
│       ├── moderator.ts    # namespace /moderator : token, ouverture/clôture, minuteurs
│       ├── polls.ts        # validation des sondages
│       ├── votes.ts        # validation des votes, diffusion des résultats
│       ├── stats.ts        # présents et votants par salle (animateur)
│       ├── messages.ts     # messages privés
│       ├── store.ts        # données en mémoire
│       ├── shared.ts       # types socket.io, utilitaires
│       └── config.ts       # salles, limites, variables d'environnement
└── client/                 # application séparée avec son propre serveur Express 5
    ├── server.js           # sert les pages, /config.js et la librairie socket.io-client
    └── public/             # HTML/CSS/JS sans framework
        ├── index.html, participant.js  # page participant
        ├── moderator.html, moderator.js # page animateur
        └── poll-view.js                 # affichage commun des résultats
```

Salles : **Amphithéâtre**, **Salle Turing**, **Salle Lovelace**.

## Événements socket.io

Deux namespaces : `/` pour les participants, `/moderator` pour l'animateur. Les demandes du client reçoivent une **réponse directe** (acknowledgement socket.io) de la forme :

```ts
type Ack<T> = { ok: true; data: T } | { ok: false; error: string }; // error = raison du refus, affichée telle quelle
```

### Types de données échangés

```ts
// Types imposés (server/src/types.ts)
type Participant = { pseudo: string; room: string | null };
type Poll = { id: number; room: string; question: string; choices: string[]; open: boolean };
type Vote = { pollId: Poll["id"]; pseudo: Participant["pseudo"]; choice: string };

// Types d'échange (server/src/events.ts)
type Presence = { room: string; members: string[] };
type SessionInfo = { pseudo: string; rooms: string[]; sessionKey: string; room: string | null; resumed: boolean };
type PollState = { poll: Poll; results: Record<string, number>; totalVotes: number; remainingMs: number | null };
type ParticipantPollState = PollState & { myChoice: string | null };
type RoomStats = { room: string; present: number; members: string[]; pollId: number | null; votedPresent: number; totalVotes: number };
type PrivateMessage = { text: string; sentAt: number };
```

### Connexion (handshake)

| Namespace | Données `auth` envoyées par le client | Refus (`connect_error`, message affiché dans le navigateur) |
| --- | --- | --- |
| `/` | `{ pseudo: string, sessionKey?: string \| null }` | pseudo absent, vide, de plus de 20 caractères, ou déjà pris par un participant connecté (sauf reprise avec la bonne `sessionKey`) |
| `/moderator` | `{ token: string }` | token manquant ou invalide |

### Participant → serveur (namespace `/`)

| Événement | Données | Réponse directe (ack) | Effet |
| --- | --- | --- | --- |
| `room:join` | `room: string` | `Ack<Presence>` | Entre dans la salle en quittant la précédente (une seule salle à la fois). Refus : salle inconnue. |
| `room:leave` | — | `Ack<null>` | Quitte la salle actuelle. |
| `vote:cast` | `{ pollId: number, choice: string }` | `Ack<ParticipantPollState>` | Vote. Refus avec raison : sondage clos, choix inconnu, participant hors de la salle, vote déjà fait, sondage inconnu, données invalides. |

### Serveur → participant (namespace `/`)

| Événement | Destinataires | Données | Quand |
| --- | --- | --- | --- |
| `session` | le participant | `SessionInfo` | À la connexion. `sessionKey` sert à reprendre la session ; après une reprise, `resumed: true` et `room` = salle restaurée. |
| `room:presence` | membres de la salle | `Presence` | À chaque arrivée, départ, changement de salle ou déconnexion. |
| `poll:current` | le participant qui arrive | `ParticipantPollState \| null` | À l'entrée dans une salle (ou à la reprise) : sondage ouvert avec résultats actuels, ou derniers résultats finaux, ou `null`. `myChoice` = son vote éventuel. |
| `poll:opened` | membres de la salle | `PollState` | À l'ouverture d'un sondage dans la salle. |
| `poll:results` | membres de la salle | `PollState` | Après chaque vote accepté dans la salle. |
| `poll:closed` | membres de la salle | `PollState` | À la clôture (manuelle ou automatique) : résultats finaux. |
| `message:private` | le seul participant visé | `PrivateMessage` | Quand l'animateur lui écrit. |

### Animateur → serveur (namespace `/moderator`)

| Événement | Données | Réponse directe (ack) | Effet |
| --- | --- | --- | --- |
| `poll:open` | `{ room: string, question: string, choices: string[], durationSeconds?: number \| null }` | `Ack<PollState>` | Ouvre un sondage. Refus avec raison : salle inconnue, question vide ou trop longue, moins de 2 ou plus de 4 choix, choix vide ou en double, durée invalide (entier de 5 à 3600 s), sondage déjà ouvert dans la salle. |
| `poll:close` | `room: string` | `Ack<PollState>` | Clôt le sondage ouvert de la salle. Refus : salle inconnue, aucun sondage ouvert. |
| `message:send` | `{ room: string, pseudo: string, text: string }` | `Ack<null>` | Envoie un message privé. Refus : salle inconnue, participant absent de cette salle, message vide ou de plus de 300 caractères. |

### Serveur → animateur (namespace `/moderator`)

| Événement | Données | Quand |
| --- | --- | --- |
| `moderator:welcome` | `{ rooms: string[], polls: PollState[], stats: RoomStats[] }` | À la connexion : salles, dernier sondage de chaque salle, présents et votants. |
| `poll:opened` | `PollState` | À chaque ouverture, dans n'importe quelle salle. |
| `poll:results` | `PollState` | Après chaque vote accepté, dans n'importe quelle salle. |
| `poll:closed` | `PollState` | À chaque clôture (manuelle ou automatique). |
| `rooms:stats` | `RoomStats[]` | À chaque changement de présence, vote, ouverture ou clôture. |

## État des exigences

Les exigences ont été vérifiées sur la pile Docker par des scripts socket.io (cas nominaux et cas de refus) et dans le navigateur avec plusieurs onglets.

| Exigence | État | Détail |
| --- | --- | --- |
| F1 Pseudo contrôlé à la connexion | ✅ Terminé | Absent, vide, trop long ou déjà pris : connexion refusée, raison affichée. |
| F2 Au moins 3 salles, une seule à la fois | ✅ Terminé | 3 salles ; changer de salle quitte la précédente. |
| F3 Liste des présents à jour | ✅ Terminé | Arrivée, départ, changement de salle et déconnexion. |
| F4 Espace animateur protégé par token | ✅ Terminé | Page `/moderator` séparée, token vérifié côté serveur (variable d'environnement), refus affiché. |
| F5 Ouverture d'un sondage | ✅ Terminé | Question + 2 à 4 choix ; confirmation ou refus motivé (invalide, déjà ouvert dans la salle). |
| F6 Clôture d'un sondage | ✅ Terminé | Plus aucun vote accepté ; la salle reçoit les résultats finaux, qui restent affichés. |
| F7 Sondage reçu à l'ouverture et par les arrivants | ✅ Terminé | `poll:opened` pour la salle, `poll:current` avec résultats actuels pour l'arrivant. |
| F8 Vote avec réponse directe | ✅ Terminé | Ack : accepté, ou refus motivé (clos, choix inconnu, hors de la salle, déjà voté). |
| F9 Résultats en direct pour la salle et l'animateur seulement | ✅ Terminé | Diffusion au canal de la salle et au namespace animateur ; les autres salles ne reçoivent rien. |
| F10 Un vote par pseudo et par sondage | ✅ Terminé | Vote rattaché au pseudo, conservé après déconnexion et retour. |
| B1 Reprise après coupure réseau | ✅ Terminé | Reconnexion automatique avec une clé de session : retour dans la salle, sondage en cours, résultats et choix voté. Sans la clé, le pseudo reste protégé. |
| B2 Durée de sondage | ✅ Terminé | Durée facultative (5 à 3600 s), clôture automatique par le serveur, compte à rebours chez les participants et l'animateur. |
| B3 Présents et votants par salle | ✅ Terminé | Mis à jour en direct dans l'espace animateur. |
| B4 Message privé à un participant | ✅ Terminé | Destinataire choisi parmi les présents d'une salle ; seul ce participant le reçoit. |

**Limite connue :** les données (sondages, votes, sessions) sont en mémoire, comme le permet le sujet. Un redémarrage du conteneur serveur les efface : un participant se reconnecte alors comme nouvel arrivant.
