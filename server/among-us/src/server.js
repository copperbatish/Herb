// Upgraded Herb Among Us server — full Skeld gameplay loop (rooms, roles, tasks, vents,
// Lights/Reactor/O2 sabotages, kill cooldowns, dead bodies + ghosts, emergency meetings,
// report body, live voting + chat + ejection, and Solo Freeplay mode).
// Keeps port 6003 and Caddy routes (/rooms, /player/room/*, /isImposter*, /socket.io/*).
import express from "express";
import cors from "cors";
import http from "http";
import { Server } from "socket.io";
import "dotenv/config";

const PORT = process.env.PORT || 6003;

const TASK_POOL = [
  { id: "wiring",   room: "Electrical", label: "Fix Wiring",      x: 418, y: 325 },
  { id: "card",     room: "Admin",      label: "Swipe Card",      x: 682, y: 322 },
  { id: "upload",   room: "Cafeteria",  label: "Upload Data",     x: 648, y: 56  },
  { id: "reactor",  room: "Reactor",    label: "Start Reactor",   x: 112, y: 232 },
  { id: "shields",  room: "Shields",    label: "Prime Shields",   x: 772, y: 412 },
  { id: "asteroids",room: "Weapons",    label: "Clear Asteroids", x: 775, y: 108 },
  { id: "o2",       room: "O2",         label: "Clean O2 Filter", x: 706, y: 224 },
  { id: "medbay",   room: "MedBay",     label: "Submit Scan",     x: 428, y: 250 },
];

const SABOTAGES = {
  lights:  { type: "lights",  label: "Fix Lights",       room: "Electrical", x: 415, y: 355, timerSec: 0  },
  reactor: { type: "reactor", label: "Reactor Meltdown", room: "Reactor",    x: 122, y: 260, timerSec: 35 },
  o2:      { type: "o2",      label: "O2 Depletion",     room: "O2",         x: 705, y: 226, timerSec: 35 },
};

const SPAWNS = [
  { x: 515, y: 130 }, { x: 605, y: 130 }, { x: 560, y: 85  }, { x: 560, y: 175 },
  { x: 525, y: 95  }, { x: 595, y: 95  }, { x: 525, y: 165 }, { x: 595, y: 165 },
];

const rooms = new Map();       // roomId -> room state
const players = new Map();     // playerId -> { id, name, color, roomId, socketId }
const sockToPlayer = new Map();// socket.id -> playerId

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? makeCode() : code;
}

function publicRoom(r) {
  return {
    id: r.id,
    started: r.started,
    freeplay: !!r.freeplay,
    hostId: r.hostId,
    players: Object.values(r.players).map((p) => ({
      id: p.id, name: p.name, color: p.color, isAlive: p.isAlive,
      inVent: !!p.inVent, x: p.x, y: p.y, d: p.d, moving: !!p.moving,
    })),
    bodies: r.bodies,
    taskProgress: taskProgress(r),
    sabotage: r.sabotage ? { ...r.sabotage } : null,
    meeting: r.meeting ? {
      active: r.meeting.active, callerId: r.meeting.callerId, reason: r.meeting.reason,
      bodyColor: r.meeting.bodyColor || null, endsAt: r.meeting.endsAt,
      votedIds: Object.keys(r.meeting.votes),
    } : null,
    settings: r.settings,
  };
}

function taskProgress(r) {
  let done = 0, total = 0;
  for (const p of Object.values(r.players)) {
    if (p.isImposter && !r.freeplay) continue;
    total += p.tasks.length;
    done += p.doneTasks.length;
  }
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

function clearTimers(r) {
  if (r._meetingTimer) { clearTimeout(r._meetingTimer); r._meetingTimer = null; }
  if (r._sabTimer) { clearTimeout(r._sabTimer); r._sabTimer = null; }
}

function checkWin(io, r) {
  if (!r.started || r.freeplay) return null;
  const list = Object.values(r.players);
  const aliveCrew = list.filter((p) => p.isAlive && !p.isImposter).length;
  const aliveImp = list.filter((p) => p.isAlive && p.isImposter).length;
  const tp = taskProgress(r);
  let winner = null, reason = "";
  if (aliveImp === 0) { winner = "crew"; reason = "All Impostors were ejected!"; }
  else if (tp.total > 0 && tp.done >= tp.total) { winner = "crew"; reason = "All tasks completed!"; }
  else if (aliveImp >= aliveCrew) { winner = "impostor"; reason = "Impostors outnumbered Crewmates!"; }
  if (winner) endGame(io, r, winner, reason);
  return winner;
}

function endGame(io, r, winner, reason) {
  clearTimers(r);
  const impostors = Object.values(r.players).filter((p) => p.isImposter).map((p) => ({ id: p.id, name: p.name, color: p.color }));
  r.started = false;
  r.sabotage = null;
  r.meeting = null;
  r.bodies = [];
  for (const p of Object.values(r.players)) {
    p.isAlive = true; p.isImposter = false; p.inVent = false;
    p.tasks = []; p.doneTasks = []; p.x = 615; p.y = 500;
  }
  io.to(r.id).emit("game:ended", { roomId: r.id, winner, reason, impostors, room: publicRoom(r) });
}

function finishMeeting(io, r) {
  if (!r.meeting || !r.meeting.active) return;
  if (r._meetingTimer) { clearTimeout(r._meetingTimer); r._meetingTimer = null; }
  r.meeting.active = false;
  const counts = {};
  let skips = 0;
  for (const target of Object.values(r.meeting.votes)) {
    if (!target || target === "SKIP") skips++;
    else counts[target] = (counts[target] || 0) + 1;
  }
  let topId = null, topCount = 0, tie = false;
  for (const [id, c] of Object.entries(counts)) {
    if (c > topCount) { topCount = c; topId = id; tie = false; }
    else if (c === topCount) tie = true;
  }
  if (skips >= topCount) { topId = null; tie = skips === topCount && topCount > 0; }
  let ejected = null;
  if (topId && !tie && r.players[topId]) {
    r.players[topId].isAlive = false;
    ejected = { id: topId, name: r.players[topId].name, color: r.players[topId].color, isImposter: r.players[topId].isImposter };
  }
  r.bodies = []; // bodies are cleared after a meeting
  const summary = { roomId: r.id, ejected, tie, skips, counts, votes: r.meeting.votes };
  r.meeting = null;
  // Respawn living players around Cafeteria table
  Object.values(r.players).forEach((p, idx) => {
    const sp = SPAWNS[idx % SPAWNS.length];
    p.x = sp.x; p.y = sp.y; p.inVent = false;
  });
  io.to(r.id).emit("meeting:ended", { ...summary, room: publicRoom(r) });
  setTimeout(() => { if (rooms.has(r.id)) checkWin(io, r); }, 3600);
}

const app = express();
app.use(cors({ origin: true, credentials: false }));
app.use(express.json());

app.get("/rooms", (_req, res) => {
  res.json([...rooms.values()].filter((r) => !r.started).map((r) => ({
    id: r.id, hostName: r.players[r.hostId]?.name || "Host",
    playerCount: Object.keys(r.players).length, maxPlayers: r.settings.maxPlayers,
  })));
});
app.get("/rooms/:roomId", (req, res) => {
  const r = rooms.get(String(req.params.roomId || "").toUpperCase());
  if (!r) return res.status(404).json({ error: "Room not found" });
  res.json(publicRoom(r));
});
app.get("/player/room/:playerId", (req, res) => {
  const p = players.get(req.params.playerId);
  res.json({ roomId: p?.roomId || null });
});
app.get("/isImposter", (req, res) => {
  const r = rooms.get(String(req.query.roomId || "").toUpperCase());
  const p = r?.players[req.query.playerId];
  res.json({ isImposter: !!p?.isImposter });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, methods: ["GET", "POST"], credentials: false },
});

io.on("connection", (socket) => {
  socket.on("player:register", ({ id, name, color } = {}) => {
    if (!id) return;
    const cleanName = String(name || "Crewmate").trim().slice(0, 14) || "Crewmate";
    const cleanColor = /^#[0-9a-f]{6}$/i.test(color || "") ? color : "#c51111";
    const existing = players.get(id) || {};
    players.set(id, { ...existing, id, name: cleanName, color: cleanColor, socketId: socket.id });
    sockToPlayer.set(socket.id, id);
    socket.emit("player:registered", { playerId: id, name: cleanName, color: cleanColor });
  });

  socket.on("room:create", ({ hostId, roomId, settings } = {}) => {
    const p = players.get(hostId);
    if (!p) return socket.emit("room:error", { message: "Register first" });
    const code = (roomId && /^[A-Z0-9]{4,8}$/.test(roomId.toUpperCase()) && !rooms.has(roomId.toUpperCase()))
      ? roomId.toUpperCase() : makeCode();
    const room = {
      id: code, started: false, freeplay: false, hostId: p.id,
      players: {}, bodies: [], sabotage: null, meeting: null,
      lastSabotageAt: 0,
      settings: {
        killCooldown: Number(settings?.killCooldown) || 18,
        tasksPerPlayer: Math.min(8, Math.max(2, Number(settings?.tasksPerPlayer) || 5)),
        maxPlayers: 10,
      },
    };
    rooms.set(code, room);
    joinRoom(socket, p, room);
  });

  socket.on("room:join", ({ playerId, roomId } = {}) => {
    const p = players.get(playerId);
    const code = String(roomId || "").trim().toUpperCase();
    const room = rooms.get(code);
    if (!p) return socket.emit("room:error", { message: "Register first" });
    if (!room) return socket.emit("room:error", { message: `Room ${code} not found` });
    if (room.started) return socket.emit("room:error", { message: "Game already in progress" });
    if (Object.keys(room.players).length >= room.settings.maxPlayers) return socket.emit("room:error", { message: "Room is full" });
    joinRoom(socket, p, room);
  });

  socket.on("room:leave", ({ playerId } = {}) => leaveRoom(socket, playerId || sockToPlayer.get(socket.id)));

  socket.on("game:start", ({ roomId, freeplay } = {}) => {
    const r = rooms.get(String(roomId || "").toUpperCase());
    const pid = sockToPlayer.get(socket.id);
    if (!r || r.hostId !== pid) return;
    const list = Object.values(r.players);
    const isFreeplay = !!freeplay || list.length === 1;
    if (!isFreeplay && list.length < 2) {
      return socket.emit("game:notif", { message: "Need at least 2 players (or tap Freeplay to practice solo!)" });
    }
    r.started = true;
    r.freeplay = isFreeplay;
    r.bodies = [];
    r.sabotage = null;
    r.meeting = null;
    r.lastSabotageAt = 0;

    // Pick impostor(s): 2 impostors for 7+ players, 1 otherwise; in Freeplay you get BOTH tasks & impostor powers!
    const shuffled = [...list].sort(() => Math.random() - 0.5);
    const impCount = list.length >= 7 ? 2 : 1;
    const impIds = new Set(isFreeplay ? [list[0].id] : shuffled.slice(0, impCount).map((p) => p.id));

    list.forEach((p, idx) => {
      const sp = SPAWNS[idx % SPAWNS.length];
      p.isAlive = true;
      p.isImposter = impIds.has(p.id);
      p.inVent = false;
      p.lastKillAt = Date.now() - (r.settings.killCooldown * 1000) + 8000; // 8s initial grace cooldown
      p.x = sp.x; p.y = sp.y; p.d = "right"; p.moving = false;
      p.tasks = [...TASK_POOL].sort(() => Math.random() - 0.5).slice(0, r.settings.tasksPerPlayer);
      p.doneTasks = [];
    });

    const pub = publicRoom(r);
    const allImps = list.filter((p) => p.isImposter).map((p) => p.id);
    for (const p of list) {
      const ps = io.sockets.sockets.get(p.socketId);
      if (ps) {
        ps.emit("game:started", {
          room: pub,
          role: p.isImposter ? "impostor" : "crewmate",
          freeplay: isFreeplay,
          impostorIds: p.isImposter ? allImps : [],
          tasks: p.tasks,
          killCooldown: r.settings.killCooldown,
        });
      }
    }
  });

  socket.on("player:move", ({ roomId, x, y, d, moving } = {}) => {
    const pid = sockToPlayer.get(socket.id);
    const r = rooms.get(roomId);
    const p = r?.players[pid];
    if (!p) return;
    p.x = Number(x) || p.x; p.y = Number(y) || p.y; p.d = d === "left" ? "left" : "right"; p.moving = !!moving;
    socket.to(r.id).emit("player:moved", { id: pid, x: p.x, y: p.y, d: p.d, moving: p.moving, inVent: !!p.inVent });
  });

  socket.on("task:complete", ({ roomId, taskId } = {}) => {
    const pid = sockToPlayer.get(socket.id);
    const r = rooms.get(roomId);
    const p = r?.players[pid];
    if (!r || !r.started || !p) return;
    if (p.isImposter && !r.freeplay) return;
    if (!p.doneTasks.includes(taskId) && p.tasks.some((t) => t.id === taskId)) {
      p.doneTasks.push(taskId);
      io.to(r.id).emit("task:progress", { taskProgress: taskProgress(r), playerId: pid, taskId });
      checkWin(io, r);
    }
  });

  socket.on("vent:toggle", ({ roomId, inVent, x, y } = {}) => {
    const pid = sockToPlayer.get(socket.id);
    const r = rooms.get(roomId);
    const p = r?.players[pid];
    if (!r || !r.started || !p || !p.isImposter || !p.isAlive) return;
    p.inVent = !!inVent;
    if (typeof x === "number" && typeof y === "number") { p.x = x; p.y = y; }
    io.to(r.id).emit("player:vent", { id: pid, inVent: p.inVent, x: p.x, y: p.y });
  });

  socket.on("player:kill", ({ roomId, targetId } = {}) => {
    const pid = sockToPlayer.get(socket.id);
    const r = rooms.get(roomId);
    const killer = r?.players[pid], victim = r?.players[targetId];
    if (!r || !r.started || r.meeting?.active || !killer || !victim) return;
    if (!killer.isImposter || !killer.isAlive || !victim.isAlive || victim.isImposter) return;
    const now = Date.now();
    if (now - killer.lastKillAt < r.settings.killCooldown * 1000 - 500) return;
    const dist = Math.hypot(killer.x - victim.x, killer.y - victim.y);
    if (dist > 95) return;
    killer.lastKillAt = now;
    killer.x = victim.x; killer.y = victim.y;
    victim.isAlive = false;
    const body = { id: "b_" + now, playerId: victim.id, name: victim.name, color: victim.color, x: victim.x, y: victim.y };
    r.bodies.push(body);
    io.to(r.id).emit("player:killed", { killerId: pid, victimId: victim.id, body, killCooldown: r.settings.killCooldown });
    checkWin(io, r);
  });

  socket.on("sabotage:start", ({ roomId, type } = {}) => {
    const pid = sockToPlayer.get(socket.id);
    const r = rooms.get(roomId);
    const p = r?.players[pid];
    const spec = SABOTAGES[type];
    if (!r || !r.started || r.meeting?.active || !p || !p.isImposter || !spec || r.sabotage) return;
    if (Date.now() - r.lastSabotageAt < 15000 && !r.freeplay) {
      return socket.emit("game:notif", { message: "Sabotage cooling down…" });
    }
    r.lastSabotageAt = Date.now();
    const endsAt = spec.timerSec ? Date.now() + spec.timerSec * 1000 : null;
    r.sabotage = { ...spec, endsAt };
    io.to(r.id).emit("sabotage:started", r.sabotage);
    if (spec.timerSec) {
      r._sabTimer = setTimeout(() => {
        if (r.started && r.sabotage?.type === type && !r.freeplay) {
          endGame(io, r, "impostor", `${spec.label} was not fixed in time!`);
        } else if (r.sabotage?.type === type) {
          r.sabotage = null;
          io.to(r.id).emit("sabotage:fixed", { type });
        }
      }, spec.timerSec * 1000);
    }
  });

  socket.on("sabotage:fix", ({ roomId } = {}) => {
    const r = rooms.get(roomId);
    if (!r || !r.sabotage) return;
    const type = r.sabotage.type;
    if (r._sabTimer) { clearTimeout(r._sabTimer); r._sabTimer = null; }
    r.sabotage = null;
    io.to(r.id).emit("sabotage:fixed", { type });
  });

  socket.on("meeting:start", ({ roomId, reason, bodyColor } = {}) => {
    const pid = sockToPlayer.get(socket.id);
    const r = rooms.get(roomId);
    const p = r?.players[pid];
    if (!r || !r.started || !p || !p.isAlive || r.meeting?.active) return;
    if (r.sabotage && r.sabotage.timerSec && reason === "emergency") {
      return socket.emit("game:notif", { message: "Fix the emergency sabotage first!" });
    }
    if (r._sabTimer) { clearTimeout(r._sabTimer); r._sabTimer = null; }
    r.sabotage = null;
    const dur = 50000;
    r.meeting = { active: true, callerId: pid, reason: reason || "emergency", bodyColor: bodyColor || null, votes: {}, endsAt: Date.now() + dur };
    r._meetingTimer = setTimeout(() => finishMeeting(io, r), dur);
    io.to(r.id).emit("meeting:started", {
      roomId: r.id, callerId: pid, callerName: p.name, reason: r.meeting.reason,
      bodyColor: r.meeting.bodyColor, endsAt: r.meeting.endsAt, room: publicRoom(r),
    });
  });

  socket.on("meeting:vote", ({ roomId, votedForId } = {}) => {
    const pid = sockToPlayer.get(socket.id);
    const r = rooms.get(roomId);
    const p = r?.players[pid];
    if (!r || !r.meeting?.active || !p || !p.isAlive) return;
    if (r.meeting.votes[pid]) return;
    r.meeting.votes[pid] = votedForId || "SKIP";
    io.to(r.id).emit("meeting:voted", { voterId: pid, votedIds: Object.keys(r.meeting.votes) });
    const aliveCount = Object.values(r.players).filter((x) => x.isAlive).length;
    if (Object.keys(r.meeting.votes).length >= aliveCount) {
      setTimeout(() => finishMeeting(io, r), 900);
    }
  });

  socket.on("chat:send", ({ roomId, message } = {}) => {
    const pid = sockToPlayer.get(socket.id);
    const r = rooms.get(roomId);
    const p = r?.players[pid];
    const text = String(message || "").trim().slice(0, 160);
    if (!r || !p || !text) return;
    const payload = { id: pid, name: p.name, color: p.color, isAlive: p.isAlive, text, at: Date.now() };
    // Ghosts only chat with ghosts during active games
    if (r.started && !p.isAlive) {
      for (const other of Object.values(r.players)) {
        if (!other.isAlive) io.sockets.sockets.get(other.socketId)?.emit("chat:message", payload);
      }
    } else {
      io.to(r.id).emit("chat:message", payload);
    }
  });

  socket.on("disconnect", () => {
    const pid = sockToPlayer.get(socket.id);
    sockToPlayer.delete(socket.id);
    if (pid) leaveRoom(socket, pid);
  });
});

function joinRoom(socket, p, room) {
  if (p.roomId && p.roomId !== room.id) leaveRoom(socket, p.id);
  p.roomId = room.id;
  const sp = SPAWNS[Object.keys(room.players).length % SPAWNS.length];
  room.players[p.id] = {
    id: p.id, name: p.name, color: p.color, socketId: socket.id,
    isAlive: true, isImposter: false, inVent: false,
    x: 615 + (Math.random() - 0.5) * 90, y: 500 + (Math.random() - 0.5) * 70,
    d: "right", moving: false, tasks: [], doneTasks: [], lastKillAt: 0,
  };
  socket.join(room.id);
  const pub = publicRoom(room);
  socket.emit("room:joined", { roomId: room.id, room: pub, playerId: p.id });
  socket.to(room.id).emit("room:updated", { room: pub });
}

function leaveRoom(socket, pid) {
  const p = players.get(pid);
  if (!p || !p.roomId) return;
  const r = rooms.get(p.roomId);
  p.roomId = null;
  if (!r) return;
  delete r.players[pid];
  socket.leave(r.id);
  const rem = Object.values(r.players);
  if (!rem.length) {
    clearTimers(r);
    rooms.delete(r.id);
    return;
  }
  if (r.hostId === pid) r.hostId = rem[0].id;
  io.to(r.id).emit("room:updated", { room: publicRoom(r) });
  checkWin(io, r);
}

server.listen(PORT, () => console.log(`Herb Among Us server listening on :${PORT}`));
