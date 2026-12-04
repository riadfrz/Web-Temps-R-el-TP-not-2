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
  openDuration: $("open-duration"),
  openFeedback: $("open-feedback"),
  closeFeedback: $("close-feedback"),
  roomPolls: $("room-polls"),
  messageForm: $("message-form"),
  messageRoom: $("message-room"),
  messageTo: $("message-to"),
  messageText: $("message-text"),
  messageSend: $("message-send"),
  messageFeedback: $("message-feedback"),
};

// B4 : liste des destinataires possibles = présents de la salle choisie.
function renderRecipients() {
  const s = state.stats.get(ui.messageRoom.value);
  const members = s ? s.members : [];
  const previous = ui.messageTo.value;
  ui.messageTo.replaceChildren(
    ...members.map((pseudo) => {
      const option = document.createElement("option");
      option.value = pseudo;
      option.textContent = pseudo;
      return option;
    }),
  );
  if (members.length === 0) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Aucun présent";
    ui.messageTo.append(option);
  } else if (members.includes(previous)) {
    ui.messageTo.value = previous;
  }
  ui.messageSend.disabled = members.length === 0;
}

// Dernier sondage connu par salle.
// stats : présents et votants par salle (B3).
// deadlines : échéance locale des sondages minutés, par salle (B2).
const state = { socket: null, rooms: [], polls: new Map(), stats: new Map(), deadlines: new Map() };

// B2 : mise à jour des comptes à rebours sans tout redessiner.
setInterval(() => {
  document.querySelectorAll("[data-timer-room]").forEach((el) => {
    const deadline = state.deadlines.get(el.dataset.timerRoom);
    if (deadline) el.textContent = `Temps restant : ${window.formatRemaining(deadline)}`;
  });
}, 250);

const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

function statsLine(room) {
  const s = state.stats.get(room);
  const line = document.createElement("p");
  line.className = "room-stats";
  if (!s) return line;
  const present = document.createElement("span");
  present.className = "stat";
  present.textContent = plural(s.present, "présent");
  line.append(present);
  if (s.pollId !== null) {
    const voted = document.createElement("span");
    voted.className = "stat";
    voted.textContent = `${s.votedPresent}/${s.present} ${s.votedPresent > 1 ? "ont" : "a"} voté`;
    line.append(voted);
    if (s.totalVotes !== s.votedPresent) {
      const total = document.createElement("span");
      total.className = "muted";
      total.textContent = `(${plural(s.totalVotes, "vote")} au total)`;
      line.append(total);
    }
  }
  return line;
}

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
      body.append(statsLine(room));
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
        body.append(question);
        const deadline = state.deadlines.get(room);
        if (pollState.poll.open && deadline) {
          const timer = document.createElement("p");
          timer.className = "timer";
          timer.dataset.timerRoom = room;
          timer.textContent = `Temps restant : ${window.formatRemaining(deadline)}`;
          body.append(timer);
        }
        body.append(results);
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
  const deadline = window.localDeadline(pollState);
  if (deadline === null) state.deadlines.delete(pollState.poll.room);
  else state.deadlines.set(pollState.poll.room, deadline);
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
    state.deadlines = new Map();
    welcome.polls.forEach((p) => {
      const deadline = window.localDeadline(p);
      if (deadline !== null) state.deadlines.set(p.poll.room, deadline);
    });
    state.stats = new Map(welcome.stats.map((s) => [s.room, s]));
    const roomOptions = () =>
      welcome.rooms.map((room) => {
        const option = document.createElement("option");
        option.value = room;
        option.textContent = room;
        return option;
      });
    ui.openRoom.replaceChildren(...roomOptions());
    ui.messageRoom.replaceChildren(...roomOptions());
    renderRecipients();
    ui.auth.hidden = true;
    ui.dashboard.hidden = false;
    renderRoomPolls();
  });

  socket.on("poll:opened", upsertPoll);
  socket.on("poll:results", upsertPoll);

  // B3 : présents et votants par salle, en direct.
  socket.on("rooms:stats", (stats) => {
    state.stats = new Map(stats.map((s) => [s.room, s]));
    renderRoomPolls();
    renderRecipients();
  });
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
  const durationText = ui.openDuration.value.trim();
  const input = {
    room: ui.openRoom.value,
    question: ui.openQuestion.value,
    choices,
    durationSeconds: durationText === "" ? null : Number(durationText),
  };
  state.socket.emit("poll:open", input, (res) => {
    if (!res.ok) return feedback(ui.openFeedback, `Refusé : ${res.error}`, false);
    feedback(ui.openFeedback, `Sondage ouvert dans « ${res.data.poll.room} ».`, true);
    upsertPoll(res.data);
    ui.openQuestion.value = "";
    ui.openDuration.value = "";
    document.querySelectorAll(".choice").forEach((c) => { c.value = ""; });
  });
});

ui.messageRoom.addEventListener("change", renderRecipients);

// B4 : envoi d'un message à un seul participant ; le serveur confirme ou refuse.
ui.messageForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const input = { room: ui.messageRoom.value, pseudo: ui.messageTo.value, text: ui.messageText.value };
  state.socket.emit("message:send", input, (res) => {
    if (!res.ok) return feedback(ui.messageFeedback, `Refusé : ${res.error}`, false);
    feedback(ui.messageFeedback, `Message envoyé à « ${input.pseudo} ».`, true);
    ui.messageText.value = "";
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
