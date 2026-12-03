// CopperMessage games: turn-based games played inside a chat. Each game is one Firestore document (cc_games/<id>) holding
// { type, players: [first, second], turn, state (JSON text), status: 'play' | 'over', winner }. Only the player whose turn it is can move.
// window.CMGames = { TYPES, init(type), view(el, game, me, names, move) } — move(newState, { next: uid, winner }) saves a move.
(function () {
  'use strict';
  var h = function (tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  /* ---------------- animation helpers ---------------- */
  var SEEN = {};   // game id -> move number already animated, so each move plays once
  function fresh(g) { var k = (g.id || '') + ':' + (g.moves || 0); if (SEEN[g.id] === k) return false; SEEN[g.id] = k; return !!g.moves; }
  // slide the piece now on square `to` from where square `from` is drawn (board squares are buttons in order, flipped for black)
  function slide(board, from, to, flip) {
    requestAnimationFrame(function () {
      var at = function (i) { return board.children[flip ? 63 - i : i]; }, a = at(from), b = at(to); if (!a || !b || !b.firstElementChild) return;
      var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(), pc = b.firstElementChild;
      pc.style.transition = 'none'; pc.style.transform = 'translate(' + (ra.left - rb.left) + 'px,' + (ra.top - rb.top) + 'px)'; pc.style.zIndex = 3; pc.style.position = 'relative';
      void pc.offsetWidth; pc.style.transition = 'transform .32s cubic-bezier(.3,.9,.3,1)'; pc.style.transform = '';
      setTimeout(function () { pc.style.zIndex = ''; }, 340);
    });
  }
  /* ---------------- chess ---------------- */
  // \uFE0E = draw as a plain symbol, never as an emoji (iPad draws ♟ as a black emoji otherwise, so white pawns came out black)
  // Pieces: solid chess symbols coloured white or black. The pawn symbol is the one iPad turns into a (black) emoji, so pawns are a small
  // drawn shape instead; \uFE0E keeps the other symbols as plain text everywhere.
  var GLYPH = { K: '♚\uFE0E', Q: '♛\uFE0E', R: '♜\uFE0E', B: '♝\uFE0E', N: '♞\uFE0E' };
  var PAWN = '<svg viewBox="0 0 45 45" width="74%" height="74%"><path d="M22.5 9a5 5 0 0 0-4.1 7.9A7 7 0 0 0 15.5 22.6c0 2.3 1.1 4.3 2.8 5.6C15 29.5 10.5 33.9 10.5 40h24c0-6.1-4.5-10.5-7.8-11.8a7 7 0 0 0 2.8-5.6 7 7 0 0 0-2.9-5.7A5 5 0 0 0 22.5 9z" fill="currentColor" stroke="var(--pcs,#000)" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  function chessInit() {
    var r = 'RNBQKBNR'.split(''), b = [];
    for (var i = 0; i < 64; i++) b.push('');
    for (var c = 0; c < 8; c++) { b[c] = 'b' + r[c]; b[8 + c] = 'bP'; b[48 + c] = 'wP'; b[56 + c] = 'w' + r[c]; }
    return { b: b, c: 'w', ep: -1, cs: 'KQkq', last: null };
  }
  var RC = function (i) { return [i >> 3, i & 7]; }, IX = function (r, c) { return r * 8 + c; }, ON = function (r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; };
  function attacked(b, sq, by) {   // is square sq attacked by colour `by`?
    var p = RC(sq), r = p[0], c = p[1], d, k, rr, cc, x;
    var pr = by === 'w' ? r + 1 : r - 1; [c - 1, c + 1].forEach(function (cc2) { if (ON(pr, cc2) && b[IX(pr, cc2)] === by + 'P') d = true; }); if (d) return true;
    var KN = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
    for (k = 0; k < 8; k++) { rr = r + KN[k][0]; cc = c + KN[k][1]; if (ON(rr, cc) && b[IX(rr, cc)] === by + 'N') return true; }
    for (dr = -1; dr <= 1; dr++) for (dc = -1; dc <= 1; dc++) if ((dr || dc) && ON(r + dr, c + dc) && b[IX(r + dr, c + dc)] === by + 'K') return true;
    var LINES = [[1, 0, 'RQ'], [-1, 0, 'RQ'], [0, 1, 'RQ'], [0, -1, 'RQ'], [1, 1, 'BQ'], [1, -1, 'BQ'], [-1, 1, 'BQ'], [-1, -1, 'BQ']];
    for (k = 0; k < 8; k++) { rr = r + LINES[k][0]; cc = c + LINES[k][1]; while (ON(rr, cc)) { x = b[IX(rr, cc)]; if (x) { if (x[0] === by && LINES[k][2].indexOf(x[1]) >= 0) return true; break; } rr += LINES[k][0]; cc += LINES[k][1]; } }
    return false;
  }
  var dr, dc;
  function pseudo(s, from) {
    var b = s.b, p = b[from], col = p[0], t = p[1], rc = RC(from), r = rc[0], c = rc[1], out = [], opp = col === 'w' ? 'b' : 'w';
    var add = function (rr, cc) { if (!ON(rr, cc)) return false; var x = b[IX(rr, cc)]; if (x && x[0] === col) return false; out.push(IX(rr, cc)); return !x; };
    if (t === 'P') {
      var f = col === 'w' ? -1 : 1, start = col === 'w' ? 6 : 1;
      if (ON(r + f, c) && !b[IX(r + f, c)]) { out.push(IX(r + f, c)); if (r === start && !b[IX(r + 2 * f, c)]) out.push(IX(r + 2 * f, c)); }
      [c - 1, c + 1].forEach(function (cc) { if (!ON(r + f, cc)) return; var i = IX(r + f, cc); if ((b[i] && b[i][0] === opp) || i === s.ep) out.push(i); });
    } else if (t === 'N') [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]].forEach(function (d) { add(r + d[0], c + d[1]); });
    else if (t === 'K') {
      for (var a = -1; a <= 1; a++) for (var e = -1; e <= 1; e++) if (a || e) add(r + a, c + e);
      var home = col === 'w' ? 56 : 0, K = col === 'w' ? 'K' : 'k', Q = col === 'w' ? 'Q' : 'q';
      if (from === home + 4 && !attacked(b, from, opp)) {
        if (s.cs.indexOf(K) >= 0 && !b[home + 5] && !b[home + 6] && b[home + 7] === col + 'R' && !attacked(b, home + 5, opp)) out.push(home + 6);
        if (s.cs.indexOf(Q) >= 0 && !b[home + 3] && !b[home + 2] && !b[home + 1] && b[home] === col + 'R' && !attacked(b, home + 3, opp)) out.push(home + 2);
      }
    } else {
      var dirs = t === 'R' ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : t === 'B' ? [[1, 1], [1, -1], [-1, 1], [-1, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
      dirs.forEach(function (d) { var rr = r + d[0], cc = c + d[1]; while (add(rr, cc)) { rr += d[0]; cc += d[1]; } });
    }
    return out;
  }
  function apply(s, from, to) {
    var b = s.b.slice(), p = b[from], col = p[0], n = { b: b, c: col === 'w' ? 'b' : 'w', ep: -1, cs: s.cs, last: [from, to] };
    if (p[1] === 'P' && to === s.ep) b[to + (col === 'w' ? 8 : -8)] = '';
    if (p[1] === 'P' && Math.abs(to - from) === 16) n.ep = (to + from) / 2;
    if (p[1] === 'K' && Math.abs(to - from) === 2) { if (to > from) { b[from + 1] = b[from + 3]; b[from + 3] = ''; } else { b[from - 1] = b[from - 4]; b[from - 4] = ''; } }
    b[to] = p; b[from] = '';
    if (p[1] === 'P' && (to < 8 || to >= 56)) b[to] = col + 'Q';   // always a queen
    var kill = function (ch) { n.cs = n.cs.replace(ch, ''); };
    if (p === 'wK') { kill('K'); kill('Q'); } if (p === 'bK') { kill('k'); kill('q'); }
    [[56, 'Q'], [63, 'K'], [0, 'q'], [7, 'k']].forEach(function (x) { if (from === x[0] || to === x[0]) kill(x[1]); });
    return n;
  }
  function legal(s, from) {
    var col = s.b[from][0];
    return pseudo(s, from).filter(function (to) { var n = apply(s, from, to), k = n.b.indexOf(col + 'K'); return !attacked(n.b, k, col === 'w' ? 'b' : 'w'); });
  }
  function anyLegal(s) { for (var i = 0; i < 64; i++) if (s.b[i] && s.b[i][0] === s.c && legal(s, i).length) return true; return false; }
  function chessView(el, g, me, names, move) {
    var s = JSON.parse(g.state), white = g.players[0], mine = me === white ? 'w' : me === g.players[1] ? 'b' : null, flip = mine === 'b', sel = -1, targets = [];
    var board = h('div', 'cm-board');
    function draw() {
      board.innerHTML = '';
      var inCheck = attacked(s.b, s.b.indexOf(s.c + 'K'), s.c === 'w' ? 'b' : 'w');
      for (var v = 0; v < 64; v++) {
        var i = flip ? 63 - v : v, rc = RC(i), sq = h('button', 'sq ' + ((rc[0] + rc[1]) % 2 ? 'dk' : 'lt'));
        var p = s.b[i]; if (p) sq.innerHTML = '<span class="pc ' + (p[0] === 'w' ? 'pw' : 'pb') + '">' + (p[1] === 'P' ? PAWN : GLYPH[p[1]]) + '</span>';
        if (s.last && (s.last[0] === i || s.last[1] === i)) sq.classList.add('lastmv');
        if (i === sel) sq.classList.add('sel'); if (targets.indexOf(i) >= 0) sq.classList.add(p ? 'cap' : 'dot');
        if (inCheck && p === s.c + 'K') sq.classList.add('chk');
        sq.onclick = (function (i) { return function () { tap(i); }; })(i); board.appendChild(sq);
      }
    }
    function tap(i) {
      if (g.status !== 'play' || g.turn !== me || s.c !== mine) return;
      if (targets.indexOf(i) >= 0) {
        var n = apply(s, sel, i), over = !anyLegal(n), mate = over && attacked(n.b, n.b.indexOf(n.c + 'K'), n.c === 'w' ? 'b' : 'w');
        s = n; sel = -1; targets = []; draw(); slide(board, n.last[0], n.last[1], flip); SEEN[g.id] = (g.id || '') + ':' + ((g.moves || 0) + 1);
        return move(JSON.stringify(n), { next: g.players[mine === 'w' ? 1 : 0], winner: over ? (mate ? me : 'draw') : null, drawn: true });
      }
      if (s.b[i] && s.b[i][0] === mine) { sel = i; targets = legal(s, i); } else { sel = -1; targets = []; }
      draw();
    }
    draw(); el.appendChild(board); if (s.last && fresh(g)) slide(board, s.last[0], s.last[1], flip);
    if (mine) el.appendChild(h('div', 'cm-note', 'You are ' + (mine === 'w' ? 'white' : 'black') + '.'));
  }

  /* ---------------- checkers ---------------- */
  function chkInit() { var b = []; for (var i = 0; i < 64; i++) { var r = i >> 3, c = i & 7; b.push((r + c) % 2 ? (r < 3 ? 'b' : r > 4 ? 'w' : '') : ''); } return { b: b, c: 'w', chain: -1, last: null }; }
  function chkMoves(s, from) {   // [{ to, cap }]
    var p = s.b[from], col = p.toLowerCase(), king = p !== col, rc = RC(from), out = [], caps = [];
    var dirs = king ? [-1, 1] : [col === 'w' ? -1 : 1];
    dirs.forEach(function (dr) { [-1, 1].forEach(function (dc) {
      var r1 = rc[0] + dr, c1 = rc[1] + dc; if (!ON(r1, c1)) return; var x = s.b[IX(r1, c1)];
      if (!x) out.push({ to: IX(r1, c1) });
      else if (x.toLowerCase() !== col && ON(r1 + dr, c1 + dc) && !s.b[IX(r1 + dr, c1 + dc)]) caps.push({ to: IX(r1 + dr, c1 + dc), cap: IX(r1, c1) });
    }); });
    return { caps: caps, steps: out };
  }
  function chkAll(s, col) { var caps = [], steps = []; for (var i = 0; i < 64; i++) if (s.b[i] && s.b[i].toLowerCase() === col) { var m = chkMoves(s, i); m.caps.forEach(function (x) { caps.push([i, x]); }); m.steps.forEach(function (x) { steps.push([i, x]); }); } return caps.length ? caps : steps; }
  function chkView(el, g, me, names, move) {
    var s = JSON.parse(g.state), mine = me === g.players[0] ? 'w' : me === g.players[1] ? 'b' : null, flip = mine === 'b', sel = s.chain, opts = [];
    var board = h('div', 'cm-board ck');
    function options(i) { var all = chkAll(s, s.c); return all.filter(function (x) { return x[0] === i; }).map(function (x) { return x[1]; }); }
    if (sel >= 0) opts = chkMoves(s, sel).caps;
    function draw() {
      board.innerHTML = '';
      for (var v = 0; v < 64; v++) {
        var i = flip ? 63 - v : v, rc = RC(i), sq = h('button', 'sq ' + ((rc[0] + rc[1]) % 2 ? 'dk' : 'lt')), p = s.b[i];
        if (p) sq.innerHTML = '<span class="ckp ' + (p.toLowerCase() === 'w' ? 'cw' : 'cb') + '">' + (p === 'W' || p === 'B' ? '♛' : '') + '</span>';
        if (i === sel) sq.classList.add('sel'); if (opts.some(function (o) { return o.to === i; })) sq.classList.add('dot');
        if (s.last && s.last.indexOf(i) >= 0) sq.classList.add('lastmv');
        sq.onclick = (function (i) { return function () { tap(i); }; })(i); board.appendChild(sq);
      }
    }
    function tap(i) {
      if (g.status !== 'play' || g.turn !== me || s.c !== mine) return;
      var o = opts.filter(function (x) { return x.to === i; })[0];
      if (o) {
        var b = s.b.slice(), p = b[sel]; b[i] = p; b[sel] = ''; if (o.cap != null) b[o.cap] = '';
        if (p === 'w' && i < 8) b[i] = 'W'; if (p === 'b' && i >= 56) b[i] = 'B';
        var n = { b: b, c: s.c, chain: -1, last: (s.chain >= 0 && s.last ? s.last : [sel]).concat(i) };
        if (o.cap != null && b[i] === p && chkMoves(n, i).caps.length) { n.chain = i; s = n; sel = i; opts = chkMoves(n, i).caps; draw(); slide(board, n.last[n.last.length - 2], i, flip); SEEN[g.id] = (g.id || '') + ':' + ((g.moves || 0) + 1); return move(JSON.stringify(n), { next: me, drawn: true }); }   // keep jumping
        n.c = s.c === 'w' ? 'b' : 'w'; s = n; sel = -1; opts = []; draw(); slide(board, n.last[n.last.length - 2], i, flip); SEEN[g.id] = (g.id || '') + ':' + ((g.moves || 0) + 1);
        var lost = !chkAll(n, n.c).length;
        return move(JSON.stringify(n), { next: g.players[mine === 'w' ? 1 : 0], winner: lost ? me : null, drawn: true });
      }
      if (s.chain >= 0) return;
      if (s.b[i] && s.b[i].toLowerCase() === mine) { sel = i; opts = options(i); } else { sel = -1; opts = []; }
      draw();
    }
    draw(); el.appendChild(board); if (s.last && s.last.length > 1 && fresh(g)) slide(board, s.last[s.last.length - 2], s.last[s.last.length - 1], flip);
    if (mine) el.appendChild(h('div', 'cm-note', 'You are ' + (mine === 'w' ? 'red' : 'black') + '. Jumps are required.'));
  }

  /* ---------------- tic-tac-toe & four in a row ---------------- */
  function lineWin(b, w, hgt, need) {
    for (var r = 0; r < hgt; r++) for (var c = 0; c < w; c++) { var v = b[r * w + c]; if (!v) continue;
      var D = [[0, 1], [1, 0], [1, 1], [1, -1]];
      for (var k = 0; k < 4; k++) { var n = 1; while (n < need) { var rr = r + D[k][0] * n, cc = c + D[k][1] * n; if (rr < 0 || rr >= hgt || cc < 0 || cc >= w || b[rr * w + cc] !== v) break; n++; } if (n === need) return v; } }
    return null;
  }
  function gridView(el, g, me, names, move, W, H, need, drop) {
    var s = JSON.parse(g.state), mark = me === g.players[0] ? 'X' : me === g.players[1] ? 'O' : null;
    var anim = s.last >= 0 && fresh(g), board = h('div', 'cm-grid' + (drop ? ' c4' : '')); board.style.gridTemplateColumns = 'repeat(' + W + ',1fr)';
    if (drop) board.style.setProperty('--rows', H - Math.floor(Math.max(s.last, 0) / W));
    s.b.forEach(function (v, i) {
      var newest = s.last === i && anim, cell = h('button', 'cell' + (s.last === i ? ' lastmv' : '') + (newest ? (drop ? ' dropin' : ' popin') : ''), v ? (drop ? '<i class="' + (v === 'X' ? 'r' : 'y') + '"></i>' : v === 'X' ? '<span class="mx">✕\uFE0E</span>' : '<span class="mo">○\uFE0E</span>') : '');
      cell.onclick = function () {
        if (g.status !== 'play' || g.turn !== me || !mark) return;
        var at = i; if (drop) { var c = i % W; at = -1; for (var r = H - 1; r >= 0; r--) if (!s.b[r * W + c]) { at = r * W + c; break; } } if (at < 0 || s.b[at]) return;
        var b = s.b.slice(); b[at] = mark; var win = lineWin(b, W, H, need), full = b.every(Boolean);
        move(JSON.stringify({ b: b, last: at }), { next: g.players[mark === 'X' ? 1 : 0], winner: win ? me : full ? 'draw' : null });
      };
      board.appendChild(cell);
    });
    el.appendChild(board);
  }

  /* ---------------- 8 ball ---------------- */
  var REPLAYED = {};
  var TW = 1000, TH = 500, R = 13, POCK = [[22, 22], [500, 14], [978, 22], [22, 478], [500, 486], [978, 478]], PR = 27;
  var BCOL = ['#fff', '#f2c200', '#1d4ed8', '#dc2626', '#6d28d9', '#f97316', '#15803d', '#7f1d1d', '#111', '#f2c200', '#1d4ed8', '#dc2626', '#6d28d9', '#f97316', '#15803d', '#7f1d1d'];
  function poolInit() {
    var balls = [{ n: 0, x: 250, y: 250 }], order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15], k = 0;
    for (var col = 0; col < 5; col++) for (var row = 0; row <= col; row++) balls.push({ n: order[k++], x: 700 + col * R * 1.75, y: 250 + (row - col / 2) * R * 2.02 });
    return { balls: balls, groups: {}, shot: null, msg: 'Break!' };
  }
  function simulate(balls, ang, pow, onFrame) {   // deterministic: same input, same result on every device
    var B = balls.map(function (b) { return { n: b.n, x: b.x, y: b.y, vx: 0, vy: 0, in: false }; }), cue = B[0], first = null, pocketed = [], steps = 0, rail = false;
    cue.vx = Math.cos(ang) * pow; cue.vy = Math.sin(ang) * pow;
    var moving = true;
    while (moving && steps < 6000) {
      steps++; moving = false;
      for (var sub = 0; sub < 4; sub++) {
        B.forEach(function (b) { if (b.in) return; b.x += b.vx / 4; b.y += b.vy / 4;
          if (b.x < R + 14) { b.x = R + 14; b.vx = -b.vx * .8; rail = true; } if (b.x > TW - R - 14) { b.x = TW - R - 14; b.vx = -b.vx * .8; rail = true; }
          if (b.y < R + 14) { b.y = R + 14; b.vy = -b.vy * .8; rail = true; } if (b.y > TH - R - 14) { b.y = TH - R - 14; b.vy = -b.vy * .8; rail = true; }
          for (var p = 0; p < 6; p++) { var dx = b.x - POCK[p][0], dy = b.y - POCK[p][1]; if (dx * dx + dy * dy < PR * PR) { b.in = true; b.vx = b.vy = 0; pocketed.push(b.n); break; } } });
        for (var i = 0; i < B.length; i++) for (var j = i + 1; j < B.length; j++) {
          var a = B[i], c = B[j]; if (a.in || c.in) continue; var dx2 = c.x - a.x, dy2 = c.y - a.y, d2 = dx2 * dx2 + dy2 * dy2;
          if (d2 < 4 * R * R && d2 > 0) {
            var d = Math.sqrt(d2), nx = dx2 / d, ny = dy2 / d, ov = 2 * R - d; a.x -= nx * ov / 2; a.y -= ny * ov / 2; c.x += nx * ov / 2; c.y += ny * ov / 2;
            var rv = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny; if (rv > 0) { a.vx -= rv * nx * .97; a.vy -= rv * ny * .97; c.vx += rv * nx * .97; c.vy += rv * ny * .97; }
            if (first === null && (a.n === 0 || c.n === 0)) first = a.n === 0 ? c.n : a.n;
          }
        }
      }
      B.forEach(function (b) { if (b.in) return; b.vx *= .985; b.vy *= .985; if (b.vx * b.vx + b.vy * b.vy < .01) b.vx = b.vy = 0; else moving = true; });
      if (onFrame && steps % 2 === 0) onFrame(B);
    }
    return { balls: B.filter(function (b) { return !b.in; }).map(function (b) { return { n: b.n, x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10 }; }), first: first, pocketed: pocketed, rail: rail };
  }
  // 8-ball scoring for one shot. Returns the new balls/groups, who wins (or null), whose turn is next and a message saying why.
  function poolJudge(s, res, me, other) {
    var groups = Object.assign({}, s.groups), mine = groups[me], pot = res.pocketed.filter(function (n) { return n; }), scratch = res.pocketed.indexOf(0) >= 0;
    var solids = pot.filter(function (n) { return n < 8; }), stripes = pot.filter(function (n) { return n > 8; });
    if (!mine && !scratch && (solids.length || stripes.length)) { mine = solids.length >= stripes.length ? 'solids' : 'stripes'; groups[me] = mine; groups[other] = mine === 'solids' ? 'stripes' : 'solids'; }
    var balls = res.balls; if (scratch || !balls.some(function (b) { return b.n === 0; })) { balls = balls.filter(function (b) { return b.n; }); balls.unshift({ n: 0, x: 250, y: 250 }); }
    var myLeft = balls.filter(function (b) { return mine === 'solids' ? b.n > 0 && b.n < 8 : mine === 'stripes' ? b.n > 8 : false; }).length;
    var foul = scratch || res.first === null, winner = null, msg = '';
    if (pot.indexOf(8) >= 0) {
      if (scratch) { winner = other; msg = 'Sank the 8 ball, but the cue ball went in too (a scratch), so that loses the game.'; }
      else if (res.first === null) { winner = other; msg = 'The 8 ball went in on a foul.'; }
      else if (!mine || myLeft > 0) { winner = other; msg = 'The 8 ball went in before all of that player’s balls were cleared.'; }
      else { winner = me; msg = 'Sank the 8 ball!'; }
    }
    var mineIn = pot.some(function (n) { return mine === 'solids' ? n < 8 : mine === 'stripes' ? n > 8 : n !== 8; });
    var again = !winner && !foul && mineIn;
    if (!msg) msg = foul ? (scratch ? 'Scratch! The cue ball went in.' : 'Missed every ball.') : again ? 'Nice shot, go again.' : '';
    return { balls: balls, groups: groups, winner: winner, next: again ? me : other, msg: msg };
  }
  function poolView(el, g, me, names, move) {
    var s = JSON.parse(g.state), wrap = h('div', 'cm-pool'), cv = h('canvas'), x = cv.getContext('2d'), info = h('div', 'cm-note');
    cv.width = TW; cv.height = TH; wrap.appendChild(cv); el.appendChild(wrap); el.appendChild(info);
    var group = s.groups[me], other = g.players[0] === me ? g.players[1] : g.players[0];
    info.textContent = (s.msg ? s.msg + ' ' : '') + (group ? 'You have ' + group + '.' : 'Groups are set by the first ball potted.');
    function paint(balls, aim) {
      x.fillStyle = '#5b3a1a'; x.fillRect(0, 0, TW, TH); x.fillStyle = '#0f7a43'; x.fillRect(14, 14, TW - 28, TH - 28);
      x.fillStyle = '#063'; POCK.forEach(function (p) { x.beginPath(); x.arc(p[0], p[1], PR - 4, 0, 7); x.fillStyle = '#000'; x.fill(); });
      balls.forEach(function (b) { if (b.in) return; x.beginPath(); x.arc(b.x, b.y, R, 0, 7); x.fillStyle = BCOL[b.n]; x.fill();
        if (b.n >= 9) { x.save(); x.beginPath(); x.arc(b.x, b.y, R, 0, 7); x.clip(); x.fillStyle = '#fff'; x.fillRect(b.x - R, b.y - R, 2 * R, R * .55); x.fillRect(b.x - R, b.y + R * .45, 2 * R, R * .6); x.restore(); }
        if (b.n) { x.beginPath(); x.arc(b.x, b.y, R * .48, 0, 7); x.fillStyle = '#fff'; x.fill(); x.fillStyle = '#000'; x.font = 'bold 11px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(b.n, b.x, b.y + .5); } });
      if (aim) { x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 2; x.setLineDash([8, 8]); x.beginPath(); x.moveTo(aim.x0, aim.y0); x.lineTo(aim.x0 + Math.cos(aim.a) * 600, aim.y0 + Math.sin(aim.a) * 600); x.stroke(); x.setLineDash([]);
        x.fillStyle = 'rgba(255,255,255,.85)'; x.fillRect(20, TH - 26, (TW - 40) * aim.p, 8); }
    }
    // the last shot replays for the person who didn't take it, then the stored result is shown
    var key = (g.id || '') + ':' + (g.moves || 0);
    if (s.shot && s.shot.by !== me && !REPLAYED[key]) { REPLAYED[key] = 1;
      var prev = s.shot.from, fr = [], done = false; simulate(prev, s.shot.a, s.shot.p, function (B) { fr.push(B.map(function (b) { return { n: b.n, x: b.x, y: b.y, in: b.in }; })); });
      var k = 0; (function step() { if (k < fr.length) { paint(fr[k]); k += 2; requestAnimationFrame(step); } else paint(s.balls); })();
    } else paint(s.balls);
    if (g.status !== 'play' || g.turn !== me) return;
    var cue = s.balls.filter(function (b) { return b.n === 0; })[0], aim = null;
    var pos = function (e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * TW / r.width, y: (e.clientY - r.top) * TH / r.height }; };
    cv.onpointerdown = function (e) { cv.setPointerCapture(e.pointerId); var p = pos(e); aim = { x0: cue.x, y0: cue.y, a: Math.atan2(cue.y - p.y, cue.x - p.x) + Math.PI, p: 0, sx: p.x, sy: p.y }; paint(s.balls, aim); };
    cv.onpointermove = function (e) { if (!aim) return; var p = pos(e); aim.a = Math.atan2(cue.y - p.y, cue.x - p.x); aim.p = Math.min(1, Math.hypot(p.x - cue.x, p.y - cue.y) / 300); paint(s.balls, aim); };
    cv.onpointerup = function () {
      if (!aim || aim.p < .05) { aim = null; paint(s.balls); return; }
      var a = aim.a, pw = 4 + aim.p * 22, from = s.balls; aim = null; cv.onpointerdown = cv.onpointermove = cv.onpointerup = null;
      var fr = [], res = simulate(from, a, pw, function (B) { fr.push(B.map(function (b) { return { n: b.n, x: b.x, y: b.y, in: b.in }; })); });
      var k = 0; (function step() { if (k < fr.length) { paint(fr[k]); k += 2; requestAnimationFrame(step); } else finish(); })();
      function finish() {
        var j = poolJudge(s, res, me, other);
        move(JSON.stringify({ balls: j.balls, groups: j.groups, shot: { by: me, a: a, p: pw, from: from }, msg: j.msg }), { next: j.next, winner: j.winner });
      }
    };
  }

  var TYPES = {
    chess: { title: 'Chess', icon: '♟️', init: chessInit, view: chessView },
    checkers: { title: 'Checkers', icon: '🔴', init: chkInit, view: chkView },
    pool: { title: '8 Ball', icon: '🎱', init: poolInit, view: poolView },
    ttt: { title: 'Tic-Tac-Toe', icon: '⭕', init: function () { return { b: Array(9).fill(''), last: -1 }; }, view: function (el, g, me, n, m) { gridView(el, g, me, n, m, 3, 3, 3, false); } },
    four: { title: 'Four in a Row', icon: '🟡', init: function () { return { b: Array(42).fill(''), last: -1 }; }, view: function (el, g, me, n, m) { gridView(el, g, me, n, m, 7, 6, 4, true); } },
  };
  window.CMGames = { V: 'g8', TYPES: TYPES, init: function (t) { return JSON.stringify(TYPES[t].init()); }, view: function (el, g, me, names, move) { TYPES[g.type].view(el, g, me, names, move); }, _chess: { apply: apply, legal: legal, anyLegal: anyLegal, attacked: attacked, init: chessInit }, _pool: { simulate: simulate, init: poolInit, judge: poolJudge } };
})();
