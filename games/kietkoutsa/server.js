// games/kietkoutsa/server.js -- "Kietkoutsa Reborn" ("qui ecoute ca ?").
//
// Players secretly pick songs (through the engine's music service). Each round a
// song plays while everyone votes for WHO picked it.
//
// PHASES:  settings -> submit -> playing <-> reveal -> ended
//
// What this file adds on top of the original game:
//   modes (classic / usurp / truebluff / mashup), blind mode + blind-test guesses,
//   imposed theme, confidence bets, jokers, hints, live vote trend, final round x2,
//   2-suspect vote for big groups, speed bonus, combos, two rankings, badges,
//   confusion matrix, submit timer, anti-duplicate, secret notes, explicit filter,
//   synced start, early end, auto-next, song ratings, "wrapped" stats, tournament,
//   host-plays-or-not, custom avatars, late join, smarter bots, safe leave.
//
// Players are ALWAYS identified by their stable seatId. Owners stay secret in
// the public state until the round's reveal.

const D = require("./data");
const { CFG, SETTINGS, JOKERS, defaultSettings, cleanSetting, revealAnimMs } = require("./config");
const { shuffle, pick, fuzzyEq, artistMatch, trackKey, sameTrack } = require("./util");
const { computeFinal: computeFinalRaw } = require("./final");
const makeBots = require("./bots");

const HOST_SEAT = "__host__"; // the host's seat when the host plays too
const MIN_PLAYERS = 2;        // engine check (phones); we need 3 PARTICIPANTS to begin

// ---------- who is who ----------
function seatOf(room, id) { return (room.players || []).find((x) => x.seatId === id); }
function isBot(room, id) { const p = seatOf(room, id); return !!(p && p.isBot); }
function isConnected(api, id) { return id === HOST_SEAT ? true : api.connected(id); }
// Participants still in the game (not gone).
function active(s) { return s.players.filter((id) => !s.left[id]); }
// Who can own songs = active participants who did not arrive late.
function owners(s) { return active(s).filter((id) => !s.late[id]); }
// Who may vote this round = active participants.
function voters(s) { return active(s); }
// The suspects for one part of the round: possible owners + the real owner
// (kept even if they left mid-round, as a "ghost", so the round stays solvable).
function suspects(s, owner) {
  const list = owners(s);
  if (!list.includes(owner)) list.push(owner);
  return list;
}
function duoOn(s) {
  if (!s.round || s.round.parts.length !== 1) return false;
  if (s.settings.duo === "on") return true;
  if (s.settings.duo === "off") return false;
  return active(s).length >= 8; // "auto": big groups only
}
function tell(api, id, event, data) {
  if (id === HOST_SEAT) api.toHost(event, data);
  else api.toPlayer(id, event, data);
}
function toast(api, id, msg) { tell(api, id, "kkt:toast", { msg }); }

// only the bots' timers (they are re-armed after the timeline moves)
function clearBotTimers(s) { (s.botTimers || []).forEach(clearTimeout); s.botTimers = []; }
function clearTimers(s) {
  if (!s) return;
  Object.values(s.timers || {}).forEach((t) => clearTimeout(t));
  s.timers = {};
  (s.botTimers || []).forEach(clearTimeout);
  s.botTimers = [];
}

// ---------- seating ----------
function seatParticipant(s, id, name, opts) {
  opts = opts || {};
  if (!s.players.includes(id)) s.players.push(id);
  delete s.left[id];
  s.names[id] = name;
  // the avatar is the player's own pixel-art face, managed by the engine
  if (opts.avatar) s.avatars[id] = opts.avatar;
  else if (!(id in s.avatars)) s.avatars[id] = null;
  if (s.scores[id] == null) s.scores[id] = 0;
  s.det[id] = s.det[id] || 0; s.cam[id] = s.cam[id] || 0;
  s.streak[id] = s.streak[id] || 0;
  s.jokersUsed[id] = s.jokersUsed[id] || {};
  s.stats[id] = s.stats[id] || { correct: 0, voted: 0, sheep: 0, fast: 0, betLoss: 0, blind: 0, maxStreak: 0, ownRounds: 0, ownFound: 0, ownVoters: 0 };
  if (opts.late) s.late[id] = true;
}

// bots get the few game functions they need (defined below; hoisted)
const { fillBots, scheduleBotVotes, botRatings } = makeBots({
  owners, voters, suspects, duoOn, isBot, allSubs,
  afterVote: (api, room) => afterVote(api, room), rate: (...a) => rate(...a), broadcast: (...a) => broadcast(...a),
});
function computeFinal(s) {
  computeFinalRaw(s, ratingOf);
  // the recap is built: free what is no longer needed (big track lists)
  s.queue = []; s.subs = {}; s.plMeta = {}; s.round = null; s.trackScores = []; s.conf = {};
}

// ---------- submissions ----------
// Playlist mode: each player's "songs" are a few tracks drawn from their Deezer
// playlist (loaded in one go); 2 playable tracks are enough to take part.
const isPl = (s) => s.settings.mode === "playlist";
const PL_SONGS = 6;      // songs in one playlist round
const PL_MAX = 42;       // songs kept per playlist (a multiple of 6)
const PL_TRIES = 2;      // tries per player per round
const needSubs = (s) => (isPl(s) ? PL_SONGS : s.settings.perPlayer);
// Playlist round timeline, computed from the clock (so the engine's pause, which
// shifts startsAt, moves everything): each song = listen (songMs) then decide (decMs).
function plClock(s, now) {
  const r = s.round, step = r.plSong + r.plDec, el = (now || Date.now()) - s.startsAt;
  if (el < 0) return { step: 0, deciding: false, stepEnd: s.startsAt + step };
  const i = Math.min(PL_SONGS - 1, Math.floor(el / step));
  return { step: i, deciding: el - i * step >= r.plSong, stepEnd: s.startsAt + (i + 1) * step };
}
function allSubs(s) {
  const out = [];
  Object.values(s.subs).forEach((l) => (l || []).forEach((t) => out.push(t)));
  return out;
}
function submitReady(api, s) {
  return owners(s).every((id) =>
    !isConnected(api, id) || (s.subs[id] || []).length >= needSubs(s));
}
// Builds the list of rounds. Avoids the same owner twice in a row; in Mashup,
// pairs two songs of two DIFFERENT owners in each round.
function buildQueue(s) {
  if (isPl(s)) {
    const stock = {};
    owners(s).forEach((id) => { if ((s.subs[id] || []).length >= PL_SONGS) stock[id] = shuffle(s.subs[id].slice()); });
    const max = s.settings.plRounds || Infinity, out = [];
    while (out.length < max) {
      const can = Object.keys(stock).filter((id) => stock[id].length >= PL_SONGS);
      if (!can.length) break;
      const id = pick(can), six = stock[id].splice(0, PL_SONGS); // random playlist (may repeat), never a song twice
      out.push({ parts: [{ owner: id, track: six[0] }], pl6: six, pl: s.plMeta[id] || { title: "Playlist", link: "" } });
    }
    return out;
  }
  const items = [];
  owners(s).forEach((id) => (s.subs[id] || []).forEach((t, k) => items.push({ owner: id, track: t, k })));
  let list = shuffle(items);
  for (let i = 1; i < list.length; i++) { // spread owners apart
    if (list[i].owner === list[i - 1].owner) {
      const j = list.findIndex((x, k) => k > i && x.owner !== list[i - 1].owner);
      if (j > 0) [list[i], list[j]] = [list[j], list[i]];
    }
  }
  // each player's songs keep THEIR order (song 1 before song 2): the shuffle only
  // decides whose turn it is; each owner's songs are then handed out in order
  const mine = {};
  owners(s).forEach((id) => (mine[id] = (s.subs[id] || []).slice()));
  list = list.map((x) => ({ owner: x.owner, track: mine[x.owner].shift() }));
  if (s.settings.mode !== "mashup") return list.map((x) => ({ parts: [x] }));
  const rounds = [];
  const pool = list.slice();
  while (pool.length) {
    const a = pool.shift();
    const j = pool.findIndex((x) => x.owner !== a.owner);
    if (j >= 0) rounds.push({ parts: [a, pool.splice(j, 1)[0]] });
    else rounds.push({ parts: [a] });
  }
  return rounds;
}
function assignTargets(s) { // usurp: everyone gets someone else to imitate
  const ids = owners(s);
  s.targets = {};
  if (ids.length < 2) return;
  const sh = shuffle(ids);
  sh.forEach((id, i) => (s.targets[id] = sh[(i + 1) % sh.length])); // a cycle: nobody gets themselves
}

function startRounds(api, room, force) {
  const s = room.gameState;
  if (s.phase !== "submit") return false;
  if (!force && !submitReady(api, s)) return false;
  if (allSubs(s).length < 2) { // forcing with 0 or 1 song makes no sense
    toast(api, HOST_SEAT, "Il faut au moins 2 sons proposés pour lancer.");
    return "few";
  }
  // Anyone who did not finish is simply skipped (their partial picks still count).
  const queue = buildQueue(s);
  if (!queue.length) {
    s.phase = "ended"; s.endReason = "Personne n'a proposé de son.";
    clearTimers(s); computeFinal(s); broadcast(api, room);
    return true;
  }
  clearTimeout(s.timers.submit);
  s.queue = queue;
  s.idx = 0;
  startRound(api, room);
  return true;
}

// ---------- rounds ----------
function startRound(api, room) {
  const s = room.gameState;
  clearTimers(s);
  s.roundNo = (s.roundNo || 0) + 1;
  // skip songs without any playable excerpt (e.g. a bot's fallback track)
  while (s.idx < s.queue.length) {
    const it = s.queue[s.idx];
    it.parts = it.parts.filter((p) => p.track.preview);
    if (it.parts.length) break;
    s.idx++;
  }
  if (s.idx >= s.queue.length) { s.phase = "ended"; computeFinal(s); return broadcast(api, room); }
  const item = s.queue[s.idx];
  s.round = {
    parts: item.parts, votes: {}, eliminated: [[], []], trend: null,
    scrambled: false, doubles: {}, guesses: {}, ratings: {},
    // playlist: the 6 songs, timings, and each player's tries / finds
    pl6: item.pl6 || null, pl: item.pl || null, plp: {},
    plSong: s.settings.plSongSec * 1000, plDec: s.settings.plDecideSec * 1000,
  };
  s.phase = "playing";
  s.roundMs = isPl(s) ? PL_SONGS * (s.round.plSong + s.round.plDec) : s.settings.roundSec * 1000;
  s.startsAt = Date.now() + CFG.LEAD_MS;
  s.endsAt = s.startsAt + s.roundMs;
  scheduleRoundTimers(api, room);
  if (isPl(s)) plBots(api, room); else scheduleBotVotes(api, room);
  broadcast(api, room);
  // Preview links can expire: ask the catalogue for a fresh one right now. If it
  // changed, re-broadcast (players start at startsAt, so it is usually in time).
  const roundNo = s.roundNo;
  (item.pl6 ? item.pl6.map((t) => ({ track: t })) : item.parts).forEach((part) => {
    // Only when the link is about to expire. Refreshing a still-valid link gives
    // a NEW address: every device would then reload the sound (= a delay).
    if (!api.music || !part.track.preview || !linkExpiring(api, part.track.preview, 3 * 60000)) return;
    refreshPart(api, part).then((changed) => {
      if (changed && room.gameState === s && s.roundNo === roundNo && s.phase === "playing") broadcast(api, room);
    });
  });
}

// Ask the catalogue for a fresh preview link (they can expire). Resolves true if
// the link changed.
function refreshPart(api, part) {
  part.track.refreshedAt = Date.now();
  return api.music.refresh(part.track).then((url) => {
    if (url && url !== part.track.preview) { part.track.preview = url; warmTrack(api, part.track); return true; }
    return false;
  }).catch(() => false);
}
function linkExpiring(api, url, withinMs) {
  return api.music && api.music.needsRefresh ? api.music.needsRefresh(url, withinMs) : false;
}
// Ask the server's music service to download a preview NOW (into memory), so the
// host screen gets it instantly when the round starts.
function warmTrack(api, track) {
  if (api.music && api.music.warm && track && track.preview) api.music.warm(track.preview);
}

// A song that cannot be played (no preview, dead link): drop it and move on.
function skipUnplayable(api, room, why) {
  const s = room.gameState;
  api.toAll("kkt:toast", { msg: "🔇 " + (why || "Extrait indisponible") + " : on passe au suivant." });
  nextRound(api, room);
}

// (Re)arms the end / hint / trend timers from s.endsAt (used after +15s too).
function scheduleRoundTimers(api, room) {
  const s = room.gameState;
  const roundNo = s.roundNo;
  const guard = (fn) => () => { if (room.gameState === s && s.phase === "playing" && s.roundNo === roundNo) fn(); };
  ["end", "hint", "trend", "plStep"].forEach((k) => clearTimeout(s.timers[k]));
  const now = Date.now();
  s.timers.end = setTimeout(guard(() => endRound(api, room)), Math.max(0, s.endsAt - now));
  // playlist: when a song's decision time ends, its title + artist are shown
  // (one broadcast at each song boundary; re-armed after a pause or an early advance)
  if (isPl(s) && s.round.pl6) {
    const ck = plClock(s, now);
    if (ck.step < PL_SONGS - 1) s.timers.plStep = setTimeout(guard(() => { broadcast(api, room); scheduleRoundTimers(api, room); }), Math.max(0, ck.stepEnd - now + 30));
  }
  if (s.settings.hints && s.roundMs >= 15000 && !isPl(s)) {
    const hintAt = s.endsAt - CFG.HINT_BEFORE_MS;
    if (!s.round.hintDone) s.timers.hint = setTimeout(guard(() => giveHint(api, room)), Math.max(0, hintAt - now));
    const trendAt = s.endsAt - CFG.TREND_BEFORE_MS;
    if (!s.round.trend) s.timers.trend = setTimeout(guard(() => giveTrend(api, room)), Math.max(0, trendAt - now));
  }
}

// Hint: grey out one wrong suspect per part (never the real owner).
function giveHint(api, room) {
  const s = room.gameState;
  s.round.hintDone = true;
  s.round.parts.forEach((part, i) => {
    const fakes = suspects(s, part.owner).filter((x) => x !== part.owner && !s.round.eliminated[i].includes(x));
    if (fakes.length >= 2) s.round.eliminated[i].push(pick(fakes)); // keep at least one fake
  });
  broadcast(api, room);
}
// Trend: the anonymous split of the votes so far (counts per suspect).
function giveTrend(api, room) {
  const s = room.gameState;
  s.round.trend = s.round.parts.map((part, i) => {
    const c = {};
    Object.values(s.round.votes).forEach((v) => { const t = v.p[i]; if (t) c[t] = (c[t] || 0) + 1; });
    return c;
  });
  broadcast(api, room);
}

function voteComplete(s, v) {
  if (!v) return false;
  return s.round.parts.every((_, i) => v.p[i] != null);
}
// After any vote: maybe shorten the round if every connected voter is done.
function afterVote(api, room) {
  const s = room.gameState;
  const r = s.round;
  if (r && r.spies) Object.keys(r.spies).forEach((spy) => { // live spy updates
    const w = r.spies[spy], tv = r.votes[w.target];
    const now = tv && tv.p[0] ? s.names[tv.p[0]] : null;
    if (now !== w.last) { w.last = now; tell(api, spy, "kkt:spy", { name: s.names[w.target], vote: now, live: true }); }
  });
  if (s.settings.earlyEnd) {
    const need = voters(s).filter((id) => isConnected(api, id));
    if (need.length && need.every((id) => voteComplete(s, s.round.votes[id]))) {
      const target = Math.max(Date.now(), s.startsAt) + CFG.EARLY_END_MS;
      if (target < s.endsAt) { s.endsAt = target; scheduleRoundTimers(api, room); }
    }
  }
  broadcastSoon(api, room);
}

function rate(s, track, voter, v) {
  const k = trackKey(track);
  s.ratings[k] = s.ratings[k] || {};
  s.ratings[k][voter] = v > 0 ? 1 : -1;
}
function ratingOf(s, track) {
  const r = s.ratings[trackKey(track)] || {};
  return Object.values(r).reduce((a, b) => a + b, 0);
}

// ---------- scoring ----------
// Points (all multiplied by 2 on the final round if "finale x2" is on):
//   voter, per part: right first pick = +1 (+2 if the 2-suspect vote is on),
//     right 2nd pick only = +1, speed bonus +1 (right pick in the first 40%),
//     locked "Je suis sur" + right = +1, nature right (Vrai ou Bluff) = +1,
//     blind test: right title +1, right artist +1.
//   bets: a right pick is multiplied by the bet; a wrong one LOSES (bet - 1).
//   combo: every 3 right rounds in a row = +2.
//   owner: +1 per voter who picked someone ELSE (players who did not vote give
//     nothing -> no free points from AFK players); Usurpation: +1 more per vote
//     that landed on the person they imitated.
//   joker "double": the user's gains of this round x2.
function endRound(api, room) {
  const s = room.gameState;
  if (!s || s.phase !== "playing") return;
  if (isPl(s)) return endRoundPl(api, room);
  clearTimers(s);
  const r = s.round;
  const last = s.idx + 1 >= s.queue.length;
  const mult = last && s.settings.finalDouble ? 2 : 1;
  const duo = duoOn(s);
  const gains = {};   // id -> points won this round (before the final x2)
  const add = (id, n) => { gains[id] = (gains[id] || 0) + n; };
  // why[id] = the explanation shown on each phone ("+1 trouvé", "×2 mise"...)
  const why = {};
  const say = (id, txt) => { (why[id] = why[id] || []).push(txt); };
  const tag = (i) => (r.parts.length > 1 ? "extrait " + (i + 1) + " : " : "");
  const detGain = {}, camGain = {};

  // plurality per part (for the "sheep" badge)
  const plural = r.parts.map((_, i) => {
    const c = {};
    Object.values(r.votes).forEach((v) => { if (v.p[i]) c[v.p[i]] = (c[v.p[i]] || 0) + 1; });
    return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || null;
  });

  const partsOut = r.parts.map((part, i) => {
    const owner = part.owner;
    let found = 0, wrong = 0, onTarget = 0;
    const foundNames = [], wrongVotes = []; // for the end-of-game recap
    Object.keys(r.votes).forEach((voter) => {
      if (voter === owner) return; // the owner's decoy vote never scores
      const v = r.votes[voter];
      const choice = v.p[i];
      const secondOk = duo && i === 0 && v.second === owner && choice !== owner;
      if (choice == null && !secondOk) return; // no vote = no effect at all
      const st = s.stats[voter];
      if (st) st.voted++;
      if (st && choice && choice === plural[i]) st.sheep++;
      let pts = 0;
      if (choice === owner) {
        found++; foundNames.push(s.names[voter]);
        pts = duo ? 2 : 1;
        say(voter, "+" + pts + " " + tag(i) + "trouvé");
        if (st) st.correct++;
        // speed = when you FIRST picked the right person (changing your mind
        // back and forth no longer costs the bonus)
        const firstAt = (v.pickedAt && v.pickedAt[i] && v.pickedAt[i][owner]) || v.at;
        if (s.settings.speed && firstAt - s.startsAt <= s.roundMs * 0.4) { pts += 1; say(voter, "+1 rapidité"); if (st) st.fast++; }
        if (v.locked) { pts += 1; say(voter, "+1 « je suis sûr »"); }
      } else if (secondOk) {
        found++; foundNames.push(s.names[voter] + " (2e choix)");
        pts = 1; say(voter, "+1 2e choix");
      } else {
        wrong++;
        wrongVotes.push({ name: s.names[voter] || "?", picked: s.names[choice] || "?" });
        if (choice) {
          s.conf[owner] = s.conf[owner] || {};
          s.conf[owner][choice] = (s.conf[owner][choice] || 0) + 1;
          if (s.settings.mode === "usurp" && s.targets[owner] === choice) onTarget++;
        }
      }
      if (s.settings.bets) {
        const bet = v.bet || 1;
        if (pts > 0) { if (bet > 1) say(voter, "×" + bet + " mise"); pts *= bet; }
        else { pts = -(bet - 1); if (bet > 1) say(voter, "−" + (bet - 1) + " mise perdue"); if (st) st.betLoss += bet - 1; }
      } else if (pts === 0) say(voter, tag(i) + "raté");
      add(voter, pts); detGain[voter] = (detGain[voter] || 0) + pts;
    });
    let ownerPts = 0;
    if (!s.left[owner]) {
      ownerPts = wrong + onTarget;
      add(owner, ownerPts); camGain[owner] = (camGain[owner] || 0) + ownerPts;
      if (wrong) say(owner, "+" + wrong + " " + tag(i) + (wrong > 1 ? "joueurs trompés" : "joueur trompé"));
      if (onTarget) say(owner, "+" + onTarget + " imitation réussie");
    }
    const ost = s.stats[owner];
    if (ost) { ost.ownRounds++; ost.ownFound += found; ost.ownVoters += found + wrong; }
    const listed = part.track;
    s.trackScores.push({ owner, track: listed, points: ownerPts, found, voters: found + wrong, foundNames: foundNames.slice(), wrongVotes });
    return {
      track: part.track, ownerId: owner, ownerName: s.names[owner] || "?", ownerAvatar: s.avatars[owner],
      note: part.track.note || "", nature: part.track.nature || null,
      targetName: s.settings.mode === "usurp" && s.targets[owner] ? s.names[s.targets[owner]] : null,
      ownerPts, found, onTarget, foundNames,
    };
  });

  // nature (Vrai ou Bluff) + blind-test guesses
  Object.keys(r.votes).forEach((voter) => {
    const v = r.votes[voter];
    if (s.settings.mode === "truebluff" && v.nature && r.parts[0].owner !== voter && v.nature === r.parts[0].track.nature) {
      add(voter, 1); detGain[voter] = (detGain[voter] || 0) + 1; say(voter, "+1 sincère / bluff deviné");
    }
  });
  Object.keys(r.guesses).forEach((voter) => {
    (r.guesses[voter] || []).forEach((g, i) => { // one blind-test guess per excerpt
      if (!g) return;
      const n = (g.title ? 1 : 0) + (g.artist ? 1 : 0);
      if (!n) return;
      add(voter, n); detGain[voter] = (detGain[voter] || 0) + n;
      if (s.stats[voter]) s.stats[voter].blind += n;
      say(voter, "+" + n + " blind test " + tag(i).replace(" : ", ""));
    });
  });

  // combos (3 right rounds in a row), per voter
  const combos = [];
  voters(s).forEach((id) => {
    const v = r.votes[id];
    const owned = r.parts.some((p) => p.owner === id);
    if (owned) return; // owning a song neither breaks nor builds a streak
    const right = v && r.parts.some((p, i) => v.p[i] === p.owner);
    if (right) {
      s.streak[id] = (s.streak[id] || 0) + 1;
      const st = s.stats[id]; if (st) st.maxStreak = Math.max(st.maxStreak, s.streak[id]);
      if (s.streak[id] % 3 === 0) { add(id, 2); detGain[id] = (detGain[id] || 0) + 2; combos.push(s.names[id]); say(id, "+2 combo ×3"); }
    } else s.streak[id] = 0;
  });

  // jokers "double" and the final x2, then apply (a total never goes below 0)
  const final = {};
  Object.keys(gains).forEach((id) => {
    let g = gains[id];
    if (g > 0 && r.doubles[id]) { g *= 2; say(id, "×2 joker"); }
    if (g > 0 && mult > 1) { g *= mult; say(id, "×2 finale"); }
    final[id] = g;
    s.scores[id] = Math.max(0, (s.scores[id] || 0) + g);
    const ratio = gains[id] ? g / gains[id] : 1;
    s.det[id] = Math.max(0, (s.det[id] || 0) + Math.round((detGain[id] || 0) * ratio));
    s.cam[id] = (s.cam[id] || 0) + Math.round((camGain[id] || 0) * ratio);
  });

  const voteList = Object.keys(r.votes).filter((id) => s.names[id]).map((id) => {
    const v = r.votes[id];
    return {
      id, name: s.names[id], avatar: s.avatars[id], picks: v.p.slice(0, r.parts.length),
      second: v.second || null, bet: v.bet || 1, locked: !!v.locked, nature: v.nature || null,
      gained: final[id] || 0,
    };
  });
  s.result = { parts: partsOut, votes: voteList, gains: final, mult, combos, duo, doubles: Object.keys(r.doubles).map((id) => s.names[id]), why };
  // round history, shown at the end ("who put what, who voted whom")
  (s.history = s.history || []).push({
    round: s.idx + 1,
    parts: partsOut.map((p) => ({ title: p.track.title, artist: p.track.artist, owner: p.ownerName, found: p.found })),
    votes: voteList.map((v) => ({ name: v.name, picks: v.picks.map((pid) => (pid ? s.names[pid] || "?" : "—")) })),
  });
  s.phase = "reveal";
  s.revealAt = Date.now();
  s.result.animMs = revealAnimMs(voteList.length); // phones wait this long (no spoiler)
  // get the next song ready during the reveal: fresh link if needed, in memory
  const nextItem = s.queue[s.idx + 1];
  if (nextItem && api.music) nextItem.parts.forEach((p) => {
    if (!p.track.preview) return;
    if (linkExpiring(api, p.track.preview, 15 * 60000)) refreshPart(api, p);
    else warmTrack(api, p.track);
  });
  botRatings(room);
  if (s.settings.autoNext) {
    const ms = CFG.REVEAL_BASE_MS + CFG.REVEAL_PER_VOTE_MS * voteList.length;
    const roundNo = s.roundNo;
    s.timers.reveal = setTimeout(() => {
      if (room.gameState === s && s.phase === "reveal" && s.roundNo === roundNo) nextRound(api, room);
    }, ms);
    s.nextAt = Date.now() + ms;
  } else s.nextAt = 0;
  broadcast(api, room);
}

// Playlist round scoring:
//   finding the owner after song k (1..6) = 7 - k points (6, 5, 4, 3, 2, 1);
//   a right title (among the songs heard) = 1 point each;
//   the owner gets +1 per player who did NOT find it was theirs.
function endRoundPl(api, room) {
  const s = room.gameState, r = s.round, owner = r.parts[0].owner;
  clearTimers(s);
  const gains = {}, rows = [];
  let missed = 0;
  voters(s).forEach((id) => {
    if (id === owner) return;
    const p = r.plp[id] || {};
    const ownPts = p.foundAt != null ? PL_SONGS - p.foundAt : 0;
    const titles = (p.titles || []).length;
    if (p.foundAt == null) missed++;
    gains[id] = ownPts + titles;
    if (ownPts) s.det[id] = (s.det[id] || 0) + ownPts;
    rows.push({ name: s.names[id], avatar: s.avatars[id], foundAt: p.foundAt == null ? null : p.foundAt + 1,
      ownPts, titles: (p.titles || []).map((k) => r.pl6[k].title), tries: PL_TRIES - (p.tries ?? PL_TRIES), gained: gains[id] });
  });
  if (s.players.includes(owner)) { gains[owner] = (gains[owner] || 0) + missed; s.cam[owner] = (s.cam[owner] || 0) + missed; }
  Object.keys(gains).forEach((id) => { s.scores[id] = Math.max(0, (s.scores[id] || 0) + gains[id]); });
  rows.sort((a, b) => b.gained - a.gained);
  const foundNames = rows.filter((x) => x.foundAt != null).map((x) => x.name);
  s.trackScores.push({ owner, track: { title: "💿 Playlist de " + (s.names[owner] || "?"), artist: "6 sons · manche " + (s.idx + 1), cover: r.pl6[0].cover, link: (r.pl && r.pl.link) || "" },
    points: missed, found: foundNames.length, voters: rows.length, foundNames, wrongVotes: [] });
  s.result = {
    plround: { owner: s.names[owner] || "?", ownerAvatar: s.avatars[owner], ownerGain: missed, title: r.pl ? r.pl.title : "",
      tracks: r.pl6.map((t) => ({ title: t.title, artist: t.artist, cover: t.cover, link: t.link || "" })), rows },
    parts: [], votes: [], gains, mult: 1, combos: [], duo: false, doubles: [], why: {},
  };
  (s.history = s.history || []).push({ round: s.idx + 1,
    parts: [{ title: "Playlist de " + (s.names[owner] || "?"), artist: "", owner: s.names[owner], found: foundNames.length }],
    votes: rows.map((x) => ({ name: x.name, picks: [x.foundAt ? "son " + x.foundAt : "—"] })) });
  s.phase = "reveal";
  s.revealAt = Date.now();
  s.result.animMs = 2400; // host: drum roll (300 + 200 + 1600 ms) then the owner
  if (s.settings.autoNext) {
    const ms = CFG.REVEAL_BASE_MS + 4000, roundNo = s.roundNo;
    s.timers.reveal = setTimeout(() => {
      if (room.gameState === s && s.phase === "reveal" && s.roundNo === roundNo) nextRound(api, room);
    }, ms);
    s.nextAt = Date.now() + ms;
  } else s.nextAt = 0;
  broadcast(api, room);
}

// Playlist round: bots decide after each song (sometimes a guess, often a pass).
function plBots(api, room) {
  const s = room.gameState, r = s.round, roundNo = s.roundNo;
  voters(s).filter((id) => isBot(room, id) && id !== r.parts[0].owner).forEach((id) => {
    for (let k = 0; k < PL_SONGS; k++) {
      const at = s.startsAt + k * (r.plSong + r.plDec) + r.plSong + 400 + Math.floor(Math.random() * Math.max(400, r.plDec - 1500));
      if (at < Date.now()) continue;
      s.botTimers.push(setTimeout(() => {
        if (room.gameState !== s || s.phase !== "playing" || s.roundNo !== roundNo || s.paused) return;
        const p = r.plp[id] || {};
        const guess = p.foundAt == null && (p.tries ?? PL_TRIES) > 0 && Math.random() < 0.3 + k * 0.08;
        const sus = suspects(s, r.parts[0].owner).filter((x) => x !== id);
        module.exports.handle(api, { seatId: id }, room, guess && sus.length ? "plOwner" : "plPass", { target: pick(sus) });
      }, at - Date.now()));
    }
  });
}

function nextRound(api, room) {
  const s = room.gameState;
  clearTimers(s);
  s.paused = null;
  s.idx++;
  if (s.idx < s.queue.length) startRound(api, room);
  else { s.phase = "ended"; computeFinal(s); broadcast(api, room); }
}

// ---------- broadcasting ----------
function leaderboard(s) {
  return s.players.filter((id) => s.names[id])
    .map((id) => ({ id, name: s.names[id], avatar: s.avatars[id], score: s.scores[id] || 0,
      det: s.det[id] || 0, cam: s.cam[id] || 0, left: !!s.left[id], late: !!s.late[id],
      total: s.tournament.games ? (s.tournament.totals[id] || 0) : null }))
    .sort((a, b) => b.score - a.score);
}
function pubPlayers(api, s, extra) {
  return active(s).map((id) => Object.assign({
    id, name: s.names[id], avatar: s.avatars[id], connected: isConnected(api, id),
    late: !!s.late[id], host: id === HOST_SEAT,
  }, extra ? extra(id) : {}));
}
// What a track looks like publicly during a round (hidden in blind / scramble).
function pubTrack(s, t) {
  const hide = s.settings.blind || s.round.scrambled || isPl(s);
  return hide
    ? { title: "???", artist: "???", cover: "", preview: t.preview, hidden: true }
    : { title: t.title, artist: t.artist, cover: t.cover, preview: t.preview, hidden: false };
}

// Static data (mode list, avatar choices) never changes: sent once per arrival
// instead of in every state message.
function sendStatic(api) {
  api.toAll("kkt:static", { modes: D.MODES, settingsUI: D.SETTINGS_UI });
}

// Small, frequent changes (a vote, a bet, a rating...) are GROUPED: one send
// at most every 120 ms instead of one per click. Phase changes still go out
// immediately through broadcast().
const BATCH_MS = 120;
function broadcastSoon(api, room) {
  const s = room.gameState;
  if (!s || s.timers.batch) return;
  s.timers.batch = setTimeout(() => {
    if (room.gameState !== s) return;
    s.timers.batch = null;
    broadcast(api, room);
  }, BATCH_MS);
}

// Sends the public state. The FIRST message of a phase is complete ("kkt:state");
// after that, only the parts that changed are sent ("kkt:patch"): e.g. a vote only
// sends the vote counter and the player list, not the whole round again.
function sendPublic(api, s, pub, force) {
  if (!pub) return;
  const full = force || !s.lastPub || s.lastPub.phase !== JSON.stringify(pub.phase);
  const enc = {};
  Object.keys(pub).forEach((k) => { if (k !== "serverNow") enc[k] = JSON.stringify(pub[k]); });
  if (full) {
    s.lastPub = enc;
    api.toAll("kkt:state", pub);
    return;
  }
  const patch = {};
  Object.keys(enc).forEach((k) => { if (s.lastPub[k] !== enc[k]) patch[k] = pub[k]; });
  Object.keys(s.lastPub).forEach((k) => { if (!(k in enc)) patch[k] = null; });
  s.lastPub = enc;
  if (!Object.keys(patch).length) return; // nothing changed: send nothing
  patch.phase = pub.phase; patch.serverNow = pub.serverNow;
  api.toAll("kkt:patch", patch);
}

// force = true re-sends everything (full state + private info) to everyone
// (reconnections, a new phone arriving).
function broadcast(api, room, force) {
  const s = room.gameState;
  if (!s) return;
  if (s.timers.batch) { clearTimeout(s.timers.batch); s.timers.batch = null; } // this send covers it
  const base = {
    phase: s.phase, settings: s.settings, serverNow: Date.now(),
    mode: D.MODES[s.settings.mode], theme: s.themeText || null,
    tournament: s.tournament.games ? { games: s.tournament.games } : null,
    paused: s.paused ? s.paused.at : 0, // the host paused the game (QoL)
  };

  let pub = null;
  if (s.phase === "settings") {
    const tally = {};
    Object.values(s.modeVotes).forEach((m) => (tally[m] = (tally[m] || 0) + 1));
    pub = (Object.assign(base, {
      modeTally: tally, hostName: s.names[HOST_SEAT] || s.hostName, phones: api.players().length,
      players: pubPlayers(api, s),
    }));
  } else if (s.phase === "submit") {
    pub = (Object.assign(base, {
      perPlayer: isPl(s) ? 1 : s.settings.perPlayer, submitEndsAt: s.submitEndsAt || 0,
      ready: submitReady(api, s), totalSubs: allSubs(s).length,
      players: pubPlayers(api, s, (id) => ({ done: isPl(s) ? ((s.subs[id] || []).length >= PL_SONGS ? 1 : 0) : (s.subs[id] || []).length, owner: !s.late[id] })),
    }));
  } else if (s.phase === "playing") {
    const r = s.round;
    pub = (Object.assign(base, {
      round: s.idx + 1, total: s.queue.length, final: s.idx + 1 >= s.queue.length && s.settings.finalDouble,
      parts: r.parts.map((p) => pubTrack(s, p.track)), // owners hidden!
      playlist: isPl(s),
      // playlist round: the 6 excerpts (hidden), timings, who already chose for each song
      pl: isPl(s) && r.pl6 ? { previews: r.pl6.map((t) => t.preview), song: r.plSong, dec: r.plDec, n: PL_SONGS,
        acted: Array.from({ length: PL_SONGS }, (_, k) => Object.values(r.plp).filter((p) => p.acted && p.acted[k]).length),
        guessers: voters(s).filter((id) => id !== r.parts[0].owner).length,
        found: Object.values(r.plp).filter((p) => p.foundAt != null).length,
        // songs whose decision time is over: shown with title + artist
        // (during a pause the clock is frozen at the moment of the pause)
        shown: r.pl6.slice(0, plClock(s, s.paused ? s.paused.at : Date.now()).step).map((t) => ({ title: t.title, artist: t.artist, cover: t.cover })) } : null,
      suspects: r.parts.map((p) => suspects(s, p.owner)),
      startsAt: s.startsAt, endsAt: s.endsAt, roundMs: s.roundMs,
      eliminated: r.eliminated.slice(0, r.parts.length), trend: r.trend, duo: duoOn(s),
      scrambled: r.scrambled,
      votedCount: Object.keys(r.votes).filter((id) => voteComplete(s, r.votes[id])).length,
      voterCount: voters(s).length,
      players: pubPlayers(api, s, (id) => ({
        voted: voteComplete(s, r.votes[id]), locked: !!(r.votes[id] && r.votes[id].locked),
        score: s.scores[id] || 0, ghost: false,
      })).concat(r.parts.filter((p) => s.left[p.owner] && s.names[p.owner]).map((p) => ({
        id: p.owner, name: s.names[p.owner], avatar: s.avatars[p.owner], connected: false, ghost: true,
      }))),
    }));
  } else if (s.phase === "reveal") {
    const nextItem = s.queue[s.idx + 1];
    pub = (Object.assign(base, {
      round: s.idx + 1, total: s.queue.length, result: s.result, leaderboard: leaderboard(s),
      last: s.idx + 1 >= s.queue.length, nextAt: s.nextAt || 0, revealAt: s.revealAt || 0,
      // preload the next song(s) during the reveal (only the audio, no owner)
      nextPreviews: nextItem ? nextItem.parts.map((p) => p.track.preview).filter(Boolean) : [],
      ratings: s.result.parts.map((p) => ratingOf(s, p.track)),
    }));
  } else if (s.phase === "ended") {
    const lb = leaderboard(s); // computed once
    pub = (Object.assign(base, {
      leaderboard: lb, endReason: s.endReason || null, final: s.final,
      history: s.history || [], // round by round recap
      detBoard: lb.slice().sort((a, b) => b.det - a.det),
      camBoard: lb.slice().sort((a, b) => b.cam - a.cam),
    }));
  }
  sendPublic(api, s, pub, force);


  // Private per-participant info (own picks, own vote, own jokers...), sent only
  // when it actually changed for that person.
  s.lastYou = s.lastYou || {};
  active(s).forEach((id) => {
    const y = youOf(s, id);
    const str = JSON.stringify(y);
    if (!force && s.lastYou[id] === str) return;
    s.lastYou[id] = str;
    tell(api, id, "kkt:you", y);
  });
}

function youOf(s, id) {
  const r = s.round;
  const playing = s.phase === "playing" && r;
  const owned = playing ? r.parts.map((p, i) => (p.owner === id ? i : -1)).filter((i) => i >= 0) : [];
  const v = playing ? r.votes[id] : null;
  const used = s.jokersUsed[id] || {};
  return {
    id, name: s.names[id], avatar: s.avatars[id],
    subs: s.subs[id] || [], perPlayer: s.settings.perPlayer,
    late: !!s.late[id], modeVote: s.modeVotes[id] || null,
    target: s.settings.mode === "usurp" && s.targets[id] ? { id: s.targets[id], name: s.names[s.targets[id]] } : null,
    vote: v ? { p: v.p, second: v.second, bet: v.bet, locked: v.locked, nature: v.nature } : null,
    ownedParts: owned, isOwner: owned.length > 0,
    jokers: s.settings.jokers ? JOKERS.filter((j) => !used[j]) : [],
    doubleOn: !!(playing && r.doubles[id]),
    guess: playing && r.guesses[id] ? r.guesses[id] : null,
    playlist: s.plMeta[id] ? Object.assign({ n: (s.subs[id] || []).length }, s.plMeta[id]) : null,
    pl: playing && r.pl6 ? (() => { const p = r.plp[id] || {};
      return { owner: r.parts[0].owner === id, tries: p.tries ?? PL_TRIES, foundAt: p.foundAt ?? null,
        titles: (p.titles || []).map((k) => r.pl6[k].title), acted: p.acted || {} }; })() : null,
    rated: s.phase === "reveal" && s.result ? s.result.parts.map((p) => ((s.ratings[trackKey(p.track)] || {})[id]) || 0) : [],
  };
}

// ---------- module ----------
function newState(api, room, prev, keepScores) {
  const s = {
    phase: "settings",
    settings: prev ? Object.assign({}, prev.settings) : defaultSettings(),
    hostName: prev ? (prev.names[HOST_SEAT] || prev.hostName) : "Hôte",
    players: [], left: {}, late: {},
    names: {}, avatars: {}, scores: {}, det: {}, cam: {}, streak: {}, jokersUsed: {}, stats: {}, history: [],
    subs: {}, plMeta: {}, queue: [], idx: -1, round: null, roundNo: 0, result: null,
    modeVotes: {}, targets: {}, themeText: null, ratings: {}, conf: {},
    startsAt: 0, endsAt: 0, roundMs: 30000, submitEndsAt: 0, nextAt: 0,
    timers: {}, botTimers: [], trackScores: [], final: null,
    tournament: keepScores && prev ? prev.tournament : { games: 0, totals: {} },
  };
  const phones = api.players();
  // Default: the host plays from the shared screen only if there are too few phones.
  if (!prev) s.settings.hostPlays = phones.length < 3 && !hostHasPhone(api);
  if (hostHasPhone(api)) s.settings.hostPlays = false; // never twice the same person
  phones.forEach((p) => seatParticipant(s, p.id, p.name, { avatar: p.avatar }));
  if (s.settings.hostPlays) seatParticipant(s, HOST_SEAT, s.hostName, { avatar: hostAvatar(api) });
  return s;
}

const hostAvatar = (api) => (api.hostAvatar ? api.hostAvatar() : null);
// true if one of the phones belongs to the host (opened from the host's device)
const hostHasPhone = (api) => api.players().some((p) => p.hostDevice && !p.isBot);
function setHostPlays(api, s, on) {
  s.settings.hostPlays = on;
  if (on) seatParticipant(s, HOST_SEAT, s.hostName, { avatar: hostAvatar(api) });
  else {
    s.players = s.players.filter((id) => id !== HOST_SEAT);
    delete s.modeVotes[HOST_SEAT];
  }
}

module.exports = {
  id: "kietkoutsa",
  minPlayers: MIN_PLAYERS,
  _cfg: CFG,          // exposed for the automated tests only
  _fuzzy: { fuzzyEq, artistMatch },

  start(api, room) {
    clearTimers(room.gameState);
    room.gameState = newState(api, room, null, false);
    sendStatic(api);
    broadcast(api, room);
  },

  // Late arrivals are welcome until the game is over (they cannot own songs once
  // the submissions are closed: they play as "detectives" from the next round).
  allowLateJoin(room) {
    const s = room.gameState;
    return !!s && s.phase !== "ended" && active(s).length < 16;
  },
  onPlayerJoin(api, room, seatId) {
    const s = room.gameState;
    const seat = seatOf(room, seatId);
    if (!s || !seat) return;
    const late = s.phase !== "settings" && s.phase !== "submit";
    seatParticipant(s, seatId, seat.name, { late, avatar: seat.avatar });
    if (s.phase === "submit") {
      s.subs[seatId] = [];
      if (s.settings.mode === "usurp") { // give them someone to imitate
        const others = owners(s).filter((x) => x !== seatId);
        if (others.length) s.targets[seatId] = pick(others);
      }
      if (seat.isBot) fillBots(api, room, seatId); // a bot added now picks its songs too
    }
    sendStatic(api);
    broadcast(api, room, true);
  },

  handle(api, actor, room, type, payload) {
    const s = room.gameState;
    if (!s) return;
    const host = actor.isHost;
    const me = host ? HOST_SEAT : actor.seatId; // the host plays as the HOST seat
    const amIn = s.players.includes(me) && !s.left[me];
    payload = payload || {};

    // ----- look of the game (host only, at any moment) -----
    if (host && type === "setDa") {
      const v = cleanSetting("da", payload.da);
      if (v === undefined) return;
      s.settings.da = v;
      return broadcast(api, room);
    }
    // ----- birthday song (host only, "Anniversaire" look) -----
    // Everyone sees "Joyeux anniversaire <name>"; the shared screen plays the tune.
    if (host && type === "birthday") {
      if (s.settings.da !== "anniv") return toast(api, HOST_SEAT, "Choisis d'abord l'ambiance Anniversaire.");
      const name = String(payload.name || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 24).trim();
      if (!name) return toast(api, HOST_SEAT, "Écris le prénom à fêter.");
      const now = Date.now();
      if (s.lastBirthday && now - s.lastBirthday < 15000) return toast(api, HOST_SEAT, "Attends que la chanson se termine.");
      s.lastBirthday = now;
      return api.toAll("kkt:birthday", { name });
    }

    // ----- pause / resume (host only, during a song or its reveal) -----
    if (host && (type === "pause" || type === "resume") && (s.phase === "playing" || s.phase === "reveal")) {
      if (type === "pause" && !s.paused) {
        s.paused = { at: Date.now() };
        clearTimers(s); // nothing moves while paused (bots, end of round, auto-next)
        return broadcast(api, room);
      }
      if (type === "resume" && s.paused) {
        const shift = Date.now() - s.paused.at;
        s.paused = null;
        if (s.phase === "playing") {
          // shift the whole song in time: every device resumes at the same spot
          s.startsAt += shift; s.endsAt += shift;
          scheduleRoundTimers(api, room);
          if (isPl(s)) plBots(api, room); else scheduleBotVotes(api, room);
        } else if (s.nextAt) {
          s.nextAt += shift; if (s.revealAt) s.revealAt += shift;
          const roundNo = s.roundNo;
          s.timers.reveal = setTimeout(() => {
            if (room.gameState === s && s.phase === "reveal" && s.roundNo === roundNo && !s.paused) nextRound(api, room);
          }, Math.max(0, s.nextAt - Date.now()));
        }
        return broadcast(api, room);
      }
      return;
    }

    // ----- settings -----
    if (s.phase === "settings") {
      if (type === "voteMode" && amIn && D.MODES[payload.mode]) {
        s.modeVotes[me] = payload.mode; return broadcastSoon(api, room);
      }
      if (!host) return;
      if (type === "setSetting") {
        const v = cleanSetting(payload.key, payload.value);
        if (v === undefined) return;
        if (payload.key === "perPlayer" && s.settings.mode === "truebluff") return; // always 2 there
        if (payload.key === "hostPlays" && v && hostHasPhone(api)) {
          return toast(api, HOST_SEAT, "Tu joues déjà depuis ton téléphone : pas besoin de jouer aussi depuis l'écran.");
        }
        if (payload.key === "hostPlays") setHostPlays(api, s, v);
        else s.settings[payload.key] = v;
        if (payload.key === "mode" && v === "truebluff") s.settings.perPlayer = 2;
        return broadcast(api, room);
      }
      if (type === "loadSettings" && payload.settings && typeof payload.settings === "object") {
        Object.keys(payload.settings).forEach((k) => {
          if (k === "hostPlays") return; // depends on who is here today
          const v = cleanSetting(k, payload.settings[k]);
          if (v !== undefined) s.settings[k] = v;
        });
        if (s.settings.mode === "truebluff") s.settings.perPlayer = 2;
        return broadcast(api, room);
      }
      // legacy action names (kept so old clients still work)
      if (type === "setPerPlayer") { s.settings.perPlayer = cleanSetting("perPlayer", payload.n) || 1; return broadcast(api, room); }
      if (type === "setPlayback") { s.settings.playback = payload.mode === "host" ? "host" : "all"; return broadcast(api, room); }
      if (type === "setHostName") {
        const n = String(payload.name || "").trim().slice(0, 16);
        if (n) { s.hostName = n; if (s.names[HOST_SEAT]) s.names[HOST_SEAT] = n; }
        return broadcast(api, room);
      }
      if (type === "applyModeVote") {
        const tally = {};
        Object.values(s.modeVotes).forEach((m) => (tally[m] = (tally[m] || 0) + 1));
        const top = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0];
        if (top) { s.settings.mode = top; if (top === "truebluff") s.settings.perPlayer = 2; }
        return broadcast(api, room);
      }
      if (type === "beginSubmit") {
        if (owners(s).length < 3) {
          return toast(api, HOST_SEAT, "Il faut au moins 3 participants : active « Le host joue aussi » ou ajoute des joueurs.");
        }
        if (s.settings.mode === "truebluff") s.settings.perPlayer = 2;
        s.phase = "submit";
        s.themeText = s.settings.theme && !isPl(s) ? pick(D.THEMES) : null; // no imposed theme: a playlist is already chosen
        s.players.forEach((id) => (s.subs[id] = []));
        if (s.settings.mode === "usurp") assignTargets(s);
        if (s.settings.submitSec) {
          s.submitEndsAt = Date.now() + s.settings.submitSec * 1000;
          s.timers.submit = setTimeout(() => {
            if (room.gameState === s && s.phase === "submit") startRounds(api, room, true);
          }, s.settings.submitSec * 1000);
        }
        broadcast(api, room);
        fillBots(api, room);
      }
      return;
    }

    // ----- submissions -----
    if (s.phase === "submit") {
      if ((type === "loadPlaylist" || type === "spotifyPaste") && amIn && !s.late[me] && isPl(s)) {
        if (!api.music || !api.music.playlist) return toast(api, me, "Lecture des playlists indisponible.");
        if (s.plLoading && s.plLoading[me]) return toast(api, me, "Patience, ta playlist est en cours de lecture…");
        (s.plLoading = s.plLoading || {})[me] = true;
        if (type === "spotifyPaste") toast(api, me, "🔎 Je retrouve tes sons Spotify… (jusqu'à 30 s)");
        const job = type === "spotifyPaste" ? api.music.fromSpotifyLinks(String(payload.text || ""), PL_MAX)
          : api.music.playlist(String(payload.url || ""), PL_MAX);
        job.then((pl) => {
          if (room.gameState !== s || s.phase !== "submit") return;
          // a song already brought by someone else is dropped (no duplicate rounds)
          const others = allSubs(s).filter((x) => !(s.subs[me] || []).includes(x));
          let mine = pl.tracks.filter((t) => !(s.settings.noExplicit && t.explicit) && !others.some((x) => sameTrack(x, t)));
          mine = mine.slice(0, Math.floor(Math.min(mine.length, PL_MAX) / PL_SONGS) * PL_SONGS); // a multiple of 6
          if (mine.length < PL_SONGS) return toast(api, me, "Il faut au moins 6 sons jouables (trouvés : " + pl.tracks.length + ").");
          s.subs[me] = mine; s.plMeta[me] = { title: pl.title, link: pl.link || "", total: pl.total, found: pl.tracks.length };
          mine.slice(0, PL_SONGS).forEach((t) => warmTrack(api, t));
          toast(api, me, "💿 « " + pl.title + " » : " + mine.length + " sons gardés (" + mine.length / PL_SONGS + " manches possibles).");
          broadcast(api, room);
        }).catch((e) => { if (room.gameState === s) toast(api, me, (e && e.message) || "Impossible de lire cette playlist."); })
          .finally(() => { if (s.plLoading) delete s.plLoading[me]; });
        return;
      }
      if (type === "submitTrack" && amIn && !s.late[me] && !isPl(s)) {
        const t = api.music ? api.music.sanitizeTrack(payload.track) : null;
        const mine = s.subs[me] = s.subs[me] || [];
        if (!t) return toast(api, me, "Ce morceau n'a pas d'extrait jouable.");
        if (mine.length >= s.settings.perPlayer) return toast(api, me, "Tu as déjà tous tes sons.");
        if (s.settings.noExplicit && t.explicit) return toast(api, me, "Les sons explicites sont désactivés pour cette partie.");
        if (allSubs(s).some((x) => sameTrack(x, t))) return toast(api, me, "Déjà pris par quelqu'un ! Choisis-en un autre.");
        t.note = String(payload.note || "").trim().slice(0, 120);
        if (s.settings.mode === "truebluff") t.nature = mine.some((x) => x.nature === "sincere") ? "bluff" : "sincere";
        mine.push(t);
        warmTrack(api, t); // downloaded in the background while the others choose
        return broadcast(api, room);
      }
      if (type === "removeTrack" && amIn) {
        s.subs[me] = (s.subs[me] || []).filter((x) => x.id !== payload.trackId);
        return broadcast(api, room);
      }
      if (type === "moveTrack" && amIn) { // reorder my songs (dir -1 = up, +1 = down)
        const l = s.subs[me] || [];
        const i = l.findIndex((x) => x.id === payload.trackId);
        const j = i + (payload.dir < 0 ? -1 : 1);
        if (i >= 0 && j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]];
        return broadcast(api, room);
      }
      if (host && type === "extendSubmit" && s.submitEndsAt) { // +30 s for the slow ones
        clearTimeout(s.timers.submit);
        s.submitEndsAt = Math.max(Date.now(), s.submitEndsAt) + 30000;
        s.timers.submit = setTimeout(() => {
          if (room.gameState === s && s.phase === "submit") startRounds(api, room, true);
        }, s.submitEndsAt - Date.now());
        api.toAll("kkt:toast", { msg: "⏱ +30 secondes pour choisir !" });
        return broadcast(api, room);
      }
      if (type === "setNote" && amIn) {
        const t = (s.subs[me] || []).find((x) => x.id === payload.trackId);
        if (t) t.note = String(payload.note || "").trim().slice(0, 120);
        return broadcastSoon(api, room);
      }
      if (type === "setNature" && amIn && s.settings.mode === "truebluff") {
        const nat = payload.nature === "bluff" ? "bluff" : "sincere";
        (s.subs[me] || []).forEach((x) => {
          if (x.id === payload.trackId) x.nature = nat;
          else x.nature = nat === "sincere" ? "bluff" : "sincere"; // exactly one of each
        });
        return broadcast(api, room);
      }
      if (host && type === "startRounds") {
        const ok = startRounds(api, room, !!payload.force);
        if (!ok) toast(api, HOST_SEAT, "Tout le monde n'a pas fini (utilise « Forcer »).");
      }
      return;
    }

    // ----- playing: votes, bets, lock, nature, guesses, jokers -----
    if (s.phase === "playing") {
      const r = s.round;
      // the shared screen could not play this excerpt (dead link): skip it
      if (type === "audioError" && host && payload.round === s.idx + 1) {
        if (r.audioFailed) return;
        r.audioFailed = true;
        // playlist: one dead excerpt among 6 does not cancel the round
        if (isPl(s)) return api.toAll("kkt:toast", { msg: "🔇 Un extrait ne se lance pas : écoutez les suivants !" });
        return skipUnplayable(api, room);
      }
      // the shared screen started the sound late (slow download): give that time
      // back, once per song, at most 8 s
      if (type === "audioLate" && host && payload.round === s.idx + 1 && !r.lateFixed && !isPl(s)) {
        const ms = Math.min(8000, Math.max(0, Number(payload.ms) || 0));
        if (ms < 1000) return;
        r.lateFixed = true;
        s.endsAt += ms;
        scheduleRoundTimers(api, room);
        return broadcast(api, room);
      }
      if (s.paused) return; // no votes during a pause
      if (!amIn) return;
      // playlist mode has its own choices (plPass / plOwner / plTitle): the
      // classic vote, bets, jokers and blind-test guesses are refused there
      if (r.pl6 && ["vote", "unvote", "lock", "setBet", "setNature", "guess", "joker"].includes(type)) return;
      const v = r.pl6 ? {} : (r.votes[me] = r.votes[me] || { p: [], second: null, bet: 1, at: Date.now(), locked: false, nature: null });
      if (type === "vote") {
        if (v.locked) return;
        const part = payload.part === 1 && r.parts.length > 1 ? 1 : 0;
        const t = payload.target;
        if (t === me || !suspects(s, r.parts[part].owner).includes(t)) return;
        if (payload.slot === "second") { if (duoOn(s) && t !== v.p[0]) v.second = t; }
        else {
          v.p[part] = t; v.at = Date.now(); if (v.second === t) v.second = null;
          v.pickedAt = v.pickedAt || [{}, {}];
          if (!v.pickedAt[part][t]) v.pickedAt[part][t] = v.at;
        }
        return afterVote(api, room);
      }
      if (type === "unvote" && !v.locked) { // take my vote back (before locking)
        const part = payload.part === 1 ? 1 : 0;
        v.p[part] = undefined;
        if (part === 0) v.second = null;
        return afterVote(api, room);
      }
      if (type === "setBet" && s.settings.bets && !v.locked) {
        v.bet = Math.max(1, Math.min(3, parseInt(payload.bet, 10) || 1)); return broadcastSoon(api, room);
      }
      if (type === "lock" && voteComplete(s, v)) { v.locked = true; return broadcast(api, room); }
      if (type === "setNature" && s.settings.mode === "truebluff" && !v.locked) {
        v.nature = payload.nature === "bluff" ? "bluff" : "sincere"; return broadcastSoon(api, room);
      }
      // playlist round: after each song, ONE choice: pass (keeps a try), or try
      // (who owns it / a title already heard). 2 tries per round.
      if ((type === "plPass" || type === "plOwner" || type === "plTitle") && r.pl6) {
        if (r.parts[0].owner === me || !voters(s).includes(me) || s.paused) return;
        const ck = plClock(s);
        if (!ck.deciding) return tell(api, me, "kkt:plResult", { msg: "Attends la fin du son pour choisir." });
        const p = r.plp[me] = r.plp[me] || { tries: PL_TRIES, foundAt: null, titles: [], acted: {} };
        if (p.acted[ck.step]) return;                       // one choice per song
        let res = { step: ck.step };
        if (type === "plPass") { p.acted[ck.step] = "pass"; res.msg = "⏭️ Tu passes (essai gardé)."; }
        else {
          if (p.tries <= 0) return tell(api, me, "kkt:plResult", { msg: "Plus d'essai pour cette manche." });
          if (type === "plOwner") {
            if (p.foundAt != null) return;
            const t = String(payload.target || "");
            if (!suspects(s, r.parts[0].owner).includes(t) || t === me) return;
            p.tries--; p.acted[ck.step] = "owner";
            if (t === r.parts[0].owner) { p.foundAt = ck.step; res = { ok: true, msg: "✅ Trouvé au son " + (ck.step + 1) + " : +" + (PL_SONGS - ck.step) + " pts à la révélation !" }; }
            else res = { ok: false, msg: "❌ Ce n'est pas " + (s.names[t] || "lui/elle") + "." };
          } else {
            // only the song that has just played (it is revealed right after)
            const k = ck.step, ok = !p.titles.includes(k) && fuzzyEq(String(payload.title || ""), r.pl6[k].title);
            p.tries--; p.acted[ck.step] = "title";
            if (ok) { p.titles.push(k); res = { ok: true, msg: "✅ C'est bien « " + r.pl6[k].title + " » : +1 pt !" }; }
            else res = { ok: false, msg: "❌ Ce n'est pas le titre de ce son." };
          }
        }
        res.tries = p.tries;
        tell(api, me, "kkt:plResult", res);
        // everyone who can still choose has chosen: the next song comes right away
        const waiting = voters(s).filter((id) => id !== r.parts[0].owner && isConnected(api, id))
          .filter((id) => !(r.plp[id] && (r.plp[id].acted[ck.step] || r.plp[id].tries <= 0)));
        if (!waiting.length) {
          const gain = ck.stepEnd - Date.now() - 600;
          if (gain > 0) { s.startsAt -= gain; s.endsAt -= gain; scheduleRoundTimers(api, room); clearBotTimers(s); plBots(api, room); }
        }
        return broadcastSoon(api, room);
      }
      if (type === "guess" && s.settings.blind) {
        const part = payload.part === 1 && r.parts.length > 1 ? 1 : 0;
        if (r.parts[part].owner === me) return; // no guessing your own song
        const all = r.guesses[me] = r.guesses[me] || [];
        const g = all[part] = all[part] || { title: false, artist: false };
        const tr = r.parts[part].track;
        if (!g.title && payload.title && fuzzyEq(payload.title, tr.title)) g.title = true;
        if (!g.artist && payload.artist && artistMatch(payload.artist, tr.artist)) g.artist = true;
        tell(api, me, "kkt:guessResult", Object.assign({ part }, g));
        return broadcast(api, room);
      }
      if (type === "joker" && s.settings.jokers) {
        const used = s.jokersUsed[me] = s.jokersUsed[me] || {};
        const kind = payload.kind;
        if (!JOKERS.includes(kind) || used[kind]) return;
        if (kind === "double") { used.double = true; r.doubles[me] = true; toast(api, me, "Joker ×2 activé pour cette manche !"); }
        else if (kind === "spy") {
          const t = payload.target;
          if (!t || t === me || !active(s).includes(t)) return;
          used.spy = true;
          const tv = r.votes[t];
          const voted = tv && tv.p[0] ? s.names[tv.p[0]] : null;
          // the spy keeps watching: you get a new message each time they change
          r.spies = r.spies || {};
          r.spies[me] = { target: t, last: voted };
          tell(api, me, "kkt:spy", { name: s.names[t], vote: voted });
        } else if (kind === "scramble") {
          used.scramble = true; r.scrambled = true;
          api.toAll("kkt:toast", { msg: "🌀 " + s.names[me] + " a brouillé la pochette !" });
        }
        return broadcast(api, room);
      }
      return;
    }

    // ----- reveal: ratings + next -----
    if (s.phase === "reveal") {
      if (type === "rate" && amIn) {
        const part = s.result.parts[payload.part === 1 ? 1 : 0];
        if (part && part.ownerId !== me) { rate(s, part.track, me, payload.v); broadcastSoon(api, room); }
        return;
      }
      if (host && type === "next") { s.paused = null; nextRound(api, room); }
      return;
    }

    // ----- ended: replay (same settings), optionally keeping a tournament -----
    if (s.phase === "ended" && host && type === "replay") {
      clearTimers(s);
      room.gameState = newState(api, room, s, !!payload.keep);
      broadcast(api, room);
    }
  },

  onCheat(api, room, cheatId) {
    const s = room.gameState;
    if (!s || s.phase !== "playing") return;
    if (cheatId === "reveal-owner") {
      api.toHost("kkt:cheatReveal", { name: s.round.parts.map((p) => s.names[p.owner]).join(" + ") });
    } else if (cheatId === "skip-track") {
      s.paused = null;
      endRound(api, room);
    } else if (cheatId === "add-time") {
      s.endsAt += 15000;
      scheduleRoundTimers(api, room);
      broadcast(api, room);
    }
  },

  // The host paused / resumed with the ENGINE's pause (any game): freeze the song
  // (same as the old in-game pause). Outside a song or its reveal, nothing to freeze.
  onPause(api, room, paused) {
    const s = room.gameState;
    if (!s || (s.phase !== "playing" && s.phase !== "reveal")) return;
    if (!!s.paused !== !!paused) module.exports.handle(api, { isHost: true, seatId: null }, room, paused ? "pause" : "resume", {});
  },

  // A player (or the host) changed their avatar or their name in the engine.
  onPlayerUpdate(api, room, seatId) {
    const s = room.gameState;
    if (!s || !(seatId in s.avatars)) return;
    if (seatId === HOST_SEAT) s.avatars[seatId] = hostAvatar(api);
    else {
      const p = api.players().find((x) => x.id === seatId) || {};
      s.avatars[seatId] = p.avatar || null;
      if (p.name) s.names[seatId] = p.name;
    }
    sendStatic(api);
    broadcastSoon(api, room);
  },

  onReconnect(api, room) {
    if (!room.gameState) return;
    sendStatic(api);
    broadcast(api, room, true);
  },

  // A player left for good: their FUTURE songs are removed from the queue; if
  // the CURRENT song is theirs it stays solvable (they remain a "ghost" suspect).
  onPlayerLeave(api, room, seatId) {
    const s = room.gameState;
    if (!s || !s.players.includes(seatId)) return;
    s.left[seatId] = true;
    delete s.modeVotes[seatId];
    if (s.round && s.round.votes) delete s.round.votes[seatId];
    if (s.phase === "submit") {
      delete s.subs[seatId];
      // usurp: whoever had to imitate the leaver gets someone else
      if (s.settings.mode === "usurp") Object.keys(s.targets).forEach((id) => {
        if (id === seatId) { delete s.targets[id]; return; }
        if (s.targets[id] !== seatId) return;
        const others = owners(s).filter((x) => x !== id && x !== seatId);
        if (others.length) { s.targets[id] = pick(others); toast(api, id, "🎭 Ta cible est partie : tu dois maintenant imiter " + s.names[s.targets[id]] + "."); }
        else delete s.targets[id];
      });
    }
    if (s.queue.length) {
      const keep = s.queue.slice(0, s.idx + 1);
      const rest = s.queue.slice(s.idx + 1)
        .map((it) => ({ parts: it.parts.filter((p) => p.owner !== seatId) }))
        .filter((it) => it.parts.length);
      s.queue = keep.concat(rest);
    }
    if (active(s).length < 2 && s.phase !== "settings" && s.phase !== "ended") {
      clearTimers(s);
      s.phase = "ended"; s.endReason = "Plus assez de joueurs.";
      computeFinal(s);
    } else if (s.phase === "playing") {
      return afterVote(api, room); // maybe everyone left has voted now
    }
    broadcast(api, room);
  },
};
