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
};

const state = { socket: null, pseudo: null, rooms: [], room: null };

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

function renderPoll(pollState) {
  ui.pollPanel.hidden = pollState === null;
  if (pollState === null) return;
  ui.pollQuestion.textContent = pollState.poll.question;
  ui.pollBadge.textContent = pollState.poll.open ? "Ouvert" : "Clos · résultats finaux";
  ui.pollBadge.dataset.open = String(pollState.poll.open);
  window.renderPollResults(ui.pollResults, pollState);
}

function setRoom(room) {
  if (room !== state.room) renderPoll(null);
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

  // F6 : le sondage de la salle est clos → résultats finaux.
  socket.on("poll:closed", (pollState) => {
    if (pollState.poll.room === state.room) renderPoll(pollState);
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
