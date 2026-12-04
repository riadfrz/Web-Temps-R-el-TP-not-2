// Affichage partagé d'un sondage et de ses résultats (participant et animateur).
window.renderPollResults = function renderPollResults(container, state, highlightChoice) {
  const { poll, results, totalVotes } = state;
  const rows = poll.choices.map((choice) => {
    const count = results[choice] || 0;
    const pct = totalVotes === 0 ? 0 : Math.round((count / totalVotes) * 100);
    const row = document.createElement("li");
    row.className = choice === highlightChoice ? "result mine" : "result";
    const label = document.createElement("div");
    label.className = "result-label";
    const name = document.createElement("span");
    name.textContent = choice;
    const value = document.createElement("span");
    value.textContent = `${count} vote${count > 1 ? "s" : ""} · ${pct} %`;
    label.append(name, value);
    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("div");
    fill.className = "bar-fill";
    fill.style.width = `${pct}%`;
    bar.append(fill);
    row.append(label, bar);
    return row;
  });
  const list = document.createElement("ul");
  list.className = "results";
  list.append(...rows);
  const total = document.createElement("p");
  total.className = "muted";
  total.textContent = `${totalVotes} vote${totalVotes > 1 ? "s" : ""} au total`;
  container.replaceChildren(list, total);
};

// B2 : compte à rebours. Le serveur envoie le temps restant (remainingMs) ;
// on le convertit en échéance locale pour ne pas dépendre de l'horloge du navigateur.
window.localDeadline = function localDeadline(pollState) {
  return pollState && pollState.poll.open && pollState.remainingMs !== null
    ? Date.now() + pollState.remainingMs
    : null;
};

window.formatRemaining = function formatRemaining(deadline) {
  const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const m = Math.floor(seconds / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return seconds === 0 ? "clôture en cours…" : `${m}:${s}`;
};
