(() => {
  const W = 164, H = 94;
  const COLS = 40, ROWS = 20, CELL = 4;
  const OX = 2, OY = 11;
  const INK = "#1c2608", PAPER = "#a7c23f", GHOST = "#9fb93b";

  const FONT = {
    0:"75557",1:"26227",2:"71747",3:"71717",4:"55711",5:"74717",6:"74757",7:"71122",8:"75757",9:"75717",
    A:"25755",B:"65656",C:"34443",D:"65556",E:"74647",F:"74644",G:"34553",H:"55755",I:"72227",J:"11152",
    K:"55655",L:"44447",O:"25552",P:"65644",Q:"25563",R:"65655",S:"34216",T:"72222",
    U:"55557",V:"55552",X:"55255",Y:"55222",Z:"71247",
    "<":"12421",">":"42124","!":"22202"," ":"00000"
  };

  Object.assign(FONT, { M:[17,27,21,17,17], N:[17,25,21,19,17], W:[17,17,21,27,17] });
  const DIRS = { up:[0,-1], down:[0,1], left:[-1,0], right:[1,0] };
  const KEYS = {
    ArrowUp:"up", KeyW:"up", ArrowDown:"down", KeyS:"down",
    ArrowLeft:"left", KeyA:"left", ArrowRight:"right", KeyD:"right"
  };

  const canvas = document.getElementById("lcd");
  const ctx = canvas.getContext("2d");
  const px = 10;

  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }

  let level = load("snake_level", 5);
  let walls = load("snake_walls", true);
  let sound = load("snake_sound", true);
  let state = "menu";
  let snake, dir, queue, food, bonus, score, eaten, timer, record, audio;
  let blink = true;

  const recordKey = () => `snake_top_${level}_${walls ? "walls" : "wrap"}`;
  const delay = () => 230 - level * 20;

  function beep(freq, ms) {
    if (!sound) return;
    audio ||= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = "square";
    o.frequency.value = freq;
    g.gain.value = 0.04;
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + ms / 1000);
  }

  const onBonus = (x, y) => bonus &&
    x >= bonus.x && x <= bonus.x + 1 && y >= bonus.y && y <= bonus.y + 1;

  function freeCell(size = 1) {
    const taken = new Set(snake.map(s => `${s.x},${s.y}`));
    if (food) taken.add(`${food.x},${food.y}`);
    const free = [];
    for (let y = 0; y <= ROWS - size; y++)
      for (let x = 0; x <= COLS - size; x++) {
        let ok = true;
        for (let j = 0; j < size; j++)
          for (let i = 0; i < size; i++)
            if (taken.has(`${x + i},${y + j}`) || onBonus(x + i, y + j)) ok = false;
        if (ok) free.push({ x, y });
      }
    return free[Math.floor(Math.random() * free.length)] || null;
  }

  function newGame() {
    clearTimeout(timer);
    snake = [3, 4, 5, 6, 7].map(x => ({ x, y: 10 }));
    dir = "right";
    queue = [];
    food = bonus = null;
    food = freeCell();
    score = eaten = 0;
    record = load(recordKey(), 0);
    state = "play";
    beep(660, 80);
    schedule();
    draw();
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(step, delay());
  }

  function step() {
    dir = queue.shift() || dir;
    const head = snake[snake.length - 1];
    let x = head.x + DIRS[dir][0], y = head.y + DIRS[dir][1];
    if (!walls) { x = (x + COLS) % COLS; y = (y + ROWS) % ROWS; }
    else if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return die();

    const ate = food && x === food.x && y === food.y;
    if (snake.slice(ate ? 0 : 1).some(s => s.x === x && s.y === y)) return die();

    snake.push({ x, y, full: ate });
    if (!ate) snake.shift();

    if (onBonus(x, y)) {
      score += level * 3 + bonus.time;
      bonus = null;
      beep(1320, 120);
    } else if (bonus && --bonus.time <= 0) bonus = null;

    if (ate) {
      score += level;
      eaten++;
      food = null;
      food = freeCell();
      beep(880, 50);
      if (eaten % 5 === 0 && !bonus) {
        const spot = freeCell(2);
        if (spot) bonus = { ...spot, time: 30 };
      }
      if (!food) return die();
    }
    schedule();
    draw();
  }

  function die() {
    clearTimeout(timer);
    state = "dying";
    beep(140, 400);
    const isRecord = score > record;
    if (isRecord) save(recordKey(), record = score);
    let flashes = 0;
    (function flash() {
      blink = flashes % 2 === 1;
      if (flashes++ < 7) { draw(); timer = setTimeout(flash, 180); }
      else { blink = true; state = "over"; snake.isRecord = isRecord; draw(); }
    })();
  }

  function dot(x, y, color = INK) {
    ctx.fillStyle = color;
    ctx.fillRect(x * px, y * px, px - 1, px - 1);
  }
  function rect(x, y, w, h, color) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) dot(x + i, y + j, color);
  }
  const glyph = ch => FONT[ch] || FONT[" "];
  const widthOf = ch => Array.isArray(glyph(ch)) ? 5 : 3;
  const textWidth = str => [...str].reduce((sum, ch) => sum + widthOf(ch) + 1, -1);

  function text(str, x, y, scale = 1) {
    for (const ch of str) {
      const w = widthOf(ch);
      [...glyph(ch)].forEach((row, j) => {
        for (let i = 0; i < w; i++)
          if (row & (1 << (w - 1 - i))) rect(x + i * scale, y + j * scale, scale, scale);
      });
      x += (w + 1) * scale;
    }
  }
  const center = (str, y, scale = 1) =>
    text(str, Math.floor((W - textWidth(str) * scale) / 2), y, scale);

  function sprite(rows, x, y) {
    rows.forEach((row, j) => [...row].forEach((c, i) => c === "#" && dot(x + i, y + j)));
  }

  function drawSnake() {
    snake.forEach((s, i) => {
      const x = OX + s.x * CELL, y = OY + s.y * CELL;
      if (s.full) rect(x, y, 4, 4);
      else rect(x, y, 3, 3);
      const prev = snake[i - 1];
      if (!prev) return;
      const dx = prev.x - s.x, dy = prev.y - s.y;
      if (dx === 1 && !dy) rect(x + 3, y, 1, 3);
      if (dx === -1 && !dy) rect(x - 1, y, 1, 3);
      if (dy === 1 && !dx) rect(x, y + 3, 3, 1);
      if (dy === -1 && !dx) rect(x, y - 1, 3, 1);
    });
    const h = snake[snake.length - 1];
    dot(OX + h.x * CELL + 1, OY + h.y * CELL + 1, PAPER);
  }

  function draw() {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    rect(0, 0, W, H, GHOST);

    if (state === "menu") {
      center("SNAKE", 18, 4);
      center(`< LEVEL ${level} >`, 46);
      center(`WALLS ${walls ? "ON" : "OFF"}`, 55);
      center(`TOP ${load(recordKey(), 0)}`, 64);
      center("PRESS ENTER", 74);
      return;
    }
    if (state === "over") {
      center("GAME OVER", 26, 2);
      center(`SCORE ${score}`, 44);
      center(snake.isRecord ? "NEW RECORD!" : `TOP ${record}`, 53);
      center("ENTER RETRY", 66);
      center("ESC MENU", 74);
      return;
    }

    text(String(score).padStart(4, "0"), 1, 1);
    if (bonus) text(String(bonus.time), W - 8, 1);
    rect(0, 7, W, 1);
    rect(0, 9, W, 1); rect(0, H - 1, W, 1);
    if (walls) { rect(0, 10, 1, H - 11); rect(W - 1, 10, 1, H - 11); }

    if (blink) drawSnake();
    if (food) sprite([".#.", "#.#", ".#."], OX + food.x * CELL, OY + food.y * CELL);
    if (bonus) sprite([
      "....##..",
      "...##...",
      ".##.###.",
      "########",
      "########",
      "########",
      ".######.",
      "..#..#.."], OX + bonus.x * CELL, OY + bonus.y * CELL);

    if (state === "pause") {
      rect(61, 42, 42, 15, PAPER);
      center("PAUSED", 47);
    }
  }

  function pause() {
    if (state !== "play") return;
    clearTimeout(timer);
    state = "pause";
    draw();
  }
  function resume() {
    state = "play";
    schedule();
    draw();
  }

  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const want = KEYS[e.code];
    const enter = e.code === "Enter" || e.code === "NumpadEnter";
    if (want || enter || e.code === "Space") e.preventDefault();

    if (e.code === "KeyM") { sound = !sound; save("snake_sound", sound); return; }

    if (state === "menu") {
      if (want === "left") level = Math.max(1, level - 1);
      if (want === "right") level = Math.min(9, level + 1);
      if (want === "up" || want === "down") walls = !walls;
      save("snake_level", level);
      save("snake_walls", walls);
      if (enter) return newGame();
      draw();
    } else if (state === "over") {
      if (enter) newGame();
      if (e.code === "Escape") { state = "menu"; draw(); }
    } else if (state === "play" || state === "pause") {
      if (e.code === "Escape") { clearTimeout(timer); state = "menu"; return draw(); }
      if (e.code === "KeyP" || e.code === "Space") return state === "play" ? pause() : resume();
      if (!want) return;
      if (state === "pause") resume();
      const last = queue[queue.length - 1] || dir;
      const [ax, ay] = DIRS[last], [bx, by] = DIRS[want];
      if (queue.length < 2 && want !== last && (ax + bx || ay + by)) queue.push(want);
    }
  });

  function actionAt(e) {
    const r = canvas.getBoundingClientRect();
    const scale = Math.min(r.width / W, r.height / H);
    const x = (e.clientX - r.left - (r.width - W * scale) / 2) / scale;
    const y = (e.clientY - r.top - (r.height - H * scale) / 2) / scale;
    if (x < W / 2 - 30 || x > W / 2 + 30) return null;
    const row = (top, bottom) => y >= top && y < bottom;

    if (state === "menu") {
      if (row(44, 53)) return () => {
        level = x < W / 2 ? Math.max(1, level - 1) : Math.min(9, level + 1);
        save("snake_level", level);
        draw();
      };
      if (row(53, 62)) return () => { walls = !walls; save("snake_walls", walls); draw(); };
      if (row(71, 82)) return newGame;
    }
    if (state === "over") {
      if (row(64, 72)) return newGame;
      if (row(72, 82)) return () => { state = "menu"; draw(); };
    }
    return null;
  }
  canvas.addEventListener("click", e => actionAt(e)?.());
  canvas.addEventListener("mousemove", e => {
    canvas.style.cursor = actionAt(e) ? "pointer" : "default";
  });

  addEventListener("blur", pause);
  canvas.width = W * px;
  canvas.height = H * px;
  draw();
})();