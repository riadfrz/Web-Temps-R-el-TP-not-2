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
  notice: $("notice"),
  pollPanel: $("poll-panel"),
  pollQuestion: $("poll-question"),
  pollBadge: $("poll-badge"),
  pollResults: $("poll-results"),
  voteChoices: $("vote-choices"),
  myVote: $("my-vote"),
  voteFeedback: $("vote-feedback"),
  pollTimer: $("poll-timer"),
  pollTimerValue: $("poll-timer-value"),
  messagesPanel: $("messages-panel"),
  messages: $("messages"),
};

// poll : dernier sondage de la salle ; myChoice : choix voté par ce participant (ou null) ;
// deadline : échéance locale du sondage minuté (B2), ou null.
const state = { socket: null, pseudo: null, rooms: [], room: null, poll: null, myChoice: null, deadline: null };

// B2 : affichage du temps restant, rafraîchi chaque seconde.
function renderTimer() {
  ui.pollTimer.hidden = state.deadline === null;
  if (state.deadline !== null) ui.pollTimerValue.textContent = window.formatRemaining(state.deadline);
}
setInterval(renderTimer, 250);

// B1 : pseudo + clé de session conservés dans l'onglet pour reprendre après une coupure.
const SESSION_STORAGE_KEY = "participantSession";
const loadSavedSession = () => {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY));
  } catch {
    return null;
  }
};
const saveSession = (pseudo, sessionKey) =>
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ pseudo, sessionKey }));
const clearSavedSession = () => sessionStorage.removeItem(SESSION_STORAGE_KEY);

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
  state.deadline = window.localDeadline(pollState);
  renderTimer();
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

function showNotice(message) {
  ui.notice.textContent = message;
  ui.notice.hidden = !message;
}

function connect(pseudo, sessionKey) {
  showError(ui.loginError, "");
  showNotice("");
  setStatus("connexion…", "pending");
  const credentials = { pseudo, sessionKey: sessionKey || null };
  const socket = io(window.APP_CONFIG.serverUrl, {
    transports: ["websocket"],
    // Fonction rappelée à chaque (re)connexion : envoie toujours la clé de session la plus récente.
    auth: (cb) => cb({ ...credentials }),
  });
  state.socket = socket;
  state.credentials = credentials;

  socket.on("connect", () => setStatus("connecté", "ok"));

  // F1 : le serveur refuse le pseudo → on affiche la raison.
  socket.on("connect_error", (err) => {
    if (!socket.active) {
      // Refus explicite du serveur (middleware) : pas de reconnexion automatique.
      setStatus("refusé", "error");
      clearSavedSession();
      showLogin(`Connexion refusée : ${err.message}`);
      socket.disconnect();
    } else {
      setStatus("serveur injoignable, nouvelle tentative…", "error");
    }
  });

  socket.on("disconnect", (reason) => {
    if (reason === "io client disconnect") return setStatus("déconnecté", "idle");
    if (reason === "io server disconnect") {
      // Le serveur a fermé ce socket : la session a été reprise par une autre connexion.
      setStatus("déconnecté", "error");
      clearSavedSession();
      showLogin("Votre session a été reprise dans une autre fenêtre.");
      return;
    }
    // Coupure réseau : socket.io se reconnecte seul, avec la clé de session (B1).
    setStatus("connexion perdue, reconnexion…", "pending");
    showNotice("Connexion perdue… reconnexion automatique en cours.");
  });

  socket.on("session", (session) => {
    credentials.pseudo = session.pseudo;
    credentials.sessionKey = session.sessionKey;
    saveSession(session.pseudo, session.sessionKey);
    state.pseudo = session.pseudo;
    state.rooms = session.rooms;
    ui.me.textContent = session.pseudo;
    ui.login.hidden = true;
    ui.lobby.hidden = false;
    // B1 : salle restaurée par le serveur (le sondage arrive ensuite via poll:current).
    setRoom(session.room);
    if (session.resumed) {
      showNotice(session.room ? `Reconnecté : vous êtes de retour dans « ${session.room} ».` : "Reconnecté.");
    } else {
      showNotice("");
      // Nouvelle session : on n'affiche pas les messages destinés à un pseudo précédent.
      ui.messages.replaceChildren();
      ui.messagesPanel.hidden = true;
    }
  });

  socket.on("room:presence", (presence) => {
    if (presence.room === state.room) renderPresence(presence);
  });

  // F7 : sondage de la salle à l'arrivée (avec résultats actuels et mon vote éventuel).
  socket.on("poll:current", (pollState) => {
    setPoll(pollState, pollState ? pollState.myChoice : null);
  });

  // B4 : message privé de l'animateur, reçu par ce seul participant.
  socket.on("message:private", (message) => {
    const li = document.createElement("li");
    const time = document.createElement("time");
    time.textContent = new Date(message.sentAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    const text = document.createElement("span");
    text.textContent = message.text;
    li.append(time, text);
    ui.messages.prepend(li);
    ui.messagesPanel.hidden = false;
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
  // Même onglet, même pseudo : on réutilise la clé pour retrouver sa session.
  const saved = loadSavedSession();
  const pseudo = ui.pseudo.value;
  connect(pseudo, saved && saved.pseudo === pseudo.trim() ? saved.sessionKey : null);
});

ui.leave.addEventListener("click", () => {
  state.socket.emit("room:leave", (res) => {
    if (res.ok) setRoom(null);
  });
});

ui.logout.addEventListener("click", () => {
  state.socket.disconnect();
  state.socket = null;
  clearSavedSession();
  showLogin("");
  showNotice("");
  setStatus("déconnecté", "idle");
});

// B1 : reprise automatique (rechargement de la page dans le même onglet).
const savedSession = loadSavedSession();
if (savedSession && savedSession.pseudo && savedSession.sessionKey) {
  ui.pseudo.value = savedSession.pseudo;
  connect(savedSession.pseudo, savedSession.sessionKey);
}
