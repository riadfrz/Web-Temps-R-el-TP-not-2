const statusEl = document.getElementById("status");

const socket = io(window.APP_CONFIG.serverUrl, { transports: ["websocket"] });

socket.on("connect", () => {
  statusEl.textContent = "connecté";
});
socket.on("disconnect", () => {
  statusEl.textContent = "déconnecté";
});
socket.on("connect_error", (err) => {
  statusEl.textContent = `erreur : ${err.message}`;
});
