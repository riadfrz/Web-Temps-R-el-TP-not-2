const $ = (id) => document.getElementById(id);

const ui = {
  status: $("status"),
  auth: $("auth"),
  authForm: $("auth-form"),
  token: $("token"),
  authError: $("auth-error"),
  dashboard: $("dashboard"),
  logout: $("logout"),
  openForm: $("open-form"),
  openRoom: $("open-room"),
  openQuestion: $("open-question"),
  openFeedback: $("open-feedback"),
  closeFeedback: $("close-feedback"),
  roomPolls: $("room-polls"),
};

// Dernier sondage connu par salle.
const state = { socket: null, rooms: [], polls: new Map() };

function feedback(el, message, ok) {
  el.textContent = message;
  el.className = ok ? "success" : "error";
  el.hidden = !message;
}

function setStatus(text, kind) {
  ui.status.textContent = text;
  ui.status.dataset.kind = kind;
}

function renderRoomPolls() {
  ui.roomPolls.replaceChildren(
    ...state.rooms.map((room) => {
      const box = document.createElement("article");
      box.className = "room-poll";
      const header = document.createElement("div");
      header.className = "row between";
      const title = document.createElement("h3");
      title.textContent = room;
      header.append(title);

      const pollState = state.polls.get(room);
      const body = document.createElement("div");
      if (!pollState) {
        const empty = document.createElement("p");
        empty.className = "muted";
        empty.textContent = "Aucun sondage.";
        body.append(empty);
      } else {
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.dataset.open = String(pollState.poll.open);
        badge.textContent = pollState.poll.open ? "Ouvert" : "Clos";
        header.append(badge);
        const question = document.createElement("p");
        const strong = document.createElement("strong");
        strong.textContent = pollState.poll.question;
        question.append(strong);
        const results = document.createElement("div");
        window.renderPollResults(results, pollState);
        body.append(question, results);
        if (pollState.poll.open) {
          const close = document.createElement("button");
          close.type = "button";
          close.className = "secondary";
          close.textContent = "Clore le sondage";
          close.addEventListener("click", () => closePoll(room));
          body.append(close);
        }
      }
      box.append(header, body);
      return box;
    }),
  );
}

function upsertPoll(pollState) {
  state.polls.set(pollState.poll.room, pollState);
  renderRoomPolls();
}

function closePoll(room) {
  state.socket.emit("poll:close", room, (res) => {
    if (!res.ok) return feedback(ui.closeFeedback, res.error, false);
    feedback(ui.closeFeedback, `Sondage clos dans « ${room} ».`, true);
    upsertPoll(res.data);
  });
}

function showAuth(errorMessage) {
  ui.dashboard.hidden = true;
  ui.auth.hidden = false;
  ui.authError.textContent = errorMessage || "";
  ui.authError.hidden = !errorMessage;
}

function connect(token) {
  setStatus("connexion…", "pending");
  const socket = io(`${window.APP_CONFIG.serverUrl}/moderator`, {
    transports: ["websocket"],
    auth: { token },
  });
  state.socket = socket;

  socket.on("connect", () => setStatus("connecté", "ok"));

  // F4 : refus du token affiché dans le navigateur.
  socket.on("connect_error", (err) => {
    if (!socket.active) {
      setStatus("refusé", "error");
      showAuth(`Accès refusé : ${err.message}`);
      socket.disconnect();
      sessionStorage.removeItem("moderatorToken");
    } else {
      setStatus("serveur injoignable, nouvelle tentative…", "error");
    }
  });

  socket.on("disconnect", (reason) => {
    setStatus(reason === "io client disconnect" ? "déconnecté" : "connexion perdue…", "error");
  });

  socket.on("moderator:welcome", (welcome) => {
    sessionStorage.setItem("moderatorToken", token);
    state.rooms = welcome.rooms;
    state.polls = new Map(welcome.polls.map((p) => [p.poll.room, p]));
    ui.openRoom.replaceChildren(
      ...welcome.rooms.map((room) => {
        const option = document.createElement("option");
        option.value = room;
        option.textContent = room;
        return option;
      }),
    );
    ui.auth.hidden = true;
    ui.dashboard.hidden = false;
    renderRoomPolls();
  });

  socket.on("poll:opened", upsertPoll);
  socket.on("poll:results", upsertPoll);
  socket.on("poll:closed", upsertPoll);
}

ui.authForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (state.socket) state.socket.disconnect();
  connect(ui.token.value);
});

// F5 : ouverture d'un sondage ; le serveur confirme ou refuse avec la raison.
ui.openForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const choices = [...document.querySelectorAll(".choice")]
    .map((input) => input.value.trim())
    .filter((value) => value.length > 0);
  const input = { room: ui.openRoom.value, question: ui.openQuestion.value, choices };
  state.socket.emit("poll:open", input, (res) => {
    if (!res.ok) return feedback(ui.openFeedback, `Refusé : ${res.error}`, false);
    feedback(ui.openFeedback, `Sondage ouvert dans « ${res.data.poll.room} ».`, true);
    upsertPoll(res.data);
    ui.openQuestion.value = "";
    document.querySelectorAll(".choice").forEach((c) => { c.value = ""; });
  });
});

ui.logout.addEventListener("click", () => {
  state.socket.disconnect();
  state.socket = null;
  sessionStorage.removeItem("moderatorToken");
  showAuth("");
  setStatus("déconnecté", "idle");
});

const savedToken = sessionStorage.getItem("moderatorToken");
if (savedToken) connect(savedToken);
