// Herb Ultimate Among Us Client — HTML5 Canvas + Socket.IO on The Skeld.
// Features: Skeld & Lobby collision maps, Crewmate/Impostor roles, Vision Cone + Lights Sabotage dimming,
// 8 Skeld Tasks with 6 interactive mini-games, 4 Connected Skeld Vent Loops, Lights/Reactor/O2 Sabotages,
// Kill Cooldown + Dead Bodies + Ghosts, Emergency Meetings + Report + Voting + Chat + Ejection,
// Solo Freeplay mode, and iPad-first touch joystick + desktop WASD controls.
(function () {
  const API = window.__AMONG_US_API || "";
  const COLORS = [
    "#c51111", "#132ed1", "#117f2d", "#ed54ba", "#ef7d0e", "#f5f557",
    "#3f474e", "#d6e0f0", "#6b2fbb", "#71491e", "#38fedc", "#50ef39"
  ];
  // 4 authentic connected Skeld vent loops (in 1000x560 Skeld pixel coordinates)
  const VENT_LOOPS = [
    [
      { id: "v_med",  name: "MedBay",       x: 366, y: 238 },
      { id: "v_elec", name: "Electrical",   x: 385, y: 315 },
      { id: "v_sec",  name: "Security",     x: 312, y: 290 },
    ],
    [
      { id: "v_cafe", name: "Cafeteria",    x: 650, y: 198 },
      { id: "v_adm",  name: "Admin",        x: 656, y: 354 },
      { id: "v_hall", name: "Hallway",      x: 782, y: 240 },
    ],
    [
      { id: "v_weap", name: "Weapons",      x: 798, y: 128 },
      { id: "v_nav",  name: "Navigation",   x: 925, y: 228 },
      { id: "v_shld", name: "Shields",      x: 786, y: 444 },
    ],
    [
      { id: "v_ueng", name: "Upper Engine", x: 215, y: 148 },
      { id: "v_reac", name: "Reactor",      x: 148, y: 222 },
      { id: "v_leng", name: "Lower Engine", x: 215, y: 405 },
    ],
  ];
  const ALL_VENTS = VENT_LOOPS.flatMap((loop, li) => loop.map((v) => ({ ...v, loopIdx: li })));
  const EMERGENCY_BTN = { x: 560, y: 130 };
  const SCALE = 2.6; // World render scale for crisp Skeld view

  const $ = (id) => document.getElementById(id);
  const canvas = $("game"), ctx = canvas.getContext("2d");
  const prevCanvas = $("preview"), prevCtx = prevCanvas.getContext("2d");

  const playerId = (() => {
    try {
      let id = localStorage.getItem("au.pid");
      if (!id) { id = "p_" + Math.random().toString(36).slice(2, 10); localStorage.setItem("au.pid", id); }
      return id;
    } catch (e) { return "p_" + Math.random().toString(36).slice(2, 10); }
  })();

  let myName = (() => { try { return localStorage.getItem("au.name") || "Crewmate"; } catch (e) { return "Crewmate"; } })();
  let myColor = (() => { try { return localStorage.getItem("au.color") || COLORS[0]; } catch (e) { return COLORS[0]; } })();

  // Game state
  const state = {
    connected: false,
    room: null,
    role: "crewmate", // crewmate | impostor
    freeplay: false,
    impostorIds: new Set(),
    myTasks: [],
    doneTasks: new Set(),
    inVent: false,
    currentVent: null,
    killCdUntil: 0,
    killCooldownSec: 18,
    chat: [],
    modalKind: null,
    me: { x: 615, y: 500, d: "right", moving: false },
    others: new Map(), // id -> { x, y, tx, ty, d, moving, name, color, isAlive, inVent }
    maps: {
      lobby: { img: new Image(), col: null, w: 1230, h: 998, tw: 8, th: 8, cols: 154, rows: 126 },
      skeld: { img: new Image(), col: null, w: 1000, h: 560, tw: 8, th: 8, cols: 126, rows: 70 },
    },
    keys: new Set(),
    joy: { dx: 0, dy: 0 },
    walkPhase: 0,
    lastSend: 0,
  };

  // Load maps & collision grids
  state.maps.lobby.img.src = "./assets/map/Lobby.png";
  state.maps.skeld.img.src = "./assets/map/skled.png";
  fetch("./assets/map/lobby.json").then((r) => r.json()).then((j) => {
    const c = j.layers.find((l) => l.name === "collisions");
    if (c) { state.maps.lobby.col = c.data; state.maps.lobby.cols = j.width; state.maps.lobby.rows = j.height; }
  }).catch(() => {});
  fetch("./assets/map/map.json").then((r) => r.json()).then((j) => {
    const c = j.layers.find((l) => l.name === "collisions");
    if (c) { state.maps.skeld.col = c.data; state.maps.skeld.cols = j.width; state.maps.skeld.rows = j.height; }
  }).catch(() => {});

  // Crewmate canvas sprite renderer (recolors cleanly to any Among Us color!)
  function drawCrewmate(c, x, y, color, facingLeft, walkT, isAlive, isGhost, name, nameColor) {
    c.save();
    c.translate(x, y);
    if (isGhost) c.globalAlpha = 0.45;
    // Shadow
    if (!isGhost) {
      c.fillStyle = "rgba(0,0,0,0.35)";
      c.beginPath(); c.ellipse(0, 14, 12, 5, 0, 0, Math.PI * 2); c.fill();
    }
    const dir = facingLeft ? -1 : 1;
    const bob = walkT ? Math.abs(Math.sin(walkT * 10)) * 3 : 0;
    c.translate(0, -bob);
    c.scale(dir, 1);

    // Backpack
    c.fillStyle = shade(color, -28);
    c.strokeStyle = "#0b0f16"; c.lineWidth = 2.2;
    roundRect(c, -15, -6, 7, 15, 3); c.fill(); c.stroke();

    // Body + Legs
    c.fillStyle = color;
    if (isGhost) {
      c.beginPath();
      c.arc(0, -6, 11, Math.PI, 0);
      c.lineTo(11, 10); c.quadraticCurveTo(5, 6, 0, 11); c.quadraticCurveTo(-5, 6, -11, 10);
      c.closePath(); c.fill(); c.stroke();
    } else {
      const leg = walkT ? Math.sin(walkT * 10) * 3.5 : 0;
      roundRect(c, -9, 4 + leg, 7, 10, 3); c.fill(); c.stroke();
      roundRect(c, 2, 4 - leg, 7, 10, 3); c.fill(); c.stroke();
      roundRect(c, -11, -14, 22, 22, 10); c.fill(); c.stroke();
    }
    // Visor
    c.fillStyle = "#8ee4ff";
    roundRect(c, -1, -10, 13, 8, 4); c.fill(); c.stroke();
    c.fillStyle = "rgba(255,255,255,0.65)";
    roundRect(c, 2, -9, 6, 3, 1.5); c.fill();

    c.scale(dir, 1);
    if (name) {
      c.font = "700 11px -apple-system, system-ui, sans-serif";
      c.textAlign = "center";
      c.lineWidth = 3; c.strokeStyle = "rgba(0,0,0,0.85)";
      c.strokeText(name, 0, -21);
      c.fillStyle = nameColor || "#ffffff";
      c.fillText(name, 0, -21);
    }
    c.restore();
  }

  function drawBody(c, x, y, color) {
    c.save(); c.translate(x, y);
    c.fillStyle = "rgba(180, 15, 25, 0.55)";
    c.beginPath(); c.ellipse(0, 6, 16, 7, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = color; c.strokeStyle = "#0b0f16"; c.lineWidth = 2;
    roundRect(c, -10, -4, 18, 12, 5); c.fill(); c.stroke();
    // Little white bone
    c.fillStyle = "#f8fafc";
    roundRect(c, 5, -3, 9, 4, 2); c.fill(); c.stroke();
    c.beginPath(); c.arc(14, -3, 2.5, 0, Math.PI * 2); c.arc(14, 1, 2.5, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function shade(hex, amt) {
    let n = parseInt(hex.slice(1), 16);
    const r = Math.max(0, Math.min(255, (n >> 16) + amt));
    const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
    const b = Math.max(0, Math.min(255, (n & 255) + amt));
    return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function paintPreview() {
    prevCtx.clearRect(0, 0, 120, 140);
    prevCtx.save(); prevCtx.scale(2.1, 2.1);
    drawCrewmate(prevCtx, 29, 39, myColor, false, 0, true, false, myName, "#fff");
    prevCtx.restore();
  }

  // Build Menu UI
  $("nameInput").value = myName;
  $("nameInput").oninput = (e) => {
    myName = e.target.value.trim() || "Crewmate";
    try { localStorage.setItem("au.name", myName); } catch (_) {}
    paintPreview();
  };
  COLORS.forEach((col) => {
    const b = document.createElement("button");
    b.className = "swatch" + (col === myColor ? " on" : "");
    b.style.background = col;
    b.onclick = () => {
      myColor = col;
      try { localStorage.setItem("au.color", col); } catch (_) {}
      document.querySelectorAll(".swatch").forEach((s) => s.classList.toggle("on", s === b));
      paintPreview();
    };
    $("colorGrid").appendChild(b);
  });
  paintPreview();

  function toast(msg, ms = 2600) {
    const t = $("toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, ms);
  }

  // Socket.IO connection
  const socket = window.io(API || undefined, { withCredentials: false, transports: ["websocket", "polling"] });

  function register() {
    socket.emit("player:register", { id: playerId, name: myName, color: myColor });
  }

  async function refreshRooms() {
    const box = $("roomsList");
    try {
      const r = await fetch((API || "") + "/rooms", { cache: "no-store" });
      const list = await r.json();
      if (!Array.isArray(list) || !list.length) {
        box.innerHTML = '<div class="muted">No open rooms yet — create one!</div>';
        return;
      }
      box.innerHTML = "";
      list.forEach((rm) => {
        const row = document.createElement("div"); row.className = "room-row";
        row.innerHTML = `<span><b>${esc(rm.id)}</b> · ${esc(rm.hostName)}</span><span>${rm.playerCount}/${rm.maxPlayers}</span>`;
        row.onclick = () => { register(); socket.emit("room:join", { playerId, roomId: rm.id }); };
        box.appendChild(row);
      });
    } catch (e) {
      box.innerHTML = '<div class="muted">Could not fetch rooms</div>';
    }
  }

  socket.on("connect", () => {
    state.connected = true;
    $("connStatus").textContent = "Server online"; $("connStatus").className = "conn-status ok";
    register(); refreshRooms();
  });
  socket.on("disconnect", () => {
    state.connected = false;
    $("connStatus").textContent = "Reconnecting…"; $("connStatus").className = "conn-status";
  });
  socket.on("room:error", ({ message }) => toast(message || "Room error"));
  socket.on("game:notif", ({ message }) => toast(message));

  socket.on("room:joined", ({ room }) => {
    state.chat = [];
    syncRoom(room);
    $("menu").hidden = true; $("hud").hidden = false;
    closeModal();
  });
  socket.on("room:updated", ({ room }) => syncRoom(room));

  socket.on("game:started", ({ room, role, freeplay, impostorIds, tasks, killCooldown }) => {
    state.role = role;
    state.freeplay = !!freeplay;
    state.impostorIds = new Set(impostorIds || []);
    state.myTasks = tasks || [];
    state.doneTasks = new Set();
    state.inVent = false; state.currentVent = null;
    state.killCooldownSec = killCooldown || 18;
    state.killCdUntil = Date.now() + 8000;
    syncRoom(room);
    showSplash(
      freeplay ? "FREEPLAY MODE" : (role === "impostor" ? "IMPOSTOR" : "CREWMATE"),
      freeplay ? "All tasks, vents & sabotages unlocked to practice!" : (role === "impostor" ? "Sabotage and eliminate Crewmates." : "Finish all tasks or vote out the Impostor."),
      role === "impostor" ? "imp" : "crew",
      2400
    );
  });

  socket.on("player:moved", (d) => {
    if (d.id === playerId) return;
    const o = state.others.get(d.id);
    if (o) { o.tx = d.x; o.ty = d.y; o.d = d.d; o.moving = d.moving; o.inVent = !!d.inVent; }
  });

  socket.on("player:vent", ({ id, inVent, x, y }) => {
    if (id === playerId) { state.inVent = inVent; state.me.x = x; state.me.y = y; renderVentBar(); }
    else { const o = state.others.get(id); if (o) { o.inVent = inVent; o.x = o.tx = x; o.y = o.ty = y; } }
  });

  socket.on("task:progress", ({ taskProgress, playerId: who, taskId }) => {
    if (state.room) state.room.taskProgress = taskProgress;
    if (who === playerId) state.doneTasks.add(taskId);
    renderHud();
  });

  socket.on("player:killed", ({ killerId, victimId, body, killCooldown }) => {
    if (state.room) state.room.bodies.push(body);
    if (victimId === playerId) {
      const meP = state.room?.players.find((p) => p.id === playerId);
      if (meP) meP.isAlive = false;
      toast("You were eliminated! You are now a Ghost (you can walk through walls & finish tasks).", 4200);
    } else {
      const o = state.others.get(victimId);
      if (o) o.isAlive = false;
      const p = state.room?.players.find((x) => x.id === victimId);
      if (p) p.isAlive = false;
    }
    if (killerId === playerId) state.killCdUntil = Date.now() + (killCooldown || 18) * 1000;
    renderHud();
  });

  socket.on("sabotage:started", (sab) => {
    if (state.room) state.room.sabotage = sab;
    toast(`⚠️ ${sab.label} in ${sab.room}!`, 3500);
    renderHud();
  });
  socket.on("sabotage:fixed", ({ type }) => {
    if (state.room) state.room.sabotage = null;
    if (state.modalKind === "sabfix") closeModal();
    toast(`✅ ${type.toUpperCase()} fixed!`);
    renderHud();
  });

  socket.on("meeting:started", (data) => {
    syncRoom(data.room);
    state.inVent = false; state.currentVent = null; renderVentBar();
    openMeeting(data);
  });
  socket.on("meeting:voted", ({ votedIds }) => {
    if (state.room?.meeting) state.room.meeting.votedIds = votedIds;
    if (state.modalKind === "meeting") renderMeetingVotes();
  });
  socket.on("meeting:ended", ({ ejected, tie, room }) => {
    syncRoom(room);
    const title = ejected ? `${ejected.name} was ejected.` : (tie ? "No one was ejected (Tie)" : "No one was ejected (Skipped)");
    const sub = ejected ? (ejected.isImposter ? `${ejected.name} was An Impostor!` : `${ejected.name} was not An Impostor.`) : "";
    showSplash(title, sub, ejected?.isImposter ? "win" : "crew", 3200);
  });

  socket.on("game:ended", ({ winner, reason, impostors, room }) => {
    syncRoom(room);
    const names = (impostors || []).map((i) => i.name).join(", ") || "None";
    showSplash(
      winner === "crew" ? "CREWMATES WIN!" : "IMPOSTORS WIN!",
      `${reason} (Impostor: ${names})`,
      winner === "crew" ? "win" : "imp",
      4200
    );
  });

  socket.on("chat:message", (msg) => {
    state.chat.push(msg);
    if (state.chat.length > 60) state.chat.shift();
    if (state.modalKind === "meeting" || state.modalKind === "chat") renderChatFeed();
    else toast(`${msg.name}: ${msg.text}`, 2200);
  });

  function syncRoom(room) {
    state.room = room;
    const seen = new Set();
    for (const p of room.players) {
      seen.add(p.id);
      if (p.id === playerId) {
        state.me.x = p.x; state.me.y = p.y; state.me.d = p.d || "right";
      } else {
        const ex = state.others.get(p.id);
        state.others.set(p.id, {
          ...p, x: ex ? ex.x : p.x, y: ex ? ex.y : p.y, tx: p.x, ty: p.y
        });
      }
    }
    for (const id of [...state.others.keys()]) if (!seen.has(id)) state.others.delete(id);
    renderHud();
  }

  function amAlive() {
    return state.room?.players.find((p) => p.id === playerId)?.isAlive !== false;
  }
  function canImpostor() {
    return state.room?.started && (state.role === "impostor" || state.freeplay);
  }
  function canDoTasks() {
    return state.room?.started && (state.role === "crewmate" || state.freeplay);
  }

  // Menu buttons
  $("btnHost").onclick = () => { register(); socket.emit("room:create", { hostId: playerId }); };
  $("btnFreeplay").onclick = () => {
    register();
    socket.once("room:joined", ({ roomId }) => socket.emit("game:start", { roomId, freeplay: true }));
    socket.emit("room:create", { hostId: playerId });
  };
  $("btnJoin").onclick = () => {
    const code = $("codeInput").value.trim().toUpperCase();
    if (!code) return toast("Enter a room code");
    register(); socket.emit("room:join", { playerId, roomId: code });
  };
  $("btnRefresh").onclick = refreshRooms;
  $("btnLeave").onclick = () => {
    socket.emit("room:leave", { playerId });
    state.room = null; state.inVent = false;
    $("hud").hidden = true; $("menu").hidden = false; closeModal(); refreshRooms();
  };
  $("btnStartGame").onclick = () => socket.emit("game:start", { roomId: state.room.id, freeplay: false });
  $("btnStartFree").onclick = () => socket.emit("game:start", { roomId: state.room.id, freeplay: true });
  $("btnMap").onclick = () => state.modalKind === "map" ? closeModal() : openMap(false);
  $("btnChatToggle").onclick = () => state.modalKind === "chat" ? closeModal() : openChatModal();
  $("roomBadge").onclick = () => {
    if (!state.room) return;
    navigator.clipboard?.writeText(state.room.id).then(() => toast(`Copied room code ${state.room.id}!`)).catch(() => {});
  };

  // HUD rendering
  function renderHud() {
    const r = state.room;
    if (!r) return;
    $("roomBadge").hidden = false;
    $("roomCodeTxt").textContent = r.id;
    const isHost = r.hostId === playerId;
    $("lobbyBar").hidden = r.started;
    if (!r.started) {
      $("lobbyCount").textContent = `${r.players.length} / ${r.settings.maxPlayers} Players`;
      $("btnStartGame").hidden = !isHost || r.players.length < 2;
      $("btnStartFree").hidden = !isHost;
    }
    $("roleBadge").hidden = !r.started;
    if (r.started) {
      $("roleBadge").textContent = state.freeplay ? "FREEPLAY" : (state.role === "impostor" ? "IMPOSTOR" : (amAlive() ? "CREWMATE" : "GHOST"));
      $("roleBadge").className = "pill-badge " + (state.role === "impostor" ? "imp" : "crew");
    }
    $("taskFill").style.width = (r.taskProgress?.pct || 0) + "%";
    const tl = $("taskList"); tl.innerHTML = "";
    if (r.sabotage) {
      const d = document.createElement("div"); d.className = "task-item sab";
      d.textContent = `⚠️ ${r.sabotage.label} (${r.sabotage.room})`;
      tl.appendChild(d);
    }
    if (r.started) {
      state.myTasks.forEach((t) => {
        const d = document.createElement("div");
        d.className = "task-item" + (state.doneTasks.has(t.id) ? " done" : "");
        d.textContent = `${t.room}: ${t.label}`;
        tl.appendChild(d);
      });
    } else {
      tl.innerHTML = '<div class="task-item">Waiting in Lobby…</div>';
    }
    $("sabBanner").hidden = !r.sabotage;
    if (r.sabotage) $("sabText").textContent = `⚠️ ${r.sabotage.label.toUpperCase()} — ${r.sabotage.room.toUpperCase()}`;
    $("actSabotage").hidden = !canImpostor() || !amAlive();
    $("actKill").hidden = !canImpostor() || !amAlive() || state.freeplay;
    $("actReport").hidden = !r.started || !amAlive();
  }

  // Context-sensitive action triggers
  function nearestTarget() {
    const r = state.room;
    if (!r || !r.started) return null;
    const { x, y } = state.me;
    if (r.sabotage && Math.hypot(x - r.sabotage.x, y - r.sabotage.y) < 55) return { kind: "sabfix", data: r.sabotage };
    if (amAlive() && Math.hypot(x - EMERGENCY_BTN.x, y - EMERGENCY_BTN.y) < 58) return { kind: "emergency" };
    if (canDoTasks()) {
      for (const t of state.myTasks) {
        if (!state.doneTasks.has(t.id) && Math.hypot(x - t.x, y - t.y) < 50) return { kind: "task", data: t };
      }
    }
    return null;
  }
  function nearestBody() {
    if (!state.room?.started || !amAlive()) return null;
    for (const b of state.room.bodies || []) {
      if (Math.hypot(state.me.x - b.x, state.me.y - b.y) < 62) return b;
    }
    return null;
  }
  function nearestVictim() {
    if (!canImpostor() || !amAlive() || state.inVent) return null;
    let best = null, bestD = 75;
    for (const o of state.others.values()) {
      if (!o.isAlive || state.impostorIds.has(o.id) || o.inVent) continue;
      const d = Math.hypot(state.me.x - o.x, state.me.y - o.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  }
  function nearestVent() {
    if (!canImpostor() || !amAlive()) return null;
    for (const v of ALL_VENTS) {
      if (Math.hypot(state.me.x - v.x, state.me.y - v.y) < 42) return v;
    }
    return null;
  }

  function doUse() {
    const t = nearestTarget();
    if (!t) return;
    if (t.kind === "emergency") socket.emit("meeting:start", { roomId: state.room.id, reason: "emergency" });
    else if (t.kind === "sabfix") openSabotageFix(t.data);
    else if (t.kind === "task") openTaskGame(t.data);
  }
  function doReport() {
    const b = nearestBody();
    if (b) socket.emit("meeting:start", { roomId: state.room.id, reason: "body", bodyColor: b.color });
  }
  function doKill() {
    if (Date.now() < state.killCdUntil) return;
    const v = nearestVictim();
    if (v) socket.emit("player:kill", { roomId: state.room.id, targetId: v.id });
  }
  function doVent() {
    if (state.inVent) {
      socket.emit("vent:toggle", { roomId: state.room.id, inVent: false, x: state.me.x, y: state.me.y });
      state.currentVent = null;
      return;
    }
    const v = nearestVent();
    if (!v) return;
    state.currentVent = v;
    socket.emit("vent:toggle", { roomId: state.room.id, inVent: true, x: v.x, y: v.y });
  }
  function renderVentBar() {
    const bar = $("ventBar");
    if (!state.inVent || !state.currentVent) { bar.hidden = true; return; }
    bar.hidden = false;
    const loop = VENT_LOOPS[state.currentVent.loopIdx];
    const box = $("ventTargets"); box.innerHTML = "";
    loop.forEach((v) => {
      if (v.id === state.currentVent.id) return;
      const b = document.createElement("button"); b.className = "btn accent"; b.textContent = "→ " + v.name;
      b.onclick = () => {
        state.currentVent = { ...v, loopIdx: state.currentVent.loopIdx };
        socket.emit("vent:toggle", { roomId: state.room.id, inVent: true, x: v.x, y: v.y });
        renderVentBar();
      };
      box.appendChild(b);
    });
  }

  $("actUse").onclick = doUse;
  $("actReport").onclick = doReport;
  $("actKill").onclick = doKill;
  $("actVent").onclick = doVent;
  $("actSabotage").onclick = () => openMap(true);

  // Keyboard & Touch Joystick
  addEventListener("keydown", (e) => {
    if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    const k = e.key.toLowerCase();
    state.keys.add(k);
    if (k === "e" || k === " ") doUse();
    else if (k === "q") doKill();
    else if (k === "r") doReport();
    else if (k === "v") doVent();
    else if (k === "m") state.modalKind === "map" ? closeModal() : openMap(false);
    else if (k === "escape" && state.modalKind && state.modalKind !== "meeting") closeModal();
  });
  addEventListener("keyup", (e) => state.keys.delete(e.key.toLowerCase()));

  // Touch joystick (works smoothly on iPad & touchscreens)
  const pad = $("joyPad"), knob = $("joyKnob");
  let joyPid = null, jcx = 0, jcy = 0, jR = 42;
  pad.addEventListener("pointerdown", (e) => {
    e.preventDefault(); joyPid = e.pointerId; pad.setPointerCapture(joyPid);
    const r = pad.getBoundingClientRect(); jcx = r.left + r.width / 2; jcy = r.top + r.height / 2;
    updJoy(e.clientX, e.clientY);
  });
  function updJoy(x, y) {
    let dx = x - jcx, dy = y - jcy, dist = Math.hypot(dx, dy);
    if (dist > jR) { dx = dx / dist * jR; dy = dy / dist * jR; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    state.joy.dx = dist > 8 ? dx / jR : 0;
    state.joy.dy = dist > 8 ? dy / jR : 0;
  }
  pad.addEventListener("pointermove", (e) => { if (e.pointerId === joyPid) { e.preventDefault(); updJoy(e.clientX, e.clientY); } });
  const endJoy = (e) => { if (e.pointerId === joyPid) { joyPid = null; knob.style.transform = ""; state.joy.dx = state.joy.dy = 0; } };
  pad.addEventListener("pointerup", endJoy); pad.addEventListener("pointercancel", endJoy);

  // Collision check against Tiled JSON layer
  function isWall(mapObj, x, y) {
    if (!mapObj.col) return false;
    const gx = Math.floor(x / mapObj.tw), gy = Math.floor(y / mapObj.th);
    if (gx < 0 || gy < 0 || gx >= mapObj.cols || gy >= mapObj.rows) return true;
    return mapObj.col[gy * mapObj.cols + gx] !== 0;
  }

  // Main 60fps loop
  let lastT = performance.now();
  function resize() { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; }
  addEventListener("resize", resize); resize();

  function tick(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    const r = state.room;
    if (r) {
      const mapObj = r.started ? state.maps.skeld : state.maps.lobby;
      // Input vector
      let vx = state.joy.dx, vy = state.joy.dy;
      if (!state.modalKind && !state.inVent) {
        if (state.keys.has("w") || state.keys.has("arrowup")) vy -= 1;
        if (state.keys.has("s") || state.keys.has("arrowdown")) vy += 1;
        if (state.keys.has("a") || state.keys.has("arrowleft")) vx -= 1;
        if (state.keys.has("d") || state.keys.has("arrowright")) vx += 1;
      } else { vx = vy = 0; }
      const len = Math.hypot(vx, vy);
      const speed = r.started ? 115 : 155;
      if (len > 0.05) {
        vx = (vx / Math.max(1, len)) * speed * dt;
        vy = (vy / Math.max(1, len)) * speed * dt;
        const ghost = !amAlive();
        const nx = state.me.x + vx, ny = state.me.y + vy;
        if (ghost || !isWall(mapObj, nx, state.me.y)) state.me.x = Math.max(16, Math.min(mapObj.w - 16, nx));
        if (ghost || !isWall(mapObj, state.me.x, ny)) state.me.y = Math.max(16, Math.min(mapObj.h - 16, ny));
        if (vx < -0.1) state.me.d = "left"; else if (vx > 0.1) state.me.d = "right";
        state.me.moving = true; state.walkPhase += dt;
      } else { state.me.moving = false; }

      if (now - state.lastSend > 45) {
        state.lastSend = now;
        socket.emit("player:move", { roomId: r.id, x: state.me.x, y: state.me.y, d: state.me.d, moving: state.me.moving });
      }
      // Smoothly interpolate other players
      for (const o of state.others.values()) {
        o.x += (o.tx - o.x) * Math.min(1, dt * 14);
        o.y += (o.ty - o.y) * Math.min(1, dt * 14);
      }

      // Update action buttons + timers
      const nt = nearestTarget();
      $("actUse").disabled = !nt || state.inVent;
      $("actUse").textContent = nt?.kind === "emergency" ? "MEETING" : (nt?.kind === "sabfix" ? "FIX" : "USE");
      $("actReport").disabled = !nearestBody() || state.inVent;
      const nv = nearestVent();
      $("actVent").hidden = !canImpostor() || !amAlive() || (!state.inVent && !nv);
      $("actVent").textContent = state.inVent ? "EXIT VENT" : "VENT";
      const cdLeft = Math.max(0, Math.ceil((state.killCdUntil - Date.now()) / 1000));
      $("killCd").textContent = cdLeft > 0 ? cdLeft + "s" : "";
      $("actKill").disabled = cdLeft > 0 || !nearestVictim() || state.inVent;
      if (r.sabotage?.endsAt) {
        const sLeft = Math.max(0, Math.ceil((r.sabotage.endsAt - Date.now()) / 1000));
        $("sabTimer").textContent = sLeft + "s";
      } else { $("sabTimer").textContent = ""; }

      renderWorld(mapObj, r);
    }
    requestAnimationFrame(tick);
  }

  function renderWorld(mapObj, r) {
    const W = canvas.width, H = canvas.height, dpr = devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#050811"; ctx.fillRect(0, 0, W, H);
    const sc = SCALE * dpr;
    ctx.translate(W / 2 - state.me.x * sc, H / 2 - state.me.y * sc);
    ctx.scale(sc, sc);

    if (mapObj.img.complete) ctx.drawImage(mapObj.img, 0, 0, mapObj.w, mapObj.h);

    if (r.started) {
      // Draw Skeld vents
      ALL_VENTS.forEach((v) => {
        ctx.fillStyle = "#475569"; ctx.strokeStyle = "#0f172a"; ctx.lineWidth = 1.5;
        roundRect(ctx, v.x - 10, v.y - 6, 20, 12, 3); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 1;
        for (let i = -6; i <= 6; i += 4) { ctx.beginPath(); ctx.moveTo(v.x + i, v.y - 4); ctx.lineTo(v.x + i, v.y + 4); ctx.stroke(); }
      });
      // Highlight active tasks in yellow
      if (canDoTasks()) {
        state.myTasks.forEach((t) => {
          if (state.doneTasks.has(t.id)) return;
          const pulse = 1 + Math.sin(performance.now() / 240) * 0.15;
          ctx.save(); ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(t.x, t.y, 12 * pulse, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        });
      }
      // Highlight active sabotage fix point in red
      if (r.sabotage) {
        const pulse = 1 + Math.sin(performance.now() / 160) * 0.2;
        ctx.save(); ctx.strokeStyle = "#ef4444"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(r.sabotage.x, r.sabotage.y, 16 * pulse, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      // Draw dead bodies
      (r.bodies || []).forEach((b) => drawBody(ctx, b.x, b.y, b.color));
    }

    // Draw other players
    for (const o of state.others.values()) {
      if (o.inVent) continue;
      if (!o.isAlive && amAlive()) continue; // living players can't see ghosts
      const nc = state.impostorIds.has(o.id) ? "#f87171" : "#fff";
      drawCrewmate(ctx, o.x, o.y, o.color, o.d === "left", o.moving ? state.walkPhase : 0, o.isAlive, !o.isAlive, o.name, nc);
    }
    // Draw self (unless hidden in vent)
    if (!state.inVent) {
      const nc = state.role === "impostor" ? "#f87171" : "#fff";
      drawCrewmate(ctx, state.me.x, state.me.y, myColor, state.me.d === "left", state.me.moving ? state.walkPhase : 0, amAlive(), !amAlive(), myName, nc);
    }

    // Vision / Lights Sabotage Darkness Overlay
    if (r.started && amAlive()) {
      const lightsOut = r.sabotage?.type === "lights" && state.role !== "impostor";
      const rad = (lightsOut ? 68 : (state.role === "impostor" ? 210 : 155)) * sc;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const grad = ctx.createRadialGradient(W / 2, H / 2, rad * 0.45, W / 2, H / 2, rad);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, lightsOut ? "rgba(0,0,0,0.94)" : "rgba(0,0,0,0.72)");
      ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    }
    // Red emergency alarm tint for Reactor/O2
    if (r.sabotage?.endsAt) {
      const a = 0.08 + Math.abs(Math.sin(performance.now() / 320)) * 0.14;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = `rgba(220,38,38,${a.toFixed(3)})`; ctx.fillRect(0, 0, W, H);
    }
  }
  requestAnimationFrame(tick);

  // ---- Modals (Tasks, Sabotage Fix, Map, Meeting, Chat, Splash) ----
  function openModal(kind, html) {
    state.modalKind = kind;
    const m = $("modal"); m.innerHTML = html; m.hidden = false;
    m.querySelector(".mclose")?.addEventListener("click", closeModal);
  }
  function closeModal() { state.modalKind = null; $("modal").hidden = true; $("modal").innerHTML = ""; }

  function showSplash(title, sub, cls, ms) {
    openModal("splash", `<div class="mcard splash ${cls || ""}"><h1>${esc(title)}</h1><p>${esc(sub || "")}</p></div>`);
    setTimeout(() => { if (state.modalKind === "splash") closeModal(); }, ms || 2600);
  }

  function openMap(sabMode) {
    if (!state.room?.started) return toast("Map unlocks once the match starts!");
    openModal("map", `
      <div class="mcard">
        <div class="mhead"><h2>${sabMode ? "Sabotage The Skeld" : "The Skeld — Map"}</h2><button class="mclose">✕</button></div>
        <div style="position:relative;width:100%;aspect-ratio:1000/560;border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,.15)">
          <img src="./assets/map/skled.png" style="width:100%;height:100%;display:block"/>
          <div id="mapPins" style="position:absolute;inset:0"></div>
        </div>
        ${sabMode ? `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px">
          <button class="btn danger" id="sLights">💡 Lights</button>
          <button class="btn danger" id="sReactor">☢️ Reactor</button>
          <button class="btn danger" id="sO2">💨 O2</button>
        </div>` : `<div class="muted" style="margin-top:8px">Blue = You · Yellow = Tasks · Red = Sabotage</div>`}
      </div>
    `);
    const pins = $("mapPins");
    const pin = (x, y, col, lbl) => {
      const d = document.createElement("div");
      d.style.cssText = `position:absolute;left:${(x / 10).toFixed(1)}%;top:${(y / 5.6).toFixed(1)}%;transform:translate(-50%,-50%);width:14px;height:14px;border-radius:50%;background:${col};border:2px solid #fff;box-shadow:0 0 8px ${col}`;
      d.title = lbl; pins.appendChild(d);
    };
    if (canDoTasks()) state.myTasks.forEach((t) => { if (!state.doneTasks.has(t.id)) pin(t.x, t.y, "#facc15", t.label); });
    if (state.room.sabotage) pin(state.room.sabotage.x, state.room.sabotage.y, "#ef4444", state.room.sabotage.label);
    pin(state.me.x, state.me.y, "#38bdf8", "You");
    if (sabMode) {
      $("sLights").onclick = () => { socket.emit("sabotage:start", { roomId: state.room.id, type: "lights" }); closeModal(); };
      $("sReactor").onclick = () => { socket.emit("sabotage:start", { roomId: state.room.id, type: "reactor" }); closeModal(); };
      $("sO2").onclick = () => { socket.emit("sabotage:start", { roomId: state.room.id, type: "o2" }); closeModal(); };
    }
  }

  // ---- Interactive Task Mini-Games ----
  function finishTask(taskId) {
    socket.emit("task:complete", { roomId: state.room.id, taskId });
    toast("✅ Task Completed!");
    closeModal();
  }

  function openTaskGame(t) {
    if (t.id === "wiring") {
      const cols = [["RED", "#ef4444"], ["BLUE", "#3b82f6"], ["YELLOW", "#eab308"], ["PINK", "#ec4899"]];
      const right = [...cols].sort(() => Math.random() - 0.5);
      let sel = null, done = new Set();
      openModal("task", `<div class="mcard"><div class="mhead"><h2>Fix Wiring (${t.room})</h2><button class="mclose">✕</button></div>
        <p class="muted">Tap a color on the left, then its matching color on the right.</p>
        <div class="wires-wrap"><div class="wire-col" id="wl"></div><div class="wire-col" id="wr"></div></div></div>`);
      cols.forEach(([n, c]) => {
        const b = document.createElement("button"); b.className = "wire-btn"; b.style.background = c; b.textContent = n;
        b.onclick = () => { if (done.has(n)) return; sel = n; $("wl").querySelectorAll("button").forEach((x) => x.classList.toggle("sel", x === b)); };
        $("wl").appendChild(b);
      });
      right.forEach(([n, c]) => {
        const b = document.createElement("button"); b.className = "wire-btn"; b.style.background = c; b.textContent = n;
        b.onclick = () => {
          if (sel === n) {
            done.add(n); b.classList.add("done");
            [...$("wl").children].find((x) => x.textContent === n)?.classList.add("done");
            sel = null;
            if (done.size === 4) finishTask(t.id);
          } else if (sel) toast("Wrong wire!");
        };
        $("wr").appendChild(b);
      });
    } else if (t.id === "shields") {
      const reds = new Set([0, 2, 4, 6, 8]);
      openModal("task", `<div class="mcard"><div class="mhead"><h2>Prime Shields</h2><button class="mclose">✕</button></div>
        <p class="muted">Tap all red shield cells to prime them.</p><div class="shield-grid" id="sg"></div></div>`);
      for (let i = 0; i < 9; i++) {
        const b = document.createElement("button");
        b.className = "shield-hex " + (reds.has(i) ? "red" : "ok");
        b.textContent = reds.has(i) ? "OFF" : "OK";
        b.onclick = () => {
          if (reds.has(i)) { reds.delete(i); b.className = "shield-hex ok"; b.textContent = "OK"; if (!reds.size) finishTask(t.id); }
        };
        $("sg").appendChild(b);
      }
    } else if (t.id === "reactor") {
      const seq = Array.from({ length: 4 }, () => Math.floor(Math.random() * 9));
      let step = 0, idx = 0, locked = true;
      openModal("task", `<div class="mcard"><div class="mhead"><h2>Start Reactor</h2><button class="mclose">✕</button></div>
        <p id="simMsg" class="muted">Watch the sequence…</p><div class="sim-grid" id="simG"></div></div>`);
      const cells = [];
      for (let i = 0; i < 9; i++) {
        const b = document.createElement("button"); b.className = "sim-cell";
        b.onclick = () => {
          if (locked) return;
          b.classList.add("lit"); setTimeout(() => b.classList.remove("lit"), 180);
          if (i === seq[idx]) {
            idx++;
            if (idx > step) {
              step++; idx = 0;
              if (step >= seq.length) return finishTask(t.id);
              playSeq();
            }
          } else { $("simMsg").textContent = "Oops! Watch again…"; idx = 0; playSeq(); }
        };
        cells.push(b); $("simG").appendChild(b);
      }
      function playSeq() {
        locked = true; $("simMsg").textContent = `Watch (${step + 1}/${seq.length})…`;
        seq.slice(0, step + 1).forEach((ci, k) => {
          setTimeout(() => { cells[ci].classList.add("lit"); setTimeout(() => cells[ci].classList.remove("lit"), 300); }, 450 + k * 520);
        });
        setTimeout(() => { locked = false; $("simMsg").textContent = "Your turn!"; }, 450 + (step + 1) * 520);
      }
      playSeq();
    } else if (t.id === "asteroids") {
      let hits = 0;
      openModal("task", `<div class="mcard"><div class="mhead"><h2>Clear Asteroids (<span id="astN">0</span>/8)</h2><button class="mclose">✕</button></div>
        <div id="astBox" style="position:relative;height:240px;background:#052e16;border:2px solid #22c55e;border-radius:14px;overflow:hidden"></div></div>`);
      const box = $("astBox");
      function spawn() {
        if (state.modalKind !== "task" || hits >= 8) return;
        const a = document.createElement("button");
        a.textContent = "☄️";
        a.style.cssText = `position:absolute;left:${10 + Math.random() * 75}%;top:${10 + Math.random() * 72}%;width:48px;height:48px;border-radius:50%;border:0;background:rgba(34,197,94,.2);font-size:26px;cursor:pointer`;
        a.onclick = () => { a.remove(); hits++; $("astN").textContent = hits; if (hits >= 8) finishTask(t.id); else spawn(); };
        box.appendChild(a);
      }
      spawn(); spawn(); spawn();
    } else if (t.id === "card") {
      openModal("task", `<div class="mcard"><div class="mhead"><h2>Swipe Card (Admin)</h2><button class="mclose">✕</button></div>
        <p id="cardMsg" class="muted">Slide the card smoothly from left to right.</p>
        <input id="cardSlider" type="range" min="0" max="100" value="0" style="width:100%;height:48px;accent-color:#34d399"/></div>`);
      let t0 = 0;
      $("cardSlider").oninput = (e) => {
        const v = +e.target.value;
        if (v > 5 && !t0) t0 = performance.now();
        if (v >= 98) {
          const dt = performance.now() - t0;
          if (dt < 180) { $("cardMsg").textContent = "Too fast! Try again."; e.target.value = 0; t0 = 0; }
          else if (dt > 2400) { $("cardMsg").textContent = "Too slow! Try again."; e.target.value = 0; t0 = 0; }
          else finishTask(t.id);
        }
      };
    } else {
      // Upload Data / MedBay Scan / Clean O2 Filter — crisp progress bar
      openModal("task", `<div class="mcard"><div class="mhead"><h2>${esc(t.label)} (${esc(t.room)})</h2><button class="mclose">✕</button></div>
        <div class="task-bar" style="height:18px;margin:18px 0"><div id="upFill" class="task-fill"></div></div>
        <button id="upGo" class="btn accent" style="width:100%">Start ${esc(t.label)}</button></div>`);
      $("upGo").onclick = () => {
        $("upGo").disabled = true;
        let pct = 0;
        const iv = setInterval(() => {
          if (state.modalKind !== "task") return clearInterval(iv);
          pct += 4; $("upFill").style.width = pct + "%";
          if (pct >= 100) { clearInterval(iv); finishTask(t.id); }
        }, 90);
      };
    }
  }

  function openSabotageFix(sab) {
    if (sab.type === "lights") {
      const sw = [false, true, false, false, true];
      openModal("sabfix", `<div class="mcard"><div class="mhead"><h2>Fix Lights (Electrical)</h2><button class="mclose">✕</button></div>
        <p class="muted">Flip all 5 switches ON (green) to restore power.</p><div class="switch-row" id="swRow"></div></div>`);
      sw.forEach((on, i) => {
        const b = document.createElement("button");
        b.className = "sw-btn " + (on ? "on" : "off"); b.textContent = on ? "ON" : "OFF";
        b.onclick = () => {
          sw[i] = !sw[i]; b.className = "sw-btn " + (sw[i] ? "on" : "off"); b.textContent = sw[i] ? "ON" : "OFF";
          if (sw.every(Boolean)) { socket.emit("sabotage:fix", { roomId: state.room.id }); closeModal(); }
        };
        $("swRow").appendChild(b);
      });
    } else if (sab.type === "o2") {
      const code = String(Math.floor(10000 + Math.random() * 90000));
      let cur = "";
      openModal("sabfix", `<div class="mcard"><div class="mhead"><h2>O2 Keypad — Code: <span style="color:#facc15">${code}</span></h2><button class="mclose">✕</button></div>
        <div id="o2Disp" style="text-align:center;font:800 28px monospace;letter-spacing:.2em;padding:10px;background:#0f172a;border-radius:12px">-----</div>
        <div class="keypad" id="o2Pad"></div></div>`);
      [1,2,3,4,5,6,7,8,9,"C",0,"✓"].forEach((k) => {
        const b = document.createElement("button"); b.textContent = k;
        b.onclick = () => {
          if (k === "C") cur = "";
          else if (k === "✓") { if (cur === code) { socket.emit("sabotage:fix", { roomId: state.room.id }); closeModal(); } else { toast("Wrong code!"); cur = ""; } }
          else if (cur.length < 5) cur += String(k);
          $("o2Disp").textContent = cur.padEnd(5, "-");
        };
        $("o2Pad").appendChild(b);
      });
    } else {
      openModal("sabfix", `<div class="mcard"><div class="mhead"><h2>Stabilize Reactor</h2><button class="mclose">✕</button></div>
        <p class="muted">Hold the scanner button to stabilize the reactor.</p>
        <div class="task-bar" style="height:18px;margin:12px 0"><div id="rFill" class="task-fill"></div></div>
        <button id="rHold" class="btn primary" style="width:100%;height:64px">🖐️ HOLD TO STABILIZE</button></div>`);
      let p = 0, iv = null;
      const start = (e) => {
        e.preventDefault();
        iv = setInterval(() => {
          p += 5; $("rFill").style.width = p + "%";
          if (p >= 100) { clearInterval(iv); socket.emit("sabotage:fix", { roomId: state.room.id }); closeModal(); }
        }, 100);
      };
      const stop = () => { clearInterval(iv); iv = null; };
      $("rHold").addEventListener("pointerdown", start);
      $("rHold").addEventListener("pointerup", stop);
      $("rHold").addEventListener("pointerleave", stop);
    }
  }

  // ---- Emergency Meeting & Voting ----
  let selectedVote = null;
  function openMeeting(data) {
    selectedVote = null;
    openModal("meeting", `
      <div class="mcard">
        <div class="mhead">
          <h2>${data.reason === "body" ? "🚨 DEAD BODY REPORTED" : "🚨 EMERGENCY MEETING"}</h2>
          <span id="meetTimer" style="font-weight:800;color:#facc15">50s</span>
        </div>
        <div style="font-size:13px;color:#9eb0c2">Called by <b>${esc(data.callerName)}</b></div>
        <div id="meetGrid" class="meet-grid"></div>
        <div style="display:flex;gap:8px;margin:8px 0">
          <button id="btnVote" class="btn primary" style="flex:1" ${amAlive() ? "" : "disabled"}>Confirm Vote</button>
          <button id="btnSkip" class="btn" ${amAlive() ? "" : "disabled"}>Skip Vote</button>
        </div>
        <div id="chatFeed" class="chat-box"></div>
        <form id="chatForm" class="chat-row"><input id="chatInp" placeholder="${amAlive() ? "Discuss who is sus…" : "Ghost chat…"}"><button class="btn accent" type="submit">Send</button></form>
      </div>
    `);
    renderMeetingVotes();
    renderChatFeed();
    $("btnVote").onclick = () => {
      if (!selectedVote) return toast("Tap a player first (or Skip Vote)");
      socket.emit("meeting:vote", { roomId: state.room.id, votedForId: selectedVote });
      $("btnVote").disabled = $("btnSkip").disabled = true;
    };
    $("btnSkip").onclick = () => {
      socket.emit("meeting:vote", { roomId: state.room.id, votedForId: "SKIP" });
      $("btnVote").disabled = $("btnSkip").disabled = true;
    };
    $("chatForm").onsubmit = (e) => {
      e.preventDefault();
      const v = $("chatInp").value.trim(); if (!v) return;
      socket.emit("chat:send", { roomId: state.room.id, message: v });
      $("chatInp").value = "";
    };
    const iv = setInterval(() => {
      if (state.modalKind !== "meeting") return clearInterval(iv);
      const left = Math.max(0, Math.ceil(((state.room?.meeting?.endsAt || 0) - Date.now()) / 1000));
      const el = $("meetTimer"); if (el) el.textContent = left + "s";
    }, 400);
  }

  function renderMeetingVotes() {
    const g = $("meetGrid"); if (!g || !state.room) return;
    const voted = new Set(state.room.meeting?.votedIds || []);
    g.innerHTML = "";
    state.room.players.forEach((p) => {
      const c = document.createElement("div");
      c.className = "pcard" + (!p.isAlive ? " dead" : "") + (selectedVote === p.id ? " sel" : "");
      c.innerHTML = `<span class="pdot" style="background:${p.color}"></span><b>${esc(p.name)}</b>${voted.has(p.id) ? '<span class="vtag">VOTED</span>' : ""}`;
      if (p.isAlive && amAlive()) {
        c.onclick = () => { selectedVote = p.id; renderMeetingVotes(); };
      }
      g.appendChild(c);
    });
  }

  function openChatModal() {
    openModal("chat", `<div class="mcard"><div class="mhead"><h2>Room Chat</h2><button class="mclose">✕</button></div>
      <div id="chatFeed" class="chat-box" style="max-height:240px"></div>
      <form id="chatForm" class="chat-row"><input id="chatInp" placeholder="Say something…"><button class="btn accent" type="submit">Send</button></form></div>`);
    renderChatFeed();
    $("chatForm").onsubmit = (e) => {
      e.preventDefault();
      const v = $("chatInp").value.trim(); if (!v) return;
      socket.emit("chat:send", { roomId: state.room.id, message: v });
      $("chatInp").value = "";
    };
  }
  function renderChatFeed() {
    const f = $("chatFeed"); if (!f) return;
    f.innerHTML = state.chat.map((m) => `<div><b style="color:${m.color}">${esc(m.name)}</b>${m.isAlive ? "" : " 👻"}: ${esc(m.text)}</div>`).join("") || '<div class="muted">No messages yet.</div>';
    f.scrollTop = f.scrollHeight;
  }
  function esc(s) { return String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
})();
