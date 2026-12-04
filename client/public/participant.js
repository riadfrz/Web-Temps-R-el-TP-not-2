const $ = (id) => document.getElementById(id);

const ui = {
  status: $("status"),
  login: $("login"),
  loginForm: $("login-form"),
  pseudo: $("pseudo"),
  loginError: $("login-error"),
  lobby: $("lobby"),
  me: $("me"),
  logout: $("logout"),
  rooms: $("rooms"),
  roomError: $("room-error"),
  roomPanel: $("room-panel"),
  roomTitle: $("room-title"),
  leave: $("leave"),
  members: $("members"),
  memberCount: $("member-count"),
  pollPanel: $("poll-panel"),
  pollQuestion: $("poll-question"),
  pollBadge: $("poll-badge"),
  pollResults: $("poll-results"),
  voteChoices: $("vote-choices"),
  myVote: $("my-vote"),
  voteFeedback: $("vote-feedback"),
};

// poll : dernier sondage de la salle ; myChoice : choix voté par ce participant (ou null).
const state = { socket: null, pseudo: null, rooms: [], room: null, poll: null, myChoice: null };

function showError(el, message) {
  el.textContent = message;
  el.hidden = !message;
}

function setStatus(text, kind) {
  ui.status.textContent = text;
  ui.status.dataset.kind = kind;
}

function renderRooms() {
  ui.rooms.replaceChildren(
    ...state.rooms.map((room) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = room;
      btn.className = room === state.room ? "room active" : "room";
      btn.setAttribute("aria-pressed", String(room === state.room));
      btn.addEventListener("click", () => joinRoom(room));
      return btn;
    }),
  );
}

function renderPresence(presence) {
  ui.roomTitle.textContent = presence.room;
  ui.memberCount.textContent = String(presence.members.length);
  ui.members.replaceChildren(
    ...presence.members.map((pseudo) => {
      const li = document.createElement("li");
      li.textContent = pseudo === state.pseudo ? `${pseudo} (vous)` : pseudo;
      return li;
    }),
  );
}

function voteFeedback(message, ok) {
  ui.voteFeedback.textContent = message;
  ui.voteFeedback.className = ok ? "success" : "error";
  ui.voteFeedback.hidden = !message;
}

function renderPoll() {
  const pollState = state.poll;
  ui.pollPanel.hidden = pollState === null;
  if (pollState === null) return;
  const { poll } = pollState;
  ui.pollQuestion.textContent = poll.question;
  ui.pollBadge.textContent = poll.open ? "Ouvert" : "Clos · résultats finaux";
  ui.pollBadge.dataset.open = String(poll.open);

  // Boutons de vote : seulement si le sondage est ouvert et que le participant n'a pas voté.
  const canVote = poll.open && state.myChoice === null;
  ui.voteChoices.hidden = !canVote;
  ui.voteChoices.replaceChildren(
    ...(canVote
      ? poll.choices.map((choice) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "vote";
          btn.textContent = choice;
          btn.addEventListener("click", () => vote(poll.id, choice));
          return btn;
        })
      : []),
  );
  ui.myVote.hidden = state.myChoice === null;
  ui.myVote.textContent = state.myChoice === null ? "" : `Votre vote : ${state.myChoice}`;
  window.renderPollResults(ui.pollResults, pollState, state.myChoice);
}

// Met à jour le sondage affiché ; myChoice n'est fourni que par les messages personnels.
function setPoll(pollState, myChoice) {
  const isNewPoll = !state.poll || !pollState || state.poll.poll.id !== pollState.poll.id;
  if (isNewPoll) voteFeedback("", true);
  if (myChoice !== undefined) state.myChoice = myChoice;
  else if (isNewPoll) state.myChoice = null;
  state.poll = pollState;
  renderPoll();
}

// F8 : le serveur répond directement (vote accepté ou refus motivé).
function vote(pollId, choice) {
  state.socket.emit("vote:cast", { pollId, choice }, (res) => {
    if (!res.ok) return voteFeedback(`Vote refusé : ${res.error}`, false);
    voteFeedback("Vote accepté, merci !", true);
    setPoll(res.data, res.data.myChoice);
  });
}

function setRoom(room) {
  if (room !== state.room) setPoll(null);
  state.room = room;
  ui.roomPanel.hidden = room === null;
  renderRooms();
}

function joinRoom(room) {
  showError(ui.roomError, "");
  state.socket.emit("room:join", room, (res) => {
    if (!res.ok) return showError(ui.roomError, res.error);
    setRoom(res.data.room);
    renderPresence(res.data);
  });
}

function showLogin(errorMessage) {
  ui.lobby.hidden = true;
  ui.login.hidden = false;
  showError(ui.loginError, errorMessage || "");
  state.pseudo = null;
  setRoom(null);
}

function connect(pseudo) {
  showError(ui.loginError, "");
  setStatus("connexion…", "pending");
  const socket = io(window.APP_CONFIG.serverUrl, {
    transports: ["websocket"],
    auth: { pseudo },
  });
  state.socket = socket;

  socket.on("connect", () => setStatus("connecté", "ok"));

  // F1 : le serveur refuse le pseudo → on affiche la raison.
  socket.on("connect_error", (err) => {
    if (!socket.active) {
      // Refus explicite du serveur (middleware) : pas de reconnexion automatique.
      setStatus("refusé", "error");
      showLogin(`Connexion refusée : ${err.message}`);
      socket.disconnect();
    } else {
      setStatus("serveur injoignable, nouvelle tentative…", "error");
    }
  });

  socket.on("disconnect", (reason) => {
    setStatus(reason === "io client disconnect" ? "déconnecté" : "connexion perdue…", "error");
  });

  socket.on("session", (session) => {
    state.pseudo = session.pseudo;
    state.rooms = session.rooms;
    ui.me.textContent = session.pseudo;
    ui.login.hidden = true;
    ui.lobby.hidden = false;
    setRoom(null);
  });

  socket.on("room:presence", (presence) => {
    if (presence.room === state.room) renderPresence(presence);
  });

  // F7 : sondage de la salle à l'arrivée (avec résultats actuels et mon vote éventuel).
  socket.on("poll:current", (pollState) => {
    setPoll(pollState, pollState ? pollState.myChoice : null);
  });

  // F7 : ouverture d'un sondage dans ma salle.
  socket.on("poll:opened", (pollState) => {
    if (pollState.poll.room === state.room) setPoll(pollState, null);
  });

  // F9 : résultats en direct.
  socket.on("poll:results", (pollState) => {
    if (pollState.poll.room === state.room) setPoll(pollState);
  });

  // F6 : le sondage de la salle est clos → résultats finaux.
  socket.on("poll:closed", (pollState) => {
    if (pollState.poll.room === state.room) setPoll(pollState);
  });
}

ui.loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (state.socket) state.socket.disconnect();
  connect(ui.pseudo.value);
});

ui.leave.addEventListener("click", () => {
  state.socket.emit("room:leave", (res) => {
    if (res.ok) setRoom(null);
  });
});

ui.logout.addEventListener("click", () => {
  state.socket.disconnect();
  state.socket = null;
  showLogin("");
  setStatus("déconnecté", "idle");
});
