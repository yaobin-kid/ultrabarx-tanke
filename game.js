/* 坦克大战 · 1420×280 长条屏 · 回合制抛物线对战 */
(function () {
  "use strict";

  /* ==================== 配置 ==================== */
  const VW = 1420;
  const VH = 280;
  const WORLD_W = 2000;
  const WORLD_H = 780;
  const WATER_Y = 660;
  const GRAVITY = 700;

  const V_MIN = 380;
  const V_MAX = 950;
  const ANGLE_MIN = -10;
  const ANGLE_MAX = 80;
  const ANGLE_SPEED = 42;      // 度/秒
  const BARREL_SOUND_STEP = 3.5; // 每变化约 3.5° 触发一次音效
  const BARREL_SOUND_GAP = 90;  // 最小触发间隔 ms

  const POWER_CYCLE = 2000;     // 蓄力条完整往返周期 ms
  const TANK_W = 70;
  const TANK_H = 34;
  const BARREL_LEN = 30;
  const MOVE_SPEED = 88;        // px/秒
  const PROJ_R = 5;
  const TRAIL_FADE = 0.35;      // 引爆后弹道淡出时长（秒）

  const CAM_OVERVIEW_Z = VW / WORLD_W;
  const CAM_OVERVIEW_Y = 505;
  const CAM_FOLLOW_Z = 0.9;
  const PHY_DT = 1 / 120;

  // 出界判定：矩形世界边界，超出该范围视为脱靶
  const SKY_MARGIN = 70;   // 允许镜头越过世界上边界的余量，保证抛物线不飞出视口

  const COL = {
    A: "#2f7fd4",
    B: "#d9563f"
  };

  const canvas = document.getElementById("stage");
  const ctx = canvas.getContext("2d");
  let dpr = 1;

  const ui = {
    hpA: document.getElementById("hpA"),
    hpB: document.getElementById("hpB"),
    turnTag: document.getElementById("turnTag"),
    statusText: document.getElementById("statusText"),
    angleVal: document.getElementById("angleVal"),
    powerFill: document.getElementById("powerFill"),
    powerVal: document.getElementById("powerVal"),
    levelTag: document.getElementById("levelTag"),
    scoreTag: document.getElementById("scoreTag"),
    btnMute: document.getElementById("btnMute"),
    btnPause: document.getElementById("btnPause"),
    banner: document.getElementById("banner"),
    overlay: document.getElementById("overlay"),
    ovTitle: document.getElementById("ovTitle"),
    ovDesc: document.getElementById("ovDesc"),
    btnPrimary: document.getElementById("btnPrimary"),
    btnSecondary: document.getElementById("btnSecondary")
  };

  /* ==================== 状态 ==================== */
  const state = {
    phase: "START",     // START / READY / AIMING / FLYING / RESOLVING / OVER
    prevPhase: null,
    turn: "A",
    level: 1,
    score: { A: 0, B: 0 },
    timer: 0,
    paused: false,
    muted: false,
    powerT: 0,
    power: 0,
    lockedPower: 0,
    time: 0,
    resolveKind: null,
    resolvePos: null,
    winner: null,
    bannerT: 0,
    confirmRestart: 0,
    overlayMode: "start",
    trailFade: 0,
    actions: { primary: "start", secondary: "restart" }
  };

  const input = { up: false, down: false, left: false, right: false };

  const camera = {
    x: WORLD_W / 2,
    y: CAM_OVERVIEW_Y,
    z: CAM_OVERVIEW_Z
  };

  const tanks = {
    A: { key: "A", x: 570, y: 600, dir: 1, angle: 35, hp: 3, minX: 0, maxX: 0, hitFlash: 0, angleAcc: 0, lastBarrelSound: 0, lastLimitSound: 0, barrelKick: 0, tread: 0, moving: 0 },
    B: { key: "B", x: 1430, y: 600, dir: -1, angle: 35, hp: 3, minX: 0, maxX: 0, hitFlash: 0, angleAcc: 0, lastBarrelSound: 0, lastLimitSound: 0, barrelKick: 0, tread: 0, moving: 0 }
  };

  // 电脑玩家（B）的瞄准决策状态
  const ai = {
    targetAngle: 35,
    powerTarget: 0.5,
    moveDir: 0,
    targetX: 1430,
    settled: 0,
    hasPlan: false
  };

  let islands = [];
  let projectile = null;
  let particles = [];
  let trail = [];

  /* ==================== 关卡 ==================== */
  // 共 20 关：逐关拉大岛间距、缩小岛屿面积，同时提升电脑精度
  const LEVEL_COUNT = 20;
  const LEVELS = [];
  const AI_ERR = [];
  (function buildLevels() {
    for (let i = 0; i < LEVEL_COUNT; i++) {
      const t = i / (LEVEL_COUNT - 1);
      const width = Math.round(600 - 180 * t);        // 岛宽 600 → 420
      const gap = 660 + 210 * t;                       // 岛间水域 660 → 870
      const leftInner = 1000 - gap / 2;
      const rightInner = 1000 + gap / 2;
      LEVELS.push({
        left: [leftInner - width, leftInner],
        right: [rightInner, rightInner + width],
        ax: leftInner - 90,
        bx: rightInner + 90
      });
      AI_ERR.push(0.10 - 0.072 * t);                  // 电脑误差 0.10 → 0.028
    }
  })();

  function resetLevel(level) {
    state.level = level;
    const cfg = LEVELS[Math.min(level - 1, LEVELS.length - 1)];
    islands = [
      { x0: cfg.left[0], x1: cfg.left[1], top: 600 },
      { x0: cfg.right[0], x1: cfg.right[1], top: 600 }
    ];

    tanks.A.x = cfg.ax;
    tanks.B.x = cfg.bx;
    tanks.A.minX = cfg.left[0] + 44;
    tanks.A.maxX = cfg.left[1] - 44;
    tanks.B.minX = cfg.right[0] + 44;
    tanks.B.maxX = cfg.right[1] - 44;

    [tanks.A, tanks.B].forEach((t) => {
      t.hp = 3;
      t.angle = 35;
      t.hitFlash = 0;
      t.angleAcc = 0;
      t.barrelKick = 0;
      t.tread = 0;
      t.moving = 0;
      t.damageT = 0;
      t.dying = 0;
    });

    projectile = null;
    particles = [];
    trail = [];
    state.turn = "A";
    state.powerT = 0;
    state.power = 0;
    state.lockedPower = 0;
    state.resolveKind = null;
    state.resolvePos = null;
    state.timer = 0;
    state.winner = null;
    state.confirmRestart = 0;
    input.up = input.down = input.left = input.right = false;

    camera.x = WORLD_W / 2;
    camera.y = CAM_OVERVIEW_Y;
    camera.z = CAM_OVERVIEW_Z;

    resetAI();
    buildHpIcons();
    updateHUD();
  }

  function other(k) { return k === "A" ? "B" : "A"; }

  /* ==================== 覆盖层 ==================== */
  // actions: { primary, secondary }，取值见 handleAction
  function showOverlay(mode, title, desc, primaryLabel, secondaryLabel, actions) {
    state.overlayMode = mode;
    state.actions = actions || { primary: mode, secondary: "restart" };
    ui.overlay.classList.remove("hidden");
    ui.ovTitle.textContent = title;
    ui.ovDesc.innerHTML = desc;
    ui.btnPrimary.textContent = primaryLabel;
    if (secondaryLabel) {
      ui.btnSecondary.textContent = secondaryLabel;
      ui.btnSecondary.classList.remove("hidden");
    } else {
      ui.btnSecondary.classList.add("hidden");
    }
  }

  function handleAction(kind) {
    switch (kind) {
      case "start": startGame(true); break;
      case "resume": togglePause(false); break;
      case "next": nextLevel(); break;
      case "restart": restartRound(); break;
      case "restartAll":
        state.level = 1;
        state.score = { A: 0, B: 0 };
        restartRound();
        break;
      default: break;
    }
  }

  function hideOverlay() {
    ui.overlay.classList.add("hidden");
  }

  function startGame(freshScore) {
    if (freshScore) state.score = { A: 0, B: 0 };
    resetLevel(state.level);
    state.phase = "READY";
    state.timer = 0.8;
    hideOverlay();
    banner("Level " + state.level + " · A's turn", 1.2);
    AudioKit.startBgm();
    updateHUD();
  }

  function restartRound() {
    resetLevel(state.level);
    state.phase = "READY";
    state.timer = 0.8;
    state.paused = false;
    hideOverlay();
    banner("Round restarted · A's turn", 1.2);
    AudioKit.startBgm();
    updateHUD();
  }

  function nextLevel() {
    if (state.level >= LEVEL_COUNT) {
      state.level = 1;
      state.score = { A: 0, B: 0 };
    } else {
      state.level += 1;
    }
    resetLevel(state.level);
    state.phase = "READY";
    state.timer = 0.8;
    state.paused = false;
    hideOverlay();
    banner("Level " + state.level + "/" + LEVEL_COUNT + " · A's turn", 1.4);
    AudioKit.startBgm();
    updateHUD();
  }

  function togglePause(force) {
    if (state.phase === "OVER" || state.phase === "START") return;
    const want = typeof force === "boolean" ? force : !state.paused;
    state.paused = want;
    if (want) {
      showOverlay("pause", "Paused",
        "Current turn: " + state.turn + " · Level " + state.level + "<br>Press P / Esc to resume",
        "Resume", "Restart Round", { primary: "resume", secondary: "restart" });
      AudioKit.stopBgm();
      input.up = input.down = input.left = input.right = false;
    } else {
      hideOverlay();
      AudioKit.startBgm();
    }
    updateHUD();
  }

  function toggleMute() {
    state.muted = !state.muted;
    AudioKit.init();
    AudioKit.setMuted(state.muted);
    ui.btnMute.textContent = state.muted ? "🔇" : "🔊";
    ui.btnMute.classList.toggle("off", state.muted);
    ui.btnPause.classList.remove("off");
    if (!state.muted && !state.paused) AudioKit.startBgm();
  }

  /* ==================== 音效/提示 ==================== */
  function banner(text, dur) {
    ui.banner.textContent = text;
    ui.banner.classList.remove("hidden");
    state.bannerT = dur || 1.2;
  }

  /* ==================== 输入 ==================== */
  window.addEventListener("keydown", (e) => {
    const code = e.code;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) e.preventDefault();

    if (code === "KeyM") { toggleMute(); return; }
    if (code === "KeyP" || code === "Escape") {
      if (state.overlayMode === "start" && state.phase === "START") return;
      togglePause();
      return;
    }
    if (code === "KeyR") {
      if (state.phase === "START") return;
      if (state.phase === "OVER") { restartRound(); return; }
      if (state.confirmRestart > 0) { restartRound(); }
      else {
        state.confirmRestart = 3;
        banner("Press R again to restart the round", 3);
      }
      return;
    }

    if (state.paused || state.phase === "OVER" || state.phase === "START") return;

    if (code === "ArrowUp") { input.up = true; }
    else if (code === "ArrowDown") { input.down = true; }
    else if (code === "ArrowLeft") { input.left = true; }
    else if (code === "ArrowRight") { input.right = true; }
    else if (code === "Space" && !e.repeat) {
      if (state.turn === "A") fire();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowUp") input.up = false;
    else if (e.code === "ArrowDown") input.down = false;
    else if (e.code === "ArrowLeft") input.left = false;
    else if (e.code === "ArrowRight") input.right = false;
  });

  window.addEventListener("blur", () => {
    input.up = input.down = input.left = input.right = false;
  });

  /* ==================== 发射 ==================== */
  function muzzleOf(t) {
    const a = (t.angle * Math.PI) / 180;
    const px = t.x + t.dir * 4;
    const py = t.y - 26;
    return {
      x: px + Math.cos(a) * t.dir * (BARREL_LEN + PROJ_R + 2),
      y: py - Math.sin(a) * (BARREL_LEN + PROJ_R + 2)
    };
  }

  function fire() {
    if (state.phase !== "AIMING" || projectile) return;
    const t = tanks[state.turn];
    const a = (t.angle * Math.PI) / 180;
    const speed = V_MIN + (V_MAX - V_MIN) * state.power;
    const m = muzzleOf(t);

    projectile = {
      x: m.x,
      y: m.y,
      vx: Math.cos(a) * speed * t.dir,
      vy: -Math.sin(a) * speed,
      owner: t.key,
      life: 0
    };
    trail = [{ x: m.x, y: m.y }];
    state.lockedPower = state.power;
    state.phase = "FLYING";
    state.resolveKind = null;
    t.barrelKick = 1;
    AudioKit.fire();
    banner("Fire! Power " + Math.round(state.lockedPower * 100) + "%", 1.0);
    updateHUD();
  }

  /* ==================== 物理 ==================== */
  function rectOf(t) {
    return { x: t.x - TANK_W / 2, y: t.y - TANK_H, w: TANK_W, h: TANK_H };
  }

  function circleRectHit(cx, cy, r, rect) {
    const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - nx;
    const dy = cy - ny;
    return dx * dx + dy * dy <= r * r;
  }

  function islandAt(x) {
    for (const isl of islands) {
      if (x >= isl.x0 && x <= isl.x1) return isl;
    }
    return null;
  }

  function stepProjectile(h) {
    const p = projectile;
    if (!p) return;
    p.vy += GRAVITY * h;
    p.x += p.vx * h;
    p.y += p.vy * h;
    p.life += h;

    const lastTp = trail[trail.length - 1];
    if (!lastTp || Math.hypot(p.x - lastTp.x, p.y - lastTp.y) > 7) {
      trail.push({ x: p.x, y: p.y });
      if (trail.length > 90) trail.shift();
    }

    // 尾焰烟迹
    p.smokeT = (p.smokeT || 0) + h;
    if (p.smokeT > 0.045) {
      p.smokeT = 0;
      const L = 0.35 + Math.random() * 0.2;
      particles.push({
        kind: "smoke",
        x: p.x - p.vx * 0.012,
        y: p.y - p.vy * 0.012,
        vx: (Math.random() - 0.5) * 18,
        vy: (Math.random() - 0.5) * 18,
        r: 2.6 + Math.random() * 2,
        grow: 9,
        life: L, max: L, alpha: 0.5
      });
    }

    const enemy = tanks[other(p.owner)];
    const owner = tanks[p.owner];

    // 1. 命中敌方坦克
    if (circleRectHit(p.x, p.y, PROJ_R, rectOf(enemy))) {
      resolveProjectile("hit", { x: p.x, y: p.y }, enemy);
      return;
    }
    // 2. 命中己方坦克：无效
    if (circleRectHit(p.x, p.y, PROJ_R, rectOf(owner))) {
      resolveProjectile("own", { x: p.x, y: p.y }, null);
      return;
    }
    // 3. 命中地形（岛屿）
    const isl = islandAt(p.x);
    if (isl && p.y >= isl.top) {
      resolveProjectile("land", { x: p.x, y: isl.top }, null);
      return;
    }
    // 4. 落水
    if (!isl && p.y >= WATER_Y) {
      resolveProjectile("splash", { x: p.x, y: WATER_Y }, null);
      return;
    }
    // 5. 出界 / 超时
    if (p.x < -80 || p.x > WORLD_W + 80 || p.y < -260 || p.y > WORLD_H + 80 || p.life > 9) {
      resolveProjectile("miss", { x: Math.max(0, Math.min(p.x, WORLD_W)), y: Math.min(p.y, WATER_Y) }, null);
    }
  }

  function resolveProjectile(kind, pos, enemyTank) {
    projectile = null;
    state.phase = "RESOLVING";
    state.timer = kind === "hit" ? 1.15 : 0.95;
    state.resolveKind = kind;
    state.resolvePos = pos;
    // 炮弹引爆后弹道轨迹立即淡出消失
    state.trailFade = TRAIL_FADE;

    if (kind === "hit" && enemyTank) {
      enemyTank.hp = Math.max(0, enemyTank.hp - 1);
      enemyTank.hitFlash = 1;
      spawnExplosion(pos.x, pos.y);
      AudioKit.hit();
      if (enemyTank.hp <= 0) {
        // 第 3 发击毁：连续爆炸后再结算
        enemyTank.dying = 1.3;
        enemyTank.deathT = 0.05;
        state.timer = 2.0;
        banner("Destroyed!", 1.6);
      } else {
        banner("Hit! " + enemyTank.hp + " HP left" +
          (enemyTank.hp === 2 ? " · Smoking" : " · On fire!"), 1.2);
      }
      popHpIcon(enemyTank);
    } else if (kind === "splash") {
      spawnSplash(pos.x, pos.y);
      AudioKit.splash();
      banner("Splash! Miss", 1.0);
    } else if (kind === "own") {
      spawnDust(pos.x, pos.y, "#9aa8b5");
      AudioKit.land();
      banner("Hit own tank · No effect", 1.0);
    } else if (kind === "land") {
      spawnDust(pos.x, pos.y, "#b99a6b");
      AudioKit.land();
      banner("Hit terrain · Miss", 1.0);
    } else {
      banner("Miss!", 1.0);
    }
    updateHUD();
  }

  /* ==================== 粒子 ==================== */
  function spawnExplosion(x, y) {
    // 火光闪 + 冲击环
    particles.push({ kind: "flash", x, y, life: 0.22, max: 0.22, r: 34 });
    particles.push({ kind: "ring", x, y, life: 0.55, max: 0.55, r: 6, rmax: 52, color: "255,170,90" });
    // 火球主体（持续闪动）
    particles.push({ kind: "fireball", x, y, life: 0.9, max: 0.9, r: 12 });

    // 火苗团：向上翻卷，颜色随寿命由亮黄转橙红
    for (let i = 0; i < 30; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5;
      const sp = 30 + Math.random() * 130;
      const L = 0.65 + Math.random() * 0.6;
      particles.push({
        kind: "flame",
        x: x + (Math.random() - 0.5) * 16,
        y: y + (Math.random() - 0.5) * 12,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 30,
        g: -110,
        r: 4 + Math.random() * 7,
        grow: 18,
        life: L, max: L
      });
    }

    // 火星
    for (let i = 0; i < 18; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 2;
      const sp = 120 + Math.random() * 280;
      const L = 0.35 + Math.random() * 0.5;
      particles.push({
        kind: "spark",
        x, y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        g: 620,
        r: 1.2 + Math.random() * 2.2,
        life: L, max: L,
        color: Math.random() < 0.6 ? "255,214,120" : "255,150,60"
      });
    }

    // 浓烟（比火苗更暗更淡，绘制在火苗下层）
    for (let i = 0; i < 9; i++) {
      const L = 0.8 + Math.random() * 0.9;
      particles.push({
        kind: "smoke",
        x: x + (Math.random() - 0.5) * 18,
        y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 34,
        vy: -18 - Math.random() * 45,
        r: 4 + Math.random() * 5,
        grow: 34,
        life: L, max: L, alpha: 0.24
      });
    }
  }

  /* 受损持续特效：1 发轻微冒烟，2 发持续起火 */
  function emitDamageFx(dt) {
    for (const k of ["A", "B"]) {
      const t = tanks[k];
      if (t.hp <= 0 || t.hp >= 3) continue;
      t.damageT -= dt;
      if (t.damageT > 0) continue;

      if (t.hp === 2) {
        // 冒烟
        t.damageT = 0.28;
        const L = 0.9 + Math.random() * 0.7;
        particles.push({
          kind: "smoke",
          x: t.x + (Math.random() - 0.5) * 18,
          y: t.y - TANK_H - 2,
          vx: (Math.random() - 0.5) * 20,
          vy: -30 - Math.random() * 30,
          r: 5 + Math.random() * 4,
          grow: 26,
          life: L, max: L, alpha: 0.4
        });
      } else if (t.hp === 1) {
        // 起火：明显的火苗 + 少量黑烟
        t.damageT = 0.05;
        for (let i = 0; i < 2; i++) {
          const L = 0.36 + Math.random() * 0.4;
          particles.push({
            kind: "flame",
            x: t.x + (Math.random() - 0.5) * 28,
            y: t.y - TANK_H + (Math.random() - 0.5) * 12,
            vx: (Math.random() - 0.5) * 32,
            vy: -55 - Math.random() * 60,
            g: -30,
            r: 5 + Math.random() * 6,
            grow: 22,
            life: L, max: L
          });
        }
        if (Math.random() < 0.4) {
          const S = 0.8 + Math.random() * 0.7;
          particles.push({
            kind: "smoke",
            x: t.x + (Math.random() - 0.5) * 16,
            y: t.y - TANK_H - 8,
            vx: (Math.random() - 0.5) * 24,
            vy: -42 - Math.random() * 34,
            r: 5 + Math.random() * 4,
            grow: 30,
            life: S, max: S, alpha: 0.28
          });
        }
      }
    }
  }

  /* 击毁特效：连续爆炸 */
  function emitDeathFx(dt) {
    for (const k of ["A", "B"]) {
      const t = tanks[k];
      if (t.dying <= 0) continue;
      t.dying -= dt;
      t.deathT -= dt;
      if (t.deathT <= 0) {
        t.deathT = 0.2 + Math.random() * 0.18;
        const ox = (Math.random() - 0.5) * 30;
        const oy = -12 + (Math.random() - 0.5) * 18;
        spawnExplosion(t.x + ox, t.y + oy);
        AudioKit.hit();
      }
    }
  }

  function spawnSplash(x, y) {
    particles.push({ kind: "ring", x, y, life: 0.7, max: 0.7, r: 4, rmax: 42, color: "150,215,255" });
    for (let i = 0; i < 20; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
      const sp = 80 + Math.random() * 190;
      particles.push({
        kind: "spark",
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: 900,
        r: 1.5 + Math.random() * 2.5,
        life: 0.4 + Math.random() * 0.5,
        max: 0.9,
        color: "170,225,255"
      });
    }
  }

  function spawnDust(x, y, color) {
    for (let i = 0; i < 12; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const sp = 30 + Math.random() * 90;
      particles.push({
        kind: "spark",
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: 320,
        r: 2 + Math.random() * 3,
        life: 0.35 + Math.random() * 0.4,
        max: 0.75,
        color: color === "#b99a6b" ? "185,160,120" : "160,175,190"
      });
    }
  }

  function updateParticles(dt) {
    for (const p of particles) {
      p.life -= dt;
      if (p.kind === "ring") {
        const k = 1 - p.life / p.max;
        p.r = 4 + (p.rmax - 4) * k;
        continue;
      }
      if (p.kind === "flash" || p.kind === "fireball") continue;
      // 火苗 / 火星 / 烟 都有速度
      if (p.g) p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === "flame" || p.kind === "smoke") {
        p.vx *= 1 - 1.4 * dt;
        p.vy *= 1 - 1.1 * dt;
        if (p.grow) p.r += p.grow * dt;
      }
    }
    particles = particles.filter((p) => p.life > 0);
  }

  function drawParticles() {
    // 第一遍：烟雾（垫底）
    for (const p of particles) {
      if (p.kind !== "smoke") continue;
      const a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = a * (p.alpha || 0.24);
      ctx.fillStyle = "#3a4652";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 第二遍：火光 / 火苗 / 火星 / 冲击环
    for (const p of particles) {
      if (p.kind === "smoke") continue;
      const a = Math.max(0, p.life / p.max);

      if (p.kind === "fireball") {
        ctx.globalCompositeOperation = "lighter";
        const rr = p.r * (0.7 + (1 - a) * 1.6);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
        g.addColorStop(0, "rgba(255,252,230," + (0.95 * a) + ")");
        g.addColorStop(0.35, "rgba(255,215,110," + (0.85 * a) + ")");
        g.addColorStop(0.7, "rgba(255,120,35," + (0.5 * a) + ")");
        g.addColorStop(1, "rgba(180,40,10,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
        continue;
      }
      if (p.kind === "flash") {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = a;
        const rr = p.r * (1 + (1 - a) * 1.2);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
        g.addColorStop(0, "rgba(255,248,220,0.95)");
        g.addColorStop(0.45, "rgba(255,175,80,0.7)");
        g.addColorStop(1, "rgba(255,110,30,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
        continue;
      }
      if (p.kind === "flame") {
        ctx.globalCompositeOperation = "lighter";
        const rr = p.r * (0.55 + a * 0.75);
        const ink = 1 - a;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
        g.addColorStop(0, "rgba(255,255,225," + (0.9 * a) + ")");
        g.addColorStop(0.4, "rgba(255,205,95," + (0.75 * a) + ")");
        g.addColorStop(0.75, "rgba(255," + Math.round(120 - ink * 60) + ",30," + (0.5 * a) + ")");
        g.addColorStop(1, "rgba(180,40,10,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
        continue;
      }
      if (p.kind === "ring") {
        ctx.globalAlpha = a * 0.7;
        ctx.strokeStyle = "rgba(" + p.color + ",1)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.stroke();
        continue;
      }
      // spark
      ctx.globalAlpha = Math.min(1, a * 1.4);
      ctx.fillStyle = "rgba(" + p.color + ",1)";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.5 + a * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  /* ==================== 更新 ==================== */
  function update(dt) {
    state.time += dt;
    updateParticles(dt);

    if (state.bannerT > 0) {
      state.bannerT -= dt;
      if (state.bannerT <= 0) ui.banner.classList.add("hidden");
    }
    if (state.confirmRestart > 0) {
      state.confirmRestart -= dt;
      if (state.confirmRestart < 0) state.confirmRestart = 0;
    }

    // 坦克受击闪白衰减与炮管后坐恢复
    for (const k of ["A", "B"]) {
      const t = tanks[k];
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt * 2.6);
      if (t.barrelKick > 0) t.barrelKick = Math.max(0, t.barrelKick - dt * 5);
    }

    // 受损冒烟/起火、击毁连环爆炸
    emitDamageFx(dt);
    emitDeathFx(dt);

    // 引燃后弹道淡出
    if (state.trailFade > 0) {
      state.trailFade -= dt;
      if (state.trailFade <= 0) {
        state.trailFade = 0;
        trail = [];
      }
    }

    if (state.phase === "READY") {
      state.timer -= dt;
      if (state.timer <= 0) {
        state.phase = "AIMING";
        state.powerT = 0;
        state.power = 0;
        if (state.turn === "B") {
          ai.settled = 0;
          ai.hasPlan = false;
          // 电脑回合开始先小范围走位，让对局有变化
          const step = 90;
          const cands = [tanks.B.x - step * 2, tanks.B.x - step, tanks.B.x, tanks.B.x + step, tanks.B.x + step * 2]
            .filter((x) => x >= tanks.B.minX && x <= tanks.B.maxX);
          ai.targetX = cands[Math.floor(Math.random() * cands.length)];
          ai.moveDir = ai.targetX > tanks.B.x + 6 ? 1 : ai.targetX < tanks.B.x - 6 ? -1 : 0;
        }
        AudioKit.turn();
      }
    } else if (state.phase === "AIMING") {
      state.powerT += dt * 1000;
      const cyc = state.powerT % POWER_CYCLE;
      const half = POWER_CYCLE / 2;
      state.power = cyc < half ? cyc / half : 1 - (cyc - half) / half;
      updateAiming(dt);
    } else if (state.phase === "FLYING") {
      let acc = dt;
      while (acc >= PHY_DT && projectile) {
        stepProjectile(PHY_DT);
        acc -= PHY_DT;
      }
    } else if (state.phase === "RESOLVING") {
      state.timer -= dt;
      if (state.timer <= 0) finishResolve();
    }

    updateCamera(dt);
    updateHUD();
  }

  function updateAiming(dt) {
    const t = tanks[state.turn];
    const now = performance.now();

    let dA = 0;
    if (state.turn === "A") {
      if (input.up) dA += ANGLE_SPEED * dt;
      if (input.down) dA -= ANGLE_SPEED * dt;
    } else {
      updateAI(dt, now);
    }
    adjustAngle(t, dA, now);

    // 移动
    let dM = 0;
    if (state.turn === "A") {
      if (input.left) dM -= MOVE_SPEED * dt;
      if (input.right) dM += MOVE_SPEED * dt;
    } else if (ai.moveDir !== 0) {
      dM = ai.moveDir * MOVE_SPEED * dt;
    }

    if (dM !== 0) {
      const beforeX = t.x;
      t.x = Math.max(t.minX, Math.min(t.maxX, t.x + dM));
      // 履带滚动：按移动距离累计
      t.tread += Math.abs(t.x - beforeX) * 0.13;
      t.moving = Math.min(1, t.moving + dt * 4);
      // 电脑到达目标位置后停下
      if (state.turn === "B" && Math.abs(t.x - ai.targetX) < 4) {
        t.x = Math.max(t.minX, Math.min(t.maxX, ai.targetX));
        ai.moveDir = 0;
      }
    } else {
      t.moving = Math.max(0, t.moving - dt * 6);
    }
  }

  // 调整炮管角度（键盘持续输入与旋钮单步调节共用）
  function adjustAngle(t, dA, now) {
    if (dA === 0) return;
    const before = t.angle;
    let next = before + dA;
    let hitLimit = false;
    if (next > ANGLE_MAX) { next = ANGLE_MAX; hitLimit = true; }
    if (next < ANGLE_MIN) { next = ANGLE_MIN; hitLimit = true; }
    const changed = next - before;
    t.angle = next;

    if (Math.abs(changed) > 0.0001) {
      t.angleAcc += Math.abs(changed);
      if (t.angleAcc >= BARREL_SOUND_STEP && now - t.lastBarrelSound >= BARREL_SOUND_GAP) {
        AudioKit.barrel();
        t.angleAcc = 0;
        t.lastBarrelSound = now;
      }
    }

    if (hitLimit && now - t.lastLimitSound > 350) {
      AudioKit.limit();
      t.lastLimitSound = now;
    }
  }

  /* ==================== 电脑玩家 ==================== */
  function resetAI() {
    ai.targetAngle = 35;
    ai.powerTarget = 0.5;
    ai.moveDir = 0;
    ai.targetX = tanks.B.x;
    ai.settled = 0;
    ai.hasPlan = false;
  }

  /* 弹道求解：给定目标点，求满足角度范围的发射角度与初速度
     用 t = tan(a) 代入 dy = dx·t − g·dx²/(2v²)·(1+t²) 得一元二次方程 */
  function computeAim(shooter, targetX, targetY) {
    const dx = Math.abs(targetX - shooter.x) - (BARREL_LEN + PROJ_R);
    if (dx <= 10) return null;
    const dy = targetY - (shooter.y - 26);
    const g = GRAVITY;
    const aMin = (ANGLE_MIN * Math.PI) / 180;
    const aMax = (ANGLE_MAX * Math.PI) / 180;
    let fallback = null;

    for (let s = V_MAX; s >= V_MIN; s -= 20) {
      const k = (g * dx * dx) / (2 * s * s);
      const A = k;
      const B = -dx;
      const C = k - dy;
      const disc = B * B - 4 * A * C;
      if (disc < 0) continue;
      const sq = Math.sqrt(disc);
      for (const tv of [(-B + sq) / (2 * A), (-B - sq) / (2 * A)]) {
        const a = Math.atan(tv);
        if (a < aMin || a > aMax) continue;
        const deg = (a * 180) / Math.PI;
        const sol = { angle: a, speed: s, deg: deg };
        // 优先中高抛、力度适中，弹道更好看
        const score = Math.abs(deg - 52) + Math.abs((s - V_MIN) / (V_MAX - V_MIN) - 0.6) * 40;
        if (deg >= 20 && deg <= 72) {
          if (!fallback || score < fallback.score) fallback = { ...sol, score: score };
        } else if (!fallback) {
          fallback = { ...sol, score: score + 200 };
        }
      }
    }
    return fallback;
  }

  function updateAI(dt, now) {
    const me = tanks.B;
    const foe = tanks.A;

    // 回合开始时先走位，站定后再计算弹道
    if (ai.moveDir !== 0) {
      ai.settled = 0;
      return;
    }

    if (!ai.hasPlan) {
      // 目标点带随机误差，模拟人味；误差随关卡降低
      const errLevel = AI_ERR[Math.min(state.level - 1, AI_ERR.length - 1)];
      const dist = Math.abs(foe.x - me.x);
      const errX = (Math.random() - 0.5) * 2 * errLevel * dist;
      const sol = computeAim(me, foe.x + errX, foe.y - 18);
      if (sol) {
        ai.targetAngle = sol.deg;
        const basePower = (sol.speed - V_MIN) / (V_MAX - V_MIN);
        ai.powerTarget = Math.max(0.03, Math.min(0.97, basePower + (Math.random() - 0.5) * 0.06));
      } else {
        ai.targetAngle = 55;
        ai.powerTarget = 0.85;
      }
      ai.hasPlan = true;
    }

    // 炮管旋转到目标角度
    const diff = ai.targetAngle - me.angle;
    if (Math.abs(diff) > 0.35) {
      const stepA = Math.sign(diff) * Math.min(Math.abs(diff), ANGLE_SPEED * dt);
      me.angle += stepA;
      me.angleAcc += Math.abs(stepA);
      if (me.angleAcc >= BARREL_SOUND_STEP && now - me.lastBarrelSound >= BARREL_SOUND_GAP) {
        AudioKit.barrel();
        me.angleAcc = 0;
        me.lastBarrelSound = now;
      }
    } else {
      me.angle = ai.targetAngle;
    }
    me.angle = Math.max(ANGLE_MIN, Math.min(ANGLE_MAX, me.angle));

    // 角度稳定后，等蓄力点到达再开火
    if (Math.abs(diff) < 1.2) {
      ai.settled += dt;
      if (ai.settled > 0.35) {
        const gap = Math.abs(state.power - ai.powerTarget);
        if (gap < 0.022) {
          ai.settled = 0;
          ai.hasPlan = false;
          fire();
        }
      }
    }
  }

  function finishResolve() {
    const deadA = tanks.A.hp <= 0;
    const deadB = tanks.B.hp <= 0;
    if (deadA || deadB) {
      state.winner = deadA ? "B" : "A";
      state.score[state.winner] += 1;
      state.phase = "OVER";
      AudioKit.gameOver(true);
      updateHUD();

      if (state.winner === "A" && state.level >= LEVEL_COUNT) {
        // 20 关全部通关
        showOverlay("cleared", "All Levels Cleared!",
          "You beat all " + LEVEL_COUNT + " levels · Total score " + state.score.A + " : " + state.score.B,
          "Play Again", "Restart Round", { primary: "restartAll", secondary: "restart" });
      } else {
        showOverlay("over", state.winner === "A" ? "You Win!" : "CPU Wins",
          "Level " + state.level + " complete · Total score " + state.score.A + " : " + state.score.B +
          "<br>" + (state.winner === "A" ? "Ready for Level " + (state.level + 1) : "Restart this round or start over from Level 1"),
          state.winner === "A" ? "Enter Level " + (state.level + 1) : "Restart Round",
          state.winner === "A" ? "Restart Round" : "Start from Level 1",
          state.winner === "A"
            ? { primary: "next", secondary: "restart" }
            : { primary: "restart", secondary: "restartAll" });
      }
      return;
    }
    state.turn = other(state.turn);
    state.phase = "READY";
    state.timer = 0.8;
    state.powerT = 0;
    state.power = 0;
    state.lockedPower = 0;
    banner("Turn: " + state.turn + (state.turn === "B" ? " (CPU)" : " (You)"), 0.8);
    updateHUD();
  }

  function updateCamera(dt) {
    let tx, ty, tz;
    const following = (state.phase === "FLYING" && projectile) ||
      (state.phase === "RESOLVING" && state.resolvePos);

    if (state.phase === "FLYING" && projectile) {
      tx = projectile.x;
      ty = projectile.y;
      tz = CAM_FOLLOW_Z;
    } else if (state.phase === "RESOLVING" && state.resolvePos) {
      tx = state.resolvePos.x;
      ty = state.resolvePos.y;
      tz = CAM_FOLLOW_Z;
    } else {
      tx = WORLD_W / 2;
      ty = CAM_OVERVIEW_Y;
      tz = CAM_OVERVIEW_Z;
    }

    const k = 1 - Math.exp(-dt * 6);
    camera.x += (tx - camera.x) * k;
    camera.y += (ty - camera.y) * k;
    camera.z += (tz - camera.z) * k;

    const halfW = VW / (2 * camera.z);
    const halfH = VH / (2 * camera.z);
    // 水平：世界比视口宽时限制在世界内
    if (halfW * 2 < WORLD_W) {
      camera.x = Math.max(halfW, Math.min(WORLD_W - halfW, camera.x));
    } else {
      camera.x = WORLD_W / 2;
    }
    // 垂直：跟随炮弹时允许越过世界上边界，保证炮弹始终在视口内
    const minY = following ? -SKY_MARGIN : Math.min(halfH, CAM_OVERVIEW_Y);
    const maxY = WORLD_H - halfH * 0.35;
    camera.y = Math.max(Math.max(minY, halfH - 400), Math.min(maxY, camera.y));
  }

  /* ==================== HUD ==================== */
  let hpState = { A: -1, B: -1 };

  function buildHpIcons() {
    ["A", "B"].forEach((k) => {
      const el = k === "A" ? ui.hpA : ui.hpB;
      el.innerHTML = "";
      for (let i = 0; i < 3; i++) {
        const s = document.createElement("span");
        s.className = "hp";
        el.appendChild(s);
      }
    });
    hpState = { A: -1, B: -1 };
    refreshHp("A");
    refreshHp("B");
  }

  function refreshHp(k) {
    if (hpState[k] === tanks[k].hp) return;
    hpState[k] = tanks[k].hp;
    const el = k === "A" ? ui.hpA : ui.hpB;
    const icons = el.children;
    for (let i = 0; i < icons.length; i++) {
      icons[i].classList.toggle("on-a", k === "A" && i < tanks[k].hp);
      icons[i].classList.toggle("on-b", k === "B" && i < tanks[k].hp);
    }
  }

  function popHpIcon(t) {
    const el = t.key === "A" ? ui.hpA : ui.hpB;
    const icons = el.children;
    const idx = Math.max(0, t.hp);
    if (icons[idx]) {
      icons[idx].classList.add("breaking");
      setTimeout(() => icons[idx] && icons[idx].classList.remove("breaking"), 420);
    }
  }

  let hudCache = { angle: -999, powerTxt: "", status: "", turn: "", level: 0, score: "" };

  function updateHUD() {
    refreshHp("A");
    refreshHp("B");

    const t = tanks[state.turn];
    const ang = Math.round(t.angle);
    if (hudCache.angle !== ang) {
      hudCache.angle = ang;
      ui.angleVal.textContent = ang + "°";
    }

    let pct;
    if (state.phase === "AIMING") pct = state.power;
    else if (state.phase === "FLYING" || state.phase === "RESOLVING") pct = state.lockedPower;
    else pct = 0;

    ui.powerFill.style.width = (pct * 100).toFixed(1) + "%";
    ui.powerFill.classList.toggle("locked", state.phase !== "AIMING");

    const pTxt = Math.round(pct * 100) + "%";
    if (hudCache.powerTxt !== pTxt) {
      hudCache.powerTxt = pTxt;
      ui.powerVal.textContent = pTxt;
    }

    const turnTxt = state.turn === "A" ? "A's Turn · You" : "B's Turn · CPU";
    if (hudCache.turn !== turnTxt) {
      hudCache.turn = turnTxt;
      ui.turnTag.textContent = turnTxt;
    }
    ui.turnTag.classList.toggle("b", state.turn === "B");

    let status = "";
    switch (state.phase) {
      case "START": status = "Click Start Game"; break;
      case "READY": status = "Turn: " + state.turn + (state.turn === "B" ? " (CPU)" : " (You)") + " · Ready"; break;
      case "AIMING":
        status = state.turn === "B" ? "CPU aiming · power bar sweeping" : "You are aiming · power bar sweeping";
        break;
      case "FLYING": status = "Shell in flight"; break;
      case "RESOLVING":
        status = state.resolveKind === "hit" ? "Hit resolution" :
          state.resolveKind === "splash" ? "Splash resolution" : "Miss resolution";
        break;
      case "OVER": status = (state.winner === "A" ? "You Win!" : "CPU Wins"); break;
    }
    if (state.paused) status = "Paused";
    if (hudCache.status !== status) {
      hudCache.status = status;
      ui.statusText.textContent = status;
    }

    const lvTxt = "Level " + state.level + "/" + LEVEL_COUNT;
    if (hudCache.level !== state.level) {
      hudCache.level = state.level;
      ui.levelTag.textContent = lvTxt;
    }
    const scTxt = state.score.A + " : " + state.score.B;
    if (hudCache.score !== scTxt) {
      hudCache.score = scTxt;
      ui.scoreTag.textContent = scTxt;
    }

    ui.btnMute.textContent = state.muted ? "🔇" : "🔊";
    ui.btnMute.classList.toggle("off", state.muted);
    ui.btnPause.textContent = state.paused ? "▶" : "⏸";
    ui.btnPause.classList.toggle("off", state.paused);
  }

  /* ==================== 渲染 ==================== */
  function toScreen(wx, wy) {
    return {
      x: (wx - camera.x) * camera.z + VW / 2,
      y: (wy - camera.y) * camera.z + VH / 2
    };
  }

  const clouds = [
    { x: 260, y: 90, s: 1.0 },
    { x: 720, y: 60, s: 0.8 },
    { x: 1150, y: 110, s: 1.15 },
    { x: 1650, y: 75, s: 0.9 },
    { x: 1900, y: 120, s: 0.7 }
  ];

  function drawSky() {
    const sky = ctx.createLinearGradient(0, 0, 0, VH);
    sky.addColorStop(0, "#a9dcf5");
    sky.addColorStop(0.55, "#cfeaf9");
    sky.addColorStop(1, "#eaf7ff");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VW, VH);

    // 太阳
    const sun = ctx.createRadialGradient(1180, 34, 4, 1180, 34, 58);
    sun.addColorStop(0, "rgba(255,246,200,0.95)");
    sun.addColorStop(0.45, "rgba(255,232,150,0.5)");
    sun.addColorStop(1, "rgba(255,232,150,0)");
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(1180, 34, 58, 0, Math.PI * 2);
    ctx.fill();

    // 云（轻微视差）
    const off = (camera.x - WORLD_W / 2) * 0.10;
    ctx.fillStyle = "rgba(255,255,255,0.78)";
    for (const c of clouds) {
      const cx = c.x - off;
      const cy = c.y;
      const s = c.s;
      ctx.beginPath();
      ctx.arc(cx, cy, 16 * s, 0, Math.PI * 2);
      ctx.arc(cx + 20 * s, cy - 7 * s, 12 * s, 0, Math.PI * 2);
      ctx.arc(cx + 38 * s, cy + 1 * s, 14 * s, 0, Math.PI * 2);
      ctx.arc(cx + 18 * s, cy + 8 * s, 15 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawSea() {
    const g = ctx.createLinearGradient(0, WATER_Y, 0, WORLD_H);
    g.addColorStop(0, "#57b6d8");
    g.addColorStop(0.45, "#2f8fbe");
    g.addColorStop(1, "#1c648f");
    ctx.fillStyle = g;
    ctx.fillRect(0, WATER_Y, WORLD_W, WORLD_H - WATER_Y);

    // 波纹
    ctx.strokeStyle = "rgba(255,255,255,0.42)";
    ctx.lineWidth = 1.6;
    const t = state.time;
    for (let row = 0; row < 5; row++) {
      const y = WATER_Y + 10 + row * 20;
      ctx.beginPath();
      const amp = 2.2;
      for (let x = 0; x <= WORLD_W; x += 16) {
        const yy = y + Math.sin((x * 0.03) + t * 1.4 + row * 1.7) * amp;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  }

  function drawIslands() {
    for (const isl of islands) {
      const w = isl.x1 - isl.x0;

      // 延伸到世界底部的水下岩体（与水域融为一体，避免悬空感）
      ctx.fillStyle = "#1c648f";
      roundRect(isl.x0, WATER_Y + 2, w, WORLD_H - WATER_Y, 6);
      ctx.fill();

      // 岩体主体
      const g = ctx.createLinearGradient(0, isl.top, 0, WORLD_H);
      g.addColorStop(0, "#9c8a6d");
      g.addColorStop(0.35, "#87765a");
      g.addColorStop(1, "#5c4f3a");
      ctx.fillStyle = g;
      roundRect(isl.x0, isl.top + 4, w, WORLD_H - isl.top + 60, 18);
      ctx.fill();

      // 沙边
      ctx.fillStyle = "#d9c48f";
      roundRect(isl.x0 + 6, isl.top + 4, w - 12, 10, 5);
      ctx.fill();

      // 草地
      const gr = ctx.createLinearGradient(0, isl.top - 4, 0, isl.top + 12);
      gr.addColorStop(0, "#77c46a");
      gr.addColorStop(1, "#4f9e46");
      ctx.fillStyle = gr;
      roundRect(isl.x0 + 4, isl.top - 4, w - 8, 10, 5);
      ctx.fill();

      // 高光
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      roundRect(isl.x0 + 14, isl.top + 20, w * 0.4, 6, 3);
      ctx.fill();
    }
  }

  function drawWreck(t) {
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = "#0b2233";
    ctx.beginPath();
    ctx.ellipse(0, 1.5, TANK_W / 2 + 2, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.scale(t.dir, 1);
    const top = -TANK_H;

    // 烧毁的车体
    ctx.fillStyle = "#2a2e33";
    roundRect(-TANK_W / 2 + 2, top + 8, TANK_W - 4, TANK_H - 12, 4);
    ctx.fill();
    // 断裂炮塔
    ctx.fillStyle = "#22262b";
    ctx.beginPath();
    ctx.ellipse(-3, top + 9, 10, 6.5, 0.35, 0, Math.PI * 2);
    ctx.fill();
    // 残骸轮廓火光
    ctx.strokeStyle = "rgba(255,120,40,0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-TANK_W / 2 + 6, top + 10);
    ctx.lineTo(-6, top + 7);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,170,60,0.35)";
    ctx.beginPath();
    ctx.moveTo(2, top + 12);
    ctx.lineTo(TANK_W / 2 - 8, top + 9);
    ctx.stroke();
    // 履带残片
    ctx.fillStyle = "#1c2025";
    roundRect(-TANK_W / 2 - 2, top + 18, 22, 8, 4);
    ctx.fill();
    roundRect(TANK_W / 2 - 26, top + 21, 26, 7, 4);
    ctx.fill();
    ctx.restore();
  }

  function drawTank(t) {
    if (t.hp <= 0) { drawWreck(t); return; }
    const a = (t.angle * Math.PI) / 180;
    const col = COL[t.key];
    const dark = t.key === "A" ? "#1b4e8c" : "#8f3222";
    const light = t.key === "A" ? "#a9d6f8" : "#f4bcac";

    const top = -TANK_H;          // -34
    const hullTop = top + 7;      // -27
    const hullH = 11;             // 到 -16
    const trackTop = hullTop + hullH; // -16
    const trackH = -trackTop;         // 16
    const treadW = TANK_W + 4;

    ctx.save();
    ctx.translate(t.x, t.y);

    // 阴影
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = "#0b2233";
    ctx.beginPath();
    ctx.ellipse(0, 1.5, TANK_W / 2 + 4, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.scale(t.dir, 1);

    // ---- 履带 ----
    const tg = ctx.createLinearGradient(0, trackTop, 0, 0);
    tg.addColorStop(0, "#4c5b68");
    tg.addColorStop(0.5, "#343f4a");
    tg.addColorStop(1, "#4c5b68");
    ctx.fillStyle = tg;
    roundRect(-treadW / 2, trackTop, treadW, trackH, 6);
    ctx.fill();

    // 履带齿（滚动）
    ctx.save();
    roundRect(-treadW / 2, trackTop, treadW, trackH, 6);
    ctx.clip();
    const toothGap = 8;
    const shift = ((t.tread * 5.2) % toothGap + toothGap) % toothGap;
    ctx.strokeStyle = "#1b232b";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let x = -treadW / 2 - toothGap + shift; x < treadW / 2 + toothGap; x += toothGap) {
      ctx.moveTo(x, trackTop + 1);
      ctx.lineTo(x, trackTop + trackH - 1);
    }
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    roundRect(-treadW / 2 + 2, trackTop + 1.5, treadW - 4, 3.4, 2);
    ctx.fill();
    ctx.restore();

    // ---- 负重轮（旋转） ----
    const wheelY = trackTop + trackH - 7;
    for (let i = 0; i < 4; i++) {
      const wx = -treadW / 2 + 11 + i * ((treadW - 22) / 3);
      ctx.save();
      ctx.translate(wx, wheelY);
      ctx.rotate(t.tread * 0.9);
      ctx.fillStyle = "#1d232a";
      ctx.beginPath();
      ctx.arc(0, 0, 5.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#66788a";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-3.6, 0); ctx.lineTo(3.6, 0);
      ctx.moveTo(0, -3.6); ctx.lineTo(0, 3.6);
      ctx.stroke();
      ctx.fillStyle = "#93a2b1";
      ctx.beginPath();
      ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ---- 车体 ----
    const hullG = ctx.createLinearGradient(0, hullTop, 0, hullTop + hullH);
    hullG.addColorStop(0, light);
    hullG.addColorStop(0.45, col);
    hullG.addColorStop(1, dark);
    ctx.fillStyle = hullG;
    roundRect(-TANK_W / 2 + 2, hullTop, TANK_W - 4, hullH + 2, 3);
    ctx.fill();

    // 车体侧装甲线
    ctx.strokeStyle = "rgba(0,0,0,0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-TANK_W / 2 + 5, hullTop + hullH - 2.5);
    ctx.lineTo(TANK_W / 2 - 5, hullTop + hullH - 2.5);
    ctx.stroke();

    // 车头附加装甲
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath();
    ctx.moveTo(TANK_W / 2 - 9, hullTop + 1);
    ctx.lineTo(TANK_W / 2 - 1, hullTop + 4);
    ctx.lineTo(TANK_W / 2 - 9, hullTop + hullH);
    ctx.closePath();
    ctx.fill();

    // 尾部工具箱
    ctx.fillStyle = dark;
    roundRect(-TANK_W / 2 + 2, hullTop + 2, 7, hullH - 3, 1.5);
    ctx.fill();

    // ---- 炮塔 ----
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(0, hullTop + 2, 12, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    const tg2 = ctx.createRadialGradient(-2, hullTop - 4, 1, 0, hullTop, 13);
    tg2.addColorStop(0, "#ffffff");
    tg2.addColorStop(0.3, light);
    tg2.addColorStop(1, col);
    ctx.fillStyle = tg2;
    ctx.beginPath();
    ctx.ellipse(0, hullTop, 10.5, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // 舱盖
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(-3.5, hullTop - 2.5, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.4)";
    ctx.beginPath();
    ctx.arc(-4.2, hullTop - 3.4, 1.3, 0, Math.PI * 2);
    ctx.fill();

    // 天线
    ctx.strokeStyle = "rgba(30,40,50,0.75)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-8, hullTop - 3);
    ctx.quadraticCurveTo(-11, hullTop - 14, -6, hullTop - 19);
    ctx.stroke();

    // ---- 炮管（带后坐） ----
    ctx.save();
    ctx.translate(4, hullTop + 1);
    ctx.rotate(-a);
    const kick = t.barrelKick * 3;

    // 炮盾
    ctx.fillStyle = dark;
    roundRect(-kick, -4.6, 10, 9.2, 3);
    ctx.fill();

    // 主炮管
    const barrelG = ctx.createLinearGradient(0, -3.6, 0, 3.6);
    barrelG.addColorStop(0, "#a8b5c1");
    barrelG.addColorStop(0.5, "#66737f");
    barrelG.addColorStop(1, "#333e49");
    ctx.fillStyle = barrelG;
    roundRect(7 - kick, -3.2, BARREL_LEN - 4, 6.4, 2.4);
    ctx.fill();

    // 炮口制退器
    ctx.fillStyle = "#232c35";
    roundRect(BARREL_LEN - 1 - kick, -4.1, 6, 8.2, 2);
    ctx.fill();

    // 高光
    ctx.fillStyle = "rgba(255,255,255,0.4)";
    roundRect(11 - kick, -2.2, BARREL_LEN - 13, 1.4, 1);
    ctx.fill();
    ctx.restore();

    // ---- 战损熏黑 ----
    if (t.hp <= 2) {
      ctx.globalAlpha = t.hp === 2 ? 0.16 : 0.28;
      ctx.fillStyle = "#14181c";
      roundRect(-TANK_W / 2 + 2, hullTop, TANK_W - 4, hullH + 2, 3);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // ---- 起火时车体的橙红火光（脉动） ----
    if (t.hp === 1) {
      const pulse = 0.6 + Math.sin(state.time * 14) * 0.22;
      ctx.globalCompositeOperation = "lighter";
      const fg = ctx.createRadialGradient(-14, hullTop + 2, 1, -14, hullTop + 2, 24);
      fg.addColorStop(0, "rgba(255,226,150," + (0.6 * pulse) + ")");
      fg.addColorStop(0.5, "rgba(255,140,45," + (0.34 * pulse) + ")");
      fg.addColorStop(1, "rgba(255,90,20,0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(-14, hullTop + 2, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }

    // ---- 受击闪白 ----
    if (t.hitFlash > 0) {
      ctx.globalAlpha = t.hitFlash * 0.7;
      ctx.fillStyle = "#fff";
      roundRect(-TANK_W / 2, top, TANK_W, TANK_H, 8);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  function drawAimGuide(t) {
    const a = (t.angle * Math.PI) / 180;
    const m = muzzleOf(t);
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(m.x, m.y);
    ctx.lineTo(m.x + Math.cos(a) * t.dir * 46, m.y - Math.sin(a) * 46);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawTrail() {
    if (!trail.length) return;
    // 引爆后整条弹道快速淡出
    const fade = state.trailFade > 0 ? Math.max(0, state.trailFade / TRAIL_FADE) : 1;
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < trail.length; i++) {
      const p = trail[i];
      const k = i / trail.length;
      ctx.globalAlpha = (0.1 + k * 0.45) * fade;
      ctx.fillStyle = "#ffd27a";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1 + k * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawProjectile() {
    if (!projectile) return;
    const p = projectile;
    const ang = Math.atan2(p.vy, p.vx);

    // 尾迹光晕
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.5;
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 16);
    glow.addColorStop(0, "rgba(255,235,170,0.8)");
    glow.addColorStop(0.5, "rgba(255,160,60,0.3)");
    glow.addColorStop(1, "rgba(255,140,50,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ang);

    // 尾焰（不规则跳动）
    const fl = 0.6 + Math.random() * 0.7;
    const fg = ctx.createLinearGradient(-18 * fl, 0, 2, 0);
    fg.addColorStop(0, "rgba(255,110,20,0)");
    fg.addColorStop(0.5, "rgba(255,150,40,0.55)");
    fg.addColorStop(1, "rgba(255,240,180,0.95)");
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-18 * fl, 0);
    ctx.quadraticCurveTo(-8, -4.6, 0, -2.8);
    ctx.lineTo(0, 2.8);
    ctx.quadraticCurveTo(-8, 4.6, -18 * fl, 0);
    ctx.closePath();
    ctx.fill();

    // 弹体（金属炮弹）
    const bodyG = ctx.createLinearGradient(0, -4.2, 0, 4.2);
    bodyG.addColorStop(0, "#f2f6fa");
    bodyG.addColorStop(0.4, "#aab7c4");
    bodyG.addColorStop(1, "#59656f");
    ctx.fillStyle = bodyG;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.quadraticCurveTo(9, -3.6, 3, -4.2);
    ctx.lineTo(-6, -3.6);
    ctx.quadraticCurveTo(-9, 0, -6, 3.6);
    ctx.lineTo(3, 4.2);
    ctx.quadraticCurveTo(9, 3.6, 12, 0);
    ctx.closePath();
    ctx.fill();

    // 弹带
    ctx.fillStyle = "rgba(70,85,100,0.75)";
    ctx.fillRect(-1.5, -3.9, 2.4, 7.8);

    // 高光
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.beginPath();
    ctx.ellipse(3.5, -1.9, 4.2, 1.1, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, VW, VH);
    drawSky();

    ctx.save();
    ctx.translate(VW / 2, VH / 2);
    ctx.scale(camera.z, camera.z);
    ctx.translate(-camera.x, -camera.y);

    drawSea();
    drawIslands();

    for (const k of ["A", "B"]) drawTank(tanks[k]);

    if (state.phase === "AIMING" || state.phase === "READY") {
      drawAimGuide(tanks[state.turn]);
    }

    drawTrail();
    drawProjectile();
    drawParticles();

    // 当前行动坦克标记（世界坐标）
    if (state.phase === "READY" || state.phase === "AIMING") {
      const t = tanks[state.turn];
      const bob = Math.sin(state.time * 5) * 2;
      // 光柱高亮当前行动方
      ctx.globalAlpha = 0.18 + Math.sin(state.time * 4) * 0.06;
      ctx.fillStyle = COL[t.key];
      ctx.beginPath();
      ctx.ellipse(t.x, t.y + 1, TANK_W / 2 + 8, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.fillStyle = COL[t.key];
      ctx.beginPath();
      ctx.moveTo(t.x, t.y - TANK_H - 10 + bob);
      ctx.lineTo(t.x - 7, t.y - TANK_H - 22 + bob);
      ctx.lineTo(t.x + 7, t.y - TANK_H - 22 + bob);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();

    // 屏幕空间的瞄准提示（放在坦克下方，避免遮住冒烟起火效果）
    if (state.phase === "AIMING") {
      const t = tanks[state.turn];
      const s = toScreen(t.x, t.y + 20);
      const tip = t.key === "A" ? "Press Space to fire · power changes automatically" : "CPU aiming…";
      drawScreenLabel(s.x, s.y, tip, COL[t.key]);
    }
  }

  function drawScreenLabel(x, y, text, color) {
    ctx.save();
    ctx.font = "600 12px 'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif";
    const w = ctx.measureText(text).width + 18;
    const h = 20;
    let px = Math.max(6, Math.min(VW - w - 6, x - w / 2));
    let py = Math.max(48, Math.min(VH - h - 6, y - h / 2));
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    roundRect(px, py, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1.2;
    roundRect(px, py, w, h, 10);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#24303d";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, px + w / 2, py + h / 2 + 0.5);
    ctx.restore();
  }

  /* ==================== 主循环 ==================== */
  let last = performance.now();
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05;

    if (!state.paused && state.phase !== "START") update(dt);
    else if (state.phase === "START") {
      state.time += dt;
      if (state.bannerT > 0) {
        state.bannerT -= dt;
        if (state.bannerT <= 0) ui.banner.classList.add("hidden");
      }
    }

    render();
    requestAnimationFrame(frame);
  }

  /* ==================== 尺寸适配 ==================== */
  function fitScreen() {
    const s = Math.min(window.innerWidth / VW, window.innerHeight / VH) * 0.98;
    document.getElementById("screen").style.transform =
      "translate(-50%, -50%) scale(" + s + ")";
  }

  function setupCanvas() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(VW * dpr);
    canvas.height = Math.round(VH * dpr);
    canvas.style.width = "100%";
    canvas.style.height = "100%";
  }

  /* ==================== 按钮 ==================== */
  ui.btnPrimary.addEventListener("click", () => {
    AudioKit.init();
    AudioKit.resume();
    AudioKit.setMuted(state.muted);
    handleAction(state.actions.primary);
  });

  ui.btnSecondary.addEventListener("click", () => {
    AudioKit.init();
    AudioKit.resume();
    AudioKit.setMuted(state.muted);
    handleAction(state.actions.secondary);
  });

  ui.btnMute.addEventListener("click", () => toggleMute());
  ui.btnPause.addEventListener("click", () => togglePause());

  /* ==================== 触屏操作 ==================== */
  const isTouch = ("ontouchstart" in window) || (navigator.maxTouchPoints || 0) > 0;
  if (isTouch) {
    document.body.classList.add("touch");
    const touchUI = document.getElementById("touchUI");
    touchUI.classList.remove("hidden");

    const setKey = (key, down) => {
      if (key === "fire") {
        if (down) {
          AudioKit.init();
          AudioKit.resume();
          if (state.turn === "A") fire();
        }
        return;
      }
      input[key] = down;
    };

    touchUI.querySelectorAll(".tbtn").forEach((btn) => {
      const key = btn.getAttribute("data-key");
      const press = (e) => {
        e.preventDefault();
        AudioKit.init();
        AudioKit.resume();
        setKey(key, true);
        btn.classList.add("on");
      };
      const release = (e) => {
        e.preventDefault();
        setKey(key, false);
        btn.classList.remove("on");
      };
      btn.addEventListener("pointerdown", press);
      btn.addEventListener("pointerup", release);
      btn.addEventListener("pointercancel", release);
      btn.addEventListener("pointerleave", release);
      btn.addEventListener("contextmenu", (e) => e.preventDefault());
    });
  }

  /* ==================== LineOS 旋钮模块输入 ==================== */
  const KNOB_STEP = 2.5; // 每格旋转对应的炮管角度

  // 供 Android 原生（LineOS 旋钮模块事件）回调
  window.TankNative = {
    // dir: 1 顺时针（抬高炮管）、-1 逆时针（压低炮管）
    onKnobRotate: function (dir) {
      if (state.paused || state.phase !== "AIMING" || state.turn !== "A") return false;
      adjustAngle(tanks.A, dir > 0 ? KNOB_STEP : -KNOB_STEP, performance.now());
      updateHUD();
      return true;
    },
    // 旋钮按键按下即发射
    onKnobButton: function () {
      if (state.paused || state.phase !== "AIMING" || state.turn !== "A") return false;
      fire();
      return true;
    }
  };


  /* ==================== 初始化 ==================== */
  window.addEventListener("resize", fitScreen);

  setupCanvas();
  fitScreen();
  resetLevel(1);
  state.phase = "START";
  showOverlay("start", "Tank Battle",
    "↑↓ Aim barrel · ←→ Move tank · Space Fire<br>You drive Tank A against CPU Tank B · " + LEVEL_COUNT + " levels",
    "Start Game", null, { primary: "start", secondary: "restart" });
  ui.banner.classList.add("hidden");
  updateHUD();

  // 首次任意交互后解锁音频
  const unlock = () => {
    AudioKit.init();
    AudioKit.resume();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);

  requestAnimationFrame(frame);
})();
