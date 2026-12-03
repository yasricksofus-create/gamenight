// host.js -- Host client: create a room (or RECONNECT to it) and show the lobby.
//
// Reconnection: once a room is created, its code goes into the URL (?room=CODE)
// and the host token into this browser's storage. So a reload re-attaches to the
// SAME room instead of opening a new one. Starting a NEW game from the menu uses
// a URL WITHOUT ?room, so it creates a fresh room.

// WebSocket first (faster start), long-polling as a fallback for strict networks.
const socket = io({ transports: ["websocket", "polling"] });
window.socket = socket;

const params = new URLSearchParams(window.location.search);
const gameId = params.get("game");
const roomParam = (params.get("room") || "").toUpperCase();
const DEV = params.has("dev"); // captured now: the URL is rewritten after room creation
let devMode = DEV;             // can also be turned on live with Ctrl+Shift+B

const loadingEl = document.getElementById("loading");
const lobbyEl = document.getElementById("lobby");
const errorEl = document.getElementById("error");

function storedHostToken(code) {
  try { return localStorage.getItem("gn_host_" + code); } catch (e) { return null; }
}

// Decide, each time the socket connects, whether to create or reconnect.
function identify() {
  if (!gameId && !roomParam) { showError("Aucun jeu selectionne. Retourne a l'accueil."); return; }
  const tok = roomParam ? storedHostToken(roomParam) : null;
  if (roomParam && tok) socket.emit("host:reconnect", { code: roomParam, hostToken: tok });
  else socket.emit("host:createRoom", { gameId, avatar: window.PixelAvatar ? PixelAvatar.mine() : null });
}
socket.on("connect", identify);
if (socket.connected) identify();

// Fill the lobby scaffolding (code, game info, cheat console, start button).
function setupLobby(code, game) {
  currentCode = code;
  applyTheme(game.theme);
  // Pull in THIS game's board code (games/<id>/client/host.js) if not already.
  if (window.GameClient) GameClient.load(game.id, "host");
  document.getElementById("game-emoji").textContent = game.emoji;
  document.getElementById("game-name").textContent = game.name;
  document.getElementById("game-tagline").textContent = game.tagline;
  document.getElementById("room-code").textContent = code;
  document.getElementById("site-url").textContent = window.location.host;
  renderCheatConsole(game);
  if (window.JoinQR) JoinQR.draw(document.getElementById("join-qr"), code, 150);
  if (window.Reactions) Reactions.enable(game, "host");
  const startBtn = document.getElementById("start-btn");
  startBtn.classList.remove("hidden");
  document.getElementById("start-hint").textContent = "Lance quand tous les joueurs ont rejoint.";
  showBotButton();
  showSitButton(game);
}

// ----- The host screen plays too (games with meta.hostSeat) -----
// The screen logs into a profile and takes a seat like a phone: the game shows
// its controls on this screen too. Generic: the game decides what a seat does.
let hostSits = false;
if (window.GNProfile) GNProfile.auto(socket);
function showSitButton(game) {
  if (!game.hostSeat || document.getElementById("sit-btn")) return;
  const b = document.createElement("button");
  b.id = "sit-btn"; b.className = "start-btn"; b.style.marginTop = "8px";
  b.addEventListener("click", () => window.gnHostSit(!hostSits));
  document.getElementById("start-btn").insertAdjacentElement("afterend", b);
  syncSitButton();
}
// also called by a game's own screen (e.g. the Arena setup on the TV)
window.gnHostSit = async function (on) {
  if (!on) return socket.emit("host:sit", { on: false });
  if (window.GNProfile) {
    const prof = await GNProfile.ensure(socket, { cancel: true, title: "Jouer sur cet écran", why: "Connecte ton profil sur cet écran pour amener tes héros (ton code secret est dans « Mon profil » sur ton téléphone)." });
    if (!prof) return;
  }
  socket.emit("host:sit", { on: true });
};
function syncSitButton() {
  const b = document.getElementById("sit-btn");
  if (b) b.textContent = hostSits ? "🎮 Je joue sur cet écran ✓ (arrêter)" : "🎮 Je joue aussi sur cet écran";
}

// Dev/solo testing. Two ways in: open with ?dev=1, OR press Ctrl+Shift+B while in
// the lobby to reveal the "Add a bot" button (more reliable than the URL).
// Ctrl+Shift+F opens the feedback page. Both only matter to you, the host.
function showBotButton() {
  if (!devMode) return;
  const startBtn = document.getElementById("start-btn");
  if (!startBtn || document.getElementById("addbot-btn")) return;
  const b = document.createElement("button");
  b.id = "addbot-btn"; b.className = "start-btn"; b.style.marginTop = "8px";
  b.textContent = "🤖 Ajouter un bot (dev)";
  b.addEventListener("click", () => socket.emit("host:addBot"));
  startBtn.insertAdjacentElement("afterend", b);
}
window.addEventListener("keydown", (e) => {
  if (!e.ctrlKey || !e.shiftKey) return;
  const k = e.key.toLowerCase();
  if (k === "b") { e.preventDefault(); devMode = true; showBotButton(); }
  else if (k === "f") {
    e.preventDefault();
    // the admin page (rooms in progress + feedback); its password is FEEDBACK_KEY on Render
    window.open("/admin", "_blank");
  }
});

function showLobby() {
  loadingEl.classList.add("hidden");
  errorEl.classList.add("hidden");
  document.getElementById("game-root").classList.add("hidden");
  lobbyEl.classList.remove("hidden");
}
function showGame() {
  loadingEl.classList.add("hidden");
  lobbyEl.classList.add("hidden");
  document.getElementById("game-root").classList.remove("hidden");
}

// Fresh room created.
socket.on("room:created", ({ code, hostToken, game }) => {
  try { localStorage.setItem("gn_host_" + code, hostToken); } catch (e) {}
  // Put the code in the URL so a reload reconnects to THIS room.
  history.replaceState(null, "", "?game=" + encodeURIComponent(gameId) + "&room=" + code);
  setupLobby(code, game);
  showLobby();
});

// Reconnected to an existing room (after a reload / network blip).
socket.on("host:reconnected", ({ code, game, inGame }) => {
  setupLobby(code, game);
  if (inGame) showGame(); else showLobby();
});

// The stored room no longer exists -> make a fresh one.
socket.on("host:reconnectFailed", () => {
  try { localStorage.removeItem("gn_host_" + roomParam); } catch (e) {}
  socket.emit("host:createRoom", { gameId, avatar: window.PixelAvatar ? PixelAvatar.mine() : null });
});

document.getElementById("start-btn").addEventListener("click", () => socket.emit("host:startGame"));
socket.on("game:error", ({ message }) => { document.getElementById("start-hint").textContent = message; });
socket.on("game:started", showGame);

function renderCheatConsole(game) {
  const panel = document.getElementById("cheat-console");
  const buttons = document.getElementById("cheat-buttons");
  buttons.innerHTML = "";
  if (!game.cheats || game.cheats.length === 0) { panel.classList.add("hidden"); return; }
  game.cheats.forEach((cheat) => {
    const btn = document.createElement("button");
    btn.className = "cheat-btn";
    btn.innerHTML = `<span class="cheat-btn-emoji">${cheat.emoji || "✨"}</span> ${cheat.label}`;
    btn.addEventListener("click", () => socket.emit("host:cheat", { cheatId: cheat.id }));
    buttons.appendChild(btn);
  });
  panel.classList.remove("hidden");
}

socket.on("game:cheat", ({ cheat }) => showCheatEffect(cheat));

let knownPlayers = null;
let currentCode = roomParam;
socket.on("room:playersUpdate", ({ players }) => {
  renderPlayerList(players, { host: true, onKick: kick, onTransfer: transfer });
  hostSits = players.some((p) => p.hostSeat);
  window.gnHostSits = hostSits;
  syncSitButton();
  // "3 / 4 prêts": a hint for the host, never blocking
  const humans = players.filter((p) => !p.isBot && !p.spectator);
  const ready = humans.filter((p) => p.ready).length;
  const hint = document.getElementById("start-hint");
  if (hint && !document.getElementById("lobby").classList.contains("hidden") && humans.length) {
    hint.textContent = ready === humans.length ? "Tout le monde est prêt !" : ready + " / " + humans.length + " prêts — tu peux lancer quand tu veux.";
  }
  // "👋 Léa est arrivée !" on the shared screen when someone new joins
  const names = players.map((p) => p.name);
  if (knownPlayers) players.filter((p) => !knownPlayers.includes(p.name) && !p.isBot).forEach((p) => welcome(p));
  knownPlayers = names;
});
// ✕ next to a player: a first tap asks "Sûr ?", the second removes them.
function kick(p, btn) {
  if (!btn.dataset.armed) {
    btn.dataset.armed = "1"; btn.textContent = "Sûr ?";
    setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = "✕"; } }, 3000);
    return;
  }
  socket.emit("host:kick", { seatId: p.id });
}
// 👑 next to a player: their phone gets a button that opens the host screen.
function transfer(p) {
  socket.emit("host:transfer", { seatId: p.id });
}
socket.on("host:offerSent", ({ name }) => {
  const h = document.getElementById("start-hint");
  if (h) h.textContent = "👑 " + name + " a reçu un bouton pour prendre l'écran host. Cet écran s'arrêtera quand il l'ouvrira.";
});
socket.on("host:transferred", () => {
  try { localStorage.removeItem("gn_host_" + (currentCode || roomParam)); } catch (e) {}
  window.gnReplaced = true; socket.disconnect();
  showError("L'écran host a été passé à un joueur : c'est son appareil qui affiche la partie maintenant.");
});
// Back to the lobby (game stopped) or another game in the same room: the page
// RELOADS. It reconnects to the same room by itself (the key is kept), and every
// trace of the previous game (its banners, panels, sounds) is gone for sure.
socket.on("game:stopped", () => { window.gnReplaced = true; location.reload(); });
socket.on("room:gameChanged", ({ game }) => {
  history.replaceState(null, "", "?game=" + encodeURIComponent(game.id) + "&room=" + (currentCode || roomParam));
  window.gnReplaced = true; location.reload();
});

function welcome(p) {
  const t = document.createElement("div");
  t.className = "gn-welcome";
  if (window.PixelAvatar && p.avatar) { const im = document.createElement("img"); im.src = PixelAvatar.url(p.avatar); im.className = "px-av"; im.width = im.height = 34; t.appendChild(im); }
  t.appendChild(document.createTextNode(" 👋 " + p.name + " a rejoint la partie !"));
  document.body.appendChild(t);
  setTimeout(() => t.classList.add("out"), 2600);
  setTimeout(() => t.remove(), 3200);
}

// ----- the host's own avatar (used when the host plays too) -----
function showHostAvatar() {
  const img = document.getElementById("host-avatar");
  if (img && window.PixelAvatar) img.src = PixelAvatar.url(PixelAvatar.mine());
}
window.editMyAvatar = function () {
  if (!window.AvatarCreator) return;
  AvatarCreator.open({
    title: "Mon avatar (host)",
    value: PixelAvatar.mine(),
    onSave: (a) => { PixelAvatar.save(a); socket.emit("host:setAvatar", { avatar: a }); showHostAvatar(); },
  });
};
document.getElementById("edit-avatar").addEventListener("click", () => window.editMyAvatar());
showHostAvatar();

// Leave the room on purpose -> stop auto-reconnect and go back to the menu.
const leaveBtn = document.getElementById("leave-btn");
if (leaveBtn) leaveBtn.addEventListener("click", () => {
  socket.emit("host:leave");
  try { localStorage.removeItem("gn_host_" + (roomParam || document.getElementById("room-code").textContent)); } catch (e) {}
  window.location.href = "/";
});

socket.on("room:closed", ({ message }) => showError(message || "La salle est fermee."));
socket.on("room:error", ({ message }) => showError(message));

function showError(message) {
  loadingEl.classList.add("hidden");
  lobbyEl.classList.add("hidden");
  document.getElementById("game-root").classList.add("hidden");
  errorEl.innerHTML = "";
  const p = document.createElement("p");
  p.textContent = message;
  const a = document.createElement("a");
  a.href = "/"; a.className = "back-link"; a.textContent = "← Retour a l'accueil";
  errorEl.appendChild(p); errorEl.appendChild(a);
  errorEl.classList.remove("hidden");
}
