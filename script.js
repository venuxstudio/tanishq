/**
 * SIMBU RUN - High Fidelity Browser Game Engine
 * Creator: TANISHQ
 * Fully procedural: canvas graphics, particle engines, and web audio synthesis.
 * Clean, modular, and optimized for smooth 60fps playability on any modern browser.
 */

// ==========================================
// GAME STATE & SYSTEM CONSTANTS
// ==========================================

const VIRTUAL_WIDTH = 540;
const VIRTUAL_HEIGHT = 960;
const HORIZON_Y = 320;        // Point where lanes meet
const CAMERA_Y = 850;         // Virtual plane of the player

// Lane configuration
const LANES = [0, 1, 2];      // Left, Center, Right
const LANE_X_BOTTOM = [90, 270, 450]; // Screen coordinates at the bottom
const SPAN_BOTTOM = 460;      // Outer road width at bottom

// Colors by Environment
const ENVIRONMENTS = [
  {
    name: "Jungle Temple",
    skyGradient: ["#022c22", "#064e3b", "#022c22"],
    pathColor: "#334155",      // Slate gray bricks
    edgeColor: "#15803d",      // Vines green
    bgAssetColor: "#166534",   // Tree canopy
    obstacleSkin: "jungle",
    musicChord: [130.81, 146.83, 164.81, 196.00, 220.00] // C Major Pentatonic (Low root)
  },
  {
    name: "Crystal Cave",
    skyGradient: ["#1e1b4b", "#3b0764", "#0f172a"],
    pathColor: "#1e1e38",      // Deep purple path
    edgeColor: "#06b6d4",      // Cyan crystal lines
    bgAssetColor: "#3b82f6",   // Blue crystals
    obstacleSkin: "cave",
    musicChord: [146.83, 164.81, 174.61, 220.00, 261.63] // D Minor Pentatonic
  },
  {
    name: "Lava Temple",
    skyGradient: ["#180808", "#450a0a", "#0f0505"],
    pathColor: "#262626",      // Obsidian dark path
    edgeColor: "#ea580c",      // Molten orange
    bgAssetColor: "#dc2626",   // Glowing vents
    obstacleSkin: "lava",
    musicChord: [110.00, 123.47, 130.81, 164.81, 174.61] // A Phrygian
  },
  {
    name: "Forgotten City",
    skyGradient: ["#172554", "#1e3a8a", "#0c1d49"],
    pathColor: "#78350f",      // Sandy bricks
    edgeColor: "#b45309",      // Golden brown edge
    bgAssetColor: "#d97706",   // Sandy ancient pillars
    obstacleSkin: "city",
    musicChord: [130.81, 146.83, 164.81, 196.00, 220.00] // Golden C scale
  },
  {
    name: "Sky Temple",
    skyGradient: ["#0369a1", "#0284c7", "#bae6fd"],
    pathColor: "#f8fafc",      // Pure marble white path
    edgeColor: "#eab308",      // Golden pillars
    bgAssetColor: "#ffffff",   // Heavenly white clouds
    obstacleSkin: "sky",
    musicChord: [196.00, 220.00, 246.94, 293.66, 329.63] // G Major Pentatonic
  }
];

// Difficulty multipliers per Level
const LEVEL_SPEEDS = [0.18, 0.22, 0.26, 0.30, 0.34];

// Game State Storage
let state = {
  screen: 'splash', // splash, instructions, playing, paused, levelup, gameover, victory
  score: 0,
  coins: 0,
  highScore: 0,
  highestLevel: 1,
  totalCoins: 0,
  level: 1,
  speed: LEVEL_SPEEDS[0],
  distance: 0,
  gameTime: 0,
  
  // Player state
  player: {
    lane: 1,           // 0, 1, 2
    visualX: 270,      // Smoothed interpolation x
    yOffset: 0,        // For jumping height
    yVelocity: 0,
    isSliding: false,
    slideTimer: 0,
    slideMaxTime: 400, // ms
    lives: 3,
    invincibleTimer: 0,
    angryTimer: 0,     // dizzy face on damage
    happyTimer: 0,     // smiling face on coin
    victoryAnimTime: 0,
    blinkTimer: 0,
    isBlinking: false
  },
  
  // Powerups active states (magnets, shields, speed boosts, multiplier)
  powerups: {
    shield: 0,         // Time left in ms
    magnet: 0,
    speed: 0,
    double: 0
  },

  entities: [],        // Coins, Obstacles, Powerups spawning and traveling down road
  particles: [],       // Decorative smoke, coin particles, lava embers, crystal sparks
  roadLines: [],       // Grid lines for scrolling road surface
  screenShake: 0,
  roadCurve: 0         // Horizontal bend factor
};

// Canvas references
let canvas, ctx;
let splashCatCanvas, splashCatCtx;
let gameOverCatCanvas, gameOverCatCtx;
let victoryCatCanvas, victoryCatCtx;

// Main RequestAnimationFrame ID
let gameLoopId = null;
let lastFrameTime = 0;

// ==========================================
// 1. PROCEDURAL SOUND SYNTHESIZER (Web Audio API)
// ==========================================

class SoundSynth {
  constructor() {
    this.ctx = null;
    this.volume = 0.2;
    this.melodyIntervalId = null;
    this.tempoBPM = 125;
    this.musicBeatCount = 0;
  }

  // Safe lazy initializer triggered by UI interaction
  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      console.warn("Web Audio API not supported", e);
    }
  }

  createOscillator(type, freq, duration, gainStart, gainEndVal) {
    if (!this.ctx) return null;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    const osc = this.ctx.createOscillator();
    const gainNode = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

    gainNode.gain.setValueAtTime(gainStart * this.volume, this.ctx.currentTime);
    // Smooth release curve to prevent clicking pops
    gainNode.gain.exponentialRampToValueAtTime(gainEndVal * this.volume, this.ctx.currentTime + duration);

    osc.connect(gainNode);
    gainNode.connect(this.ctx.destination);

    return { osc, gainNode };
  }

  playCoin() {
    this.init();
    const now = this.ctx ? this.ctx.currentTime : 0;
    
    // Quick double chime (E6 then B6)
    const note1 = this.createOscillator("sine", 987.77, 0.12, 0.15, 0.001);
    if (!note1) return;
    note1.osc.start(now);
    note1.osc.stop(now + 0.12);

    setTimeout(() => {
      const note2 = this.createOscillator("sine", 1318.51, 0.2, 0.15, 0.001);
      if (note2) {
        note2.osc.start(this.ctx.currentTime);
        note2.osc.stop(this.ctx.currentTime + 0.2);
      }
    }, 70);
  }

  playJump() {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    
    // Upward sweep on a triangle wave
    const { osc, gainNode } = this.createOscillator("triangle", 220, 0.25, 0.2, 0.001);
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.22);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playSlide() {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    
    // Downwards sweep with triangle + noise feel
    const { osc, gainNode } = this.createOscillator("sawtooth", 349.23, 0.25, 0.1, 0.001);
    osc.frequency.exponentialRampToValueAtTime(110.00, now + 0.22);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playDamage() {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    
    // low rumble sweep
    const { osc, gainNode } = this.createOscillator("sawtooth", 200, 0.4, 0.35, 0.001);
    osc.frequency.exponentialRampToValueAtTime(45.0, now + 0.35);
    osc.start(now);
    osc.stop(now + 0.4);

    // Crackle noise
    setTimeout(() => {
      const crackle = this.createOscillator("triangle", 120, 0.1, 0.25, 0.01);
      if (crackle) {
        crackle.osc.start(this.ctx.currentTime);
        crackle.osc.stop(this.ctx.currentTime + 0.1);
      }
    }, 50);
  }

  playShieldBreak() {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // Crashing high-pitch chime
    const note1 = this.createOscillator("triangle", 587, 0.5, 0.25, 0.001);
    const note2 = this.createOscillator("sine", 880, 0.4, 0.2, 0.001);
    oscStartStop(note1, now, 0.5);
    oscStartStop(note2, now, 0.4);
  }

  playLevelUp() {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    
    // Triumph fanfare scale
    const notes = [261.63, 329.63, 392.00, 523.25, 659.25];
    notes.forEach((freq, idx) => {
      setTimeout(() => {
        const tone = this.createOscillator("triangle", freq, 0.2, 0.15, 0.001);
        if (tone) {
          tone.osc.start(this.ctx.currentTime);
          tone.osc.stop(this.ctx.currentTime + 0.2);
        }
      }, idx * 100);
    });
  }

  playClick() {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const { osc } = this.createOscillator("sine", 440, 0.06, 0.25, 0.001);
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.05);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playFanfare() {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // Major chords rolling together for victory
    const cMajor = [261.63, 329.63, 392.00, 523.25];
    cMajor.forEach((freq, idx) => {
      setTimeout(() => {
        const sound = this.createOscillator("sine", freq, 0.6, 0.15, 0.001);
        if (sound) {
          sound.osc.start(this.ctx.currentTime);
          sound.osc.stop(this.ctx.currentTime + 0.6);
        }
      }, idx * 80);
    });
  }

  // Adaptive procedural backbeat sequencer
  startMusic() {
    this.init();
    this.stopMusic();
    
    const intervalTime = (60 / this.tempoBPM) * 1000 / 2; // Eighth notes loop
    this.musicBeatCount = 0;

    this.melodyIntervalId = setInterval(() => {
      if (state.screen === 'paused' || state.screen === 'gameover' || state.screen === 'victory') return;
      
      const chord = ENVIRONMENTS[state.level - 1].musicChord;
      const beat = this.musicBeatCount % 16;
      this.musicBeatCount++;

      // Bass beat on low root note (1, 5, 9, 13)
      if (beat === 0 || beat === 4 || beat === 8 || beat === 12) {
        const bassNote = chord[0] / 2; // Low frequency
        const bass = this.createOscillator("triangle", bassNote, 0.25, 0.08, 0.001);
        if (bass) {
          bass.osc.start(this.ctx.currentTime);
          bass.osc.stop(this.ctx.currentTime + 0.25);
        }
      }

      // Simple bouncy melody rhythm
      if (beat === 0 || beat === 2 || beat === 5 || beat === 8 || beat === 10 || beat === 13 || beat === 14) {
        // Pick note from pentatonic chord dynamically
        let noteIdx = (beat * 3) % chord.length;
        // In speed boost, increase octave
        let pitchMultiplier = state.powerups.speed > 0 ? 2.0 : 1.0;
        const melodyPitch = chord[noteIdx] * pitchMultiplier;

        const melody = this.createOscillator("sine", melodyPitch, 0.12, 0.02, 0.001);
        if (melody) {
          melody.osc.start(this.ctx.currentTime);
          melody.osc.stop(this.ctx.currentTime + 0.12);
        }
      }
    }, intervalTime);
  }

  stopMusic() {
    if (this.melodyIntervalId) {
      clearInterval(this.melodyIntervalId);
      this.melodyIntervalId = null;
    }
  }
}

function oscStartStop(node, start, len) {
  if (node) {
    node.osc.start(start);
    node.osc.stop(start + len);
  }
}

const audio = new SoundSynth();

// ==========================================
// 2. SAVES MANAGER (LocalStorage)
// ==========================================

function initOfflineScores() {
  state.highScore = parseInt(localStorage.getItem('simbu_highScore') || '0', 10);
  state.highestLevel = parseInt(localStorage.getItem('simbu_highLevel') || '1', 10);
  state.totalCoins = parseInt(localStorage.getItem('simbu_totalCoins') || '0', 10);
}

function saveScoresToLocal() {
  let isNewHigh = false;
  if (state.score > state.highScore) {
    state.highScore = state.score;
    localStorage.setItem('simbu_highScore', state.highScore.toString());
    isNewHigh = true;
  }
  
  if (state.level > state.highestLevel) {
    state.highestLevel = state.level;
    localStorage.setItem('simbu_highLevel', state.highestLevel.toString());
  }

  state.totalCoins += state.coins;
  localStorage.setItem('simbu_totalCoins', state.totalCoins.toString());
  
  return isNewHigh;
}

// ==========================================
// 3. SEEDING GRID SCENERY & ROAD SYSTEM
// ==========================================

function resetRoadBricks() {
  state.roadLines = [];
  const spacingCount = 18;
  for (let i = 0; i < spacingCount; i++) {
    state.roadLines.push({
      z: i / spacingCount,
      type: i % 2 === 0 ? 'brick' : 'gap'
    });
  }
}

function updateRoadEnvironment(deltaTime) {
  // Advance simulated horizontal curved paths
  state.gameTime += deltaTime;
  state.roadCurve = Math.sin(state.gameTime * 0.0006) * 1.5;

  // Move road bricks down screen
  state.roadLines.forEach(line => {
    line.z -= state.speed * (deltaTime / 1000);
    if (line.z < 0) {
      line.z += 1.0;
    }
  });

  // Sort them so background is drawn first
  state.roadLines.sort((a,b) => b.z - a.z);
}

// ==========================================
// 4. ENTITY SPAWNING ENGINE
// ==========================================

let spawnDistMarker = 0;

function resetEntities() {
  state.entities = [];
  spawnDistMarker = 0;
}

function spawnEntity(lane, type, extraY = 0) {
  // Height configurations for avoiding logs, branches
  let h = 0;
  if (type.startsWith('obstacle_branch')) h = 60; // blocks high, must slide
  if (type.startsWith('obstacle_pillar')) h = 180; // blocks lane completely
  if (type.startsWith('obstacle_boulder')) h = 100; // blocks lane completely
  
  state.entities.push({
    lane: lane,
    z: 0.0, // Start tiny at horizon
    type: type,
    height: h,
    collided: false,
    wiggleOffset: Math.random() * 100, // randomized rotation or float triggers
    extraY: extraY
  });
}

const obstacleTypes = [
  'obstacle_log',
  'obstacle_log',
  'obstacle_spikes',
  'obstacle_branch', // triggers branch obstacle
  'obstacle_fire',
  'obstacle_pillar', // tall lane blockers
  'obstacle_boulder'
];

const powerupTypes = [
  'powerup_shield',
  'powerup_magnet',
  'powerup_speed',
  'powerup_double'
];

function triggerProceduralPattern() {
  const patternSelect = Math.floor(Math.random() * 8);
  const coinLane = Math.floor(Math.random() * 3);
  
  if (patternSelect < 3) {
    // A linear sequence of 3 coins in a single random lane
    for (let c = 0; c < 3; c++) {
      setTimeout(() => {
        if (state.screen === 'playing') {
          spawnEntity(coinLane, 'coin', -c * 0.1);
        }
      }, c * 150);
    }
  } 
  else if (patternSelect === 3) {
    // Symmetrical columns (A block on Left and Right lanes. Player must stay Center!)
    const activeObs = obstacleTypes[Math.floor(Math.random() * obstacleTypes.length)];
    spawnEntity(0, activeObs);
    spawnEntity(2, activeObs);
    
    // Place a coin or gem in the center open lane
    setTimeout(() => {
      if (state.screen === 'playing') {
        spawnEntity(1, Math.random() < 0.2 ? 'gem' : 'coin');
      }
    }, 150);
  } 
  else if (patternSelect === 4) {
    // Alternate blocker (Center lane blocked, Left & Right open)
    const activeObs = obstacleTypes[Math.floor(Math.random() * obstacleTypes.length)];
    spawnEntity(1, activeObs);
    // Add gold coins in side lane
    spawnEntity(0, 'coin');
    spawnEntity(2, 'coin');
  } 
  else if (patternSelect === 5) {
    // Snake coin path curving Left -> Center -> Right
    spawnEntity(0, 'coin');
    setTimeout(() => {
      if (state.screen === 'playing') spawnEntity(1, 'coin');
    }, 150);
    setTimeout(() => {
      if (state.screen === 'playing') spawnEntity(2, 'coin');
    }, 300);
  }
  else if (patternSelect === 6) {
    // Random powerup spawn + standard obstacle
    const luckyLane = Math.floor(Math.random() * 3);
    const blockLane = (luckyLane + 1) % 3;
    const power = powerupTypes[Math.floor(Math.random() * powerupTypes.length)];
    const obs = obstacleTypes[Math.floor(Math.random() * 3)]; // simpler obstacles (logs, fire)
    
    spawnEntity(luckyLane, power);
    spawnEntity(blockLane, obs);
  }
  else {
    // Single lane obstacle + 1 rare gem
    const blockLane = Math.floor(Math.random() * 3);
    const obs = obstacleTypes[Math.floor(Math.random() * obstacleTypes.length)];
    spawnEntity(blockLane, obs);
    
    const gemLane = (blockLane + 1) % 3;
    spawnEntity(gemLane, Math.random() < 0.15 ? 'relic' : 'gem');
  }
}

function updateEntities(deltaTime) {
  // Spawn countdown meters
  spawnDistMarker += state.speed * (deltaTime / 1000) * 1000;
  // Trigger a pattern roughly every 1.5 seconds of distance run
  const spawnFrequency = state.powerups.speed > 0 ? 600 : 1200; 
  if (spawnDistMarker > spawnFrequency) {
    triggerProceduralPattern();
    spawnDistMarker = 0;
  }

  // Update entity depths
  // Under speed boost, entities travel down much quicker
  const multiplier = state.powerups.speed > 0 ? 2.5 : 1.0;
  const deltaZ = state.speed * (deltaTime / 1000) * multiplier;

  const playerZ = 0.95; // plane of the cat representation
  const halfLaneReach = 0.08; // width collision margin
  
  for (let i = state.entities.length - 1; i >= 0; i--) {
    const e = state.entities[i];
    e.z += deltaZ;

    // MAGNET POWER-UP LOGIC
    // Bring coins towards cat if magnet is active
    if (state.powerups.magnet > 0 && (e.type === 'coin' || e.type === 'gem' || e.type === 'relic')) {
      if (e.z > 0.4 && e.z < 1.0) {
        // Pull lane towards player lane slowly
        if (e.lane !== state.player.lane) {
          if (Math.abs(e.z - playerZ) < 0.4) {
            e.lane = state.player.lane;
          }
        }
      }
    }

    // Checking Collisions (when z is in the trigger envelope around the cat)
    if (!e.collided && e.z >= 0.88 && e.z <= 1.05) {
      if (e.lane === state.player.lane) {
        handlePlayerCollision(e);
      }
    }

    // Clean up entities that have run past the screen bottom
    if (e.z > 1.2) {
      state.entities.splice(i, 1);
    }
  }
}

function handlePlayerCollision(entity) {
  entity.collided = true;
  const type = entity.type;

  // 1. COINS and GEMS collections
  if (type === 'coin' || type === 'gem' || type === 'relic') {
    let baseGain = 1;
    let coinsGain = 1;
    if (type === 'gem') baseGain = 5;
    if (type === 'relic') baseGain = 15;
    
    // Apply score multiplier
    const ptsMultiplier = state.powerups.double > 0 ? 2 : 1;
    
    state.score += baseGain * 10 * ptsMultiplier;
    
    if (type === 'coin') {
      state.coins += coinsGain * ptsMultiplier;
    } else if (type === 'relic') {
      state.coins += 5 * ptsMultiplier;
    }

    // Trigger shiny particles
    const sparksColor = type === 'coin' ? '#ffd700' : (type === 'gem' ? '#10b981' : '#ec4899');
    spawn3DPointBurst(entity.lane, entity.z, sparksColor, 8);
    
    audio.playCoin();
    
    // Update visuals
    state.player.happyTimer = 400; // smile briefly
    updateHUDStats();
    
    // Remove immediately
    const idx = state.entities.indexOf(entity);
    if (idx > -1) state.entities.splice(idx, 1);
    return;
  }

  // 2. POWER-UP collections
  if (type.startsWith('powerup_')) {
    const pType = type.split('_')[1];
    state.powerups[pType] = 8000; // 8 seconds active
    audio.playLevelUp(); // powerup chime
    
    // Explosion sparks
    spawn3DPointBurst(entity.lane, entity.z, '#a855f7', 12);
    
    // Double Points and Speed boost trigger distinct trails
    updateHUDStats();
    
    const idx = state.entities.indexOf(entity);
    if (idx > -1) state.entities.splice(idx, 1);
    return;
  }

  // 3. OBSTACLES (FATAL LOGIC)
  if (type.startsWith('obstacle_')) {
    // If player is currently shielding or in speed boost, crash is ignored/negated!
    if (state.powerups.speed > 0 || state.player.invincibleTimer > 0) {
      entity.collided = true;
      return;
    }

    // Check custom avoidance mechanics
    let avoided = false;
    
    if (type === 'obstacle_log' || type === 'obstacle_spikes' || type === 'obstacle_fire') {
      // Must jump (be high enough above the lane floor)
      if (state.player.yOffset > 15) {
        avoided = true;
      }
    } 
    else if (type === 'obstacle_branch') {
      // Must slide (cat must tuck tail and squish flat)
      if (state.player.isSliding) {
        avoided = true;
      }
    }

    if (avoided) {
      // Satisfying micro score boost for narrow dodge!
      state.score += 20;
      spawn3DPointBurst(entity.lane, entity.z, '#60a5fa', 4);
      updateHUDStats();
      return;
    }

    // CRASH INFLICTS INJURY
    if (state.powerups.shield > 0) {
      // Shield absorbs damage!
      state.powerups.shield = 0;
      state.player.invincibleTimer = 1500; // 1.5 seconds invincibility
      audio.playShieldBreak();
      spawn3DPointBurst(state.player.lane, 0.95, '#06b6d4', 25); // huge glass shatter effect
      state.screenShake = 15;
    } else {
      // Deduct one precious life
      state.player.lives--;
      state.player.angryTimer = 600; // dizzy expression
      state.player.invincibleTimer = 2000; // 2 seconds flash invincibility
      state.screenShake = 24;
      audio.playDamage();
      
      updateHUDStats();
      spawn3DPointBurst(state.player.lane, 0.95, '#ef4444', 15);

      if (state.player.lives <= 0) {
        triggerGameOver();
      }
    }
  }
}

// ==========================================
// 5. PARTICLE & VISUAL EFFECT GENERATORS
// ==========================================

function spawnParticle(p) {
  state.particles.push(p);
}

function spawn3DPointBurst(lane, worldZ, color, count) {
  // Projects a burst in lane 3D depth towards outer vectors
  for (let s = 0; s < count; s++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.5 + Math.random() * 3.5;
    spawnParticle({
      x: 0, // calculated absolute coords on tick
      y: 0,
      lane: lane,
      z: worldZ,
      dx: Math.cos(angle) * speed,
      dy: Math.sin(angle) * speed - 1.0, // bias slightly upwards
      size: 4 + Math.random() * 5,
      color: color,
      life: 1.0,
      decay: 0.02 + Math.random() * 0.04
    });
  }
}

// Embers & atmospheric sparks triggered on level change
function triggerThemeAtmosphere() {
  const env = ENVIRONMENTS[state.level - 1];
  if (env.name === "Crystal Cave") {
    // Shimmering blue gems drifting
    if (Math.random() < 0.15) {
      spawnParticle({
        x: Math.random() * VIRTUAL_WIDTH,
        y: HORIZON_Y + Math.random() * 400,
        dx: (Math.random() - 0.5) * 0.3,
        dy: -0.2 - Math.random() * 0.5,
        size: 2 + Math.random() * 3,
        color: '#06b6d4',
        life: 1.0,
        decay: 0.005
      });
    }
  } 
  else if (env.name === "Lava Temple") {
    // Red glowing sparks floating from bottom
    if (Math.random() < 0.25) {
      spawnParticle({
        x: Math.random() * VIRTUAL_WIDTH,
        y: VIRTUAL_HEIGHT - Math.random() * 150,
        dx: (Math.random() - 0.5) * 0.8,
        dy: -1.5 - Math.random() * 2.0,
        size: 2 + Math.random() * 4,
        color: Math.random() < 0.6 ? '#ef4444' : '#f97316',
        life: 1.0,
        decay: 0.015
      });
    }
  }
  else if (env.name === "Sky Temple") {
    // Soft wispy golden dust
    if (Math.random() < 0.08) {
      spawnParticle({
        x: Math.random() * VIRTUAL_WIDTH,
        y: Math.random() * VIRTUAL_HEIGHT,
        dx: 0.4 + Math.random() * 0.8,
        dy: 0.1,
        size: 4 + Math.random() * 8,
        color: 'rgba(255, 255, 255, 0.25)',
        life: 1.0,
        decay: 0.008
      });
    }
  }
}

function updateParticles(deltaTime) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= p.decay;
    
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }

    if (p.lane !== undefined) {
      // 3D projected movement
      p.z += state.speed * (deltaTime / 1000) * 0.8;
      const z_proj = Math.pow(p.z, 2);
      const curve = Math.sin(state.gameTime * 0.0006) * 1.5;
      const pathDiff = Math.sin(p.z * Math.PI) * curve * 25;

      const px = VIRTUAL_WIDTH / 2 + (LANE_X_BOTTOM[p.lane] - VIRTUAL_WIDTH / 2) * z_proj + pathDiff;
      const py = HORIZON_Y + (CAMERA_Y - HORIZON_Y) * z_proj;

      // Update offsets on projected point
      p.x = px + p.dx * p.life * 40;
      p.y = py + p.dy * p.life * 40;
    } else {
      // Absolute screen space movement
      p.x += p.dx;
      p.y += p.dy;
    }
  }
}

// ==========================================
// 6. DYNAMIC PROCEDURAL RENDERING
// ==========================================

function drawSky(ctx, env) {
  const gradient = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
  gradient.addColorStop(0, env.skyGradient[0]);
  gradient.addColorStop(0.6, env.skyGradient[1]);
  gradient.addColorStop(1, env.skyGradient[2]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIRTUAL_WIDTH, HORIZON_Y);

  // Render distant silhouettes based on levels
  if (env.name === "Jungle Temple") {
    ctx.fillStyle = "rgba(1, 40, 20, 0.4)";
    // Canopy hills
    ctx.beginPath();
    ctx.arc(80, HORIZON_Y, 70, Math.PI, 0);
    ctx.arc(220, HORIZON_Y, 90, Math.PI, 0);
    ctx.arc(430, HORIZON_Y, 110, Math.PI, 0);
    ctx.fill();
  } 
  else if (env.name === "Crystal Cave") {
    // Sharp stalactites
    ctx.fillStyle = "rgba(40, 10, 80, 0.3)";
    ctx.beginPath();
    for (let c = 0; c < VIRTUAL_WIDTH; c += 40) {
      ctx.moveTo(c, 0);
      ctx.lineTo(c + 20, 80 + Math.sin(c) * 30);
      ctx.lineTo(c + 40, 0);
    }
    ctx.fill();
  }
  else if (env.name === "Lava Temple") {
    // volcanic cracks glowing
    ctx.fillStyle = "rgba(70, 10, 10, 0.4)";
    ctx.beginPath();
    ctx.moveTo(0, HORIZON_Y);
    ctx.lineTo(100, HORIZON_Y - 40);
    ctx.lineTo(180, HORIZON_Y - 10);
    ctx.lineTo(290, HORIZON_Y - 60);
    ctx.lineTo(380, HORIZON_Y - 20);
    ctx.lineTo(540, HORIZON_Y - 50);
    ctx.lineTo(540, HORIZON_Y);
    ctx.fill();
  }
  else if (env.name === "Forgotten City") {
    // Ancient towers
    ctx.fillStyle = "rgba(20, 30, 80, 0.4)";
    ctx.fillRect(60, HORIZON_Y - 100, 40, 100);
    ctx.fillRect(400, HORIZON_Y - 140, 50, 140);
    ctx.beginPath();
    ctx.moveTo(60, HORIZON_Y - 100);
    ctx.lineTo(80, HORIZON_Y - 130);
    ctx.lineTo(100, HORIZON_Y - 100);
    ctx.moveTo(400, HORIZON_Y - 140);
    ctx.lineTo(425, HORIZON_Y - 180);
    ctx.lineTo(450, HORIZON_Y - 140);
    ctx.fill();
  }
  else if (env.name === "Sky Temple") {
    // Floating clouds in the sky
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    const shift = (state.gameTime * 0.015) % (VIRTUAL_WIDTH + 100);
    ctx.beginPath();
    ctx.arc(shift - 50, 100, 30, 0, Math.PI * 2);
    ctx.arc(shift - 25, 100, 40, 0, Math.PI * 2);
    ctx.arc(shift, 100, 30, 0, Math.PI * 2);
    ctx.fill();
    
    // Cloud 2
    const shift2 = ((state.gameTime * 0.008) + 250) % (VIRTUAL_WIDTH + 150);
    ctx.beginPath();
    ctx.arc(shift2 - 50, 180, 20, 0, Math.PI * 2);
    ctx.arc(shift2 - 35, 180, 25, 0, Math.PI * 2);
    ctx.arc(shift2, 180, 20, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBackgroundRoad(ctx, env) {
  // Road trapezoid (Perspective)
  const leftXBottom = (VIRTUAL_WIDTH - SPAN_BOTTOM) / 2;
  const rightXBottom = leftXBottom + SPAN_BOTTOM;

  ctx.save();
  
  // Outer margins/scenery background floor
  ctx.fillStyle = env.bgAssetColor;
  ctx.fillRect(0, HORIZON_Y, VIRTUAL_WIDTH, VIRTUAL_HEIGHT - HORIZON_Y);

  // Main temple pathway surface (curved perspective interpolation)
  ctx.fillStyle = env.pathColor;
  ctx.beginPath();
  ctx.moveTo(VIRTUAL_WIDTH / 2 - 10, HORIZON_Y);
  ctx.lineTo(VIRTUAL_WIDTH / 2 + 10, HORIZON_Y);
  
  // Curve-bent path borders
  const segments = 20;
  for (let s = 1; s <= segments; s++) {
    const t = s / segments;
    const t_proj = Math.pow(t, 2);
    
    const curveDiff = Math.sin(t * Math.PI) * state.roadCurve * 25;
    
    const w = 20 + (SPAN_BOTTOM - 20) * t_proj;
    const x = VIRTUAL_WIDTH / 2 + curveDiff;
    const y = HORIZON_Y + (CAMERA_Y - HORIZON_Y) * t_proj;
    
    ctx.lineTo(x + w / 2, y);
  }
  
  for (let s = segments; s >= 1; s--) {
    const t = s / segments;
    const t_proj = Math.pow(t, 2);
    
    const curveDiff = Math.sin(t * Math.PI) * state.roadCurve * 25;
    
    const w = 20 + (SPAN_BOTTOM - 20) * t_proj;
    const x = VIRTUAL_WIDTH / 2 + curveDiff;
    const y = HORIZON_Y + (CAMERA_Y - HORIZON_Y) * t_proj;
    
    ctx.lineTo(x - w / 2, y);
  }
  ctx.closePath();
  ctx.fill();

  // Draw Lane Dividing Lines
  ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
  ctx.setLineDash([5, 10]);
  
  // Left separator
  ctx.beginPath();
  ctx.moveTo(VIRTUAL_WIDTH / 2 - 3, HORIZON_Y);
  for (let s = 1; s <= segments; s++) {
    const t = s / segments;
    const t_proj = Math.pow(t, 2);
    const curveDiff = Math.sin(t * Math.PI) * state.roadCurve * 25;
    const xl = VIRTUAL_WIDTH / 2 + (180 - VIRTUAL_WIDTH / 2) * t_proj + curveDiff;
    const yl = HORIZON_Y + (CAMERA_Y - HORIZON_Y) * t_proj;
    ctx.lineTo(xl, yl);
  }
  ctx.stroke();

  // Right separator
  ctx.beginPath();
  ctx.moveTo(VIRTUAL_WIDTH / 2 + 3, HORIZON_Y);
  for (let s = 1; s <= segments; s++) {
    const t = s / segments;
    const t_proj = Math.pow(t, 2);
    const curveDiff = Math.sin(t * Math.PI) * state.roadCurve * 25;
    const xr = VIRTUAL_WIDTH / 2 + (360 - VIRTUAL_WIDTH / 2) * t_proj + curveDiff;
    const yr = HORIZON_Y + (CAMERA_Y - HORIZON_Y) * t_proj;
    ctx.lineTo(xr, yr);
  }
  ctx.stroke();
  ctx.restore();

  // Transverse brick lines traveling down
  ctx.strokeStyle = env.edgeColor;
  ctx.lineWidth = 2.5;
  state.roadLines.forEach(line => {
    const z_proj = Math.pow(line.z, 2);
    const pathCurveDiff = Math.sin(line.z * Math.PI) * state.roadCurve * 25;
    const w = 20 + (SPAN_BOTTOM - 20) * z_proj;
    const cy = HORIZON_Y + (CAMERA_Y - HORIZON_Y) * z_proj;
    const cx = VIRTUAL_WIDTH / 2 + pathCurveDiff;

    ctx.beginPath();
    ctx.moveTo(cx - w / 2, cy);
    ctx.lineTo(cx + w / 2, cy);
    ctx.stroke();
  });
}

// Helper to project 3D assets to screen canvas space
function getProjectedCoordinates(lane, z) {
  const z_proj = Math.pow(z, 2);
  const roadCurveDiff = Math.sin(z * Math.PI) * state.roadCurve * 25;
  
  const bottomLaneX = LANE_X_BOTTOM[lane];
  const px = VIRTUAL_WIDTH / 2 + (bottomLaneX - VIRTUAL_WIDTH / 2) * z_proj + roadCurveDiff;
  const py = HORIZON_Y + (CAMERA_Y - HORIZON_Y) * z_proj;
  const scale = z_proj;

  return { x: px, y: py, scale: scale };
}

// Drawing game actors (Coins & Obstacles)
function drawEntities(ctx) {
  // Sort from back to front of perspective depth so scaling overlaps naturally
  state.entities.sort((a,b) => a.z - b.z);

  state.entities.forEach(e => {
    const coords = getProjectedCoordinates(e.lane, e.z + e.extraY);
    if (e.z + e.extraY < 0.05 || e.z + e.extraY > 1.15) return; // clip near boundaries

    const drawnSize = 50 * coords.scale * 1.4;
    ctx.save();
    ctx.translate(coords.x, coords.y);

    if (e.type === 'coin') {
      // Spinning fish coin
      const spin = Math.sin(state.gameTime * 0.01 + e.wiggleOffset);
      ctx.scale(spin, 1.0);
      
      // Outer fish shape
      ctx.fillStyle = "#ffd700";
      ctx.strokeStyle = "#e0a500";
      ctx.lineWidth = 2;
      ctx.beginPath();
      // Fish design body
      ctx.ellipse(0, 0, drawnSize/2, drawnSize/3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Fish Tail
      ctx.beginPath();
      ctx.moveTo(drawnSize/2 - 2, 0);
      ctx.lineTo(drawnSize/2 + drawnSize/3, -drawnSize/4);
      ctx.lineTo(drawnSize/2 + drawnSize/3, drawnSize/4);
      ctx.closePath();
      ctx.fillStyle = "#ffaa00";
      ctx.fill();
      ctx.stroke();

      // Eye
      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.arc(-drawnSize/4, -drawnSize/16, drawnSize/12, 0, Math.PI*2);
      ctx.fill();
    } 
    else if (e.type === 'gem') {
      // Sparkling diamond gem
      ctx.rotate(state.gameTime * 0.002);
      ctx.fillStyle = "#10b981"; // Emerald
      ctx.strokeStyle = "#047857";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -drawnSize/2);
      ctx.lineTo(drawnSize/2, 0);
      ctx.lineTo(0, drawnSize/2);
      ctx.lineTo(-drawnSize/2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      
      // inner crystal highlights
      ctx.fillStyle = "#a7f3d0";
      ctx.beginPath();
      ctx.moveTo(0, -drawnSize/2 + 3);
      ctx.lineTo(drawnSize/2 - 3, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
    }
    else if (e.type === 'relic') {
      // Royal crown relic
      ctx.fillStyle = "#f43f5e"; // Pink Ruby
      ctx.strokeStyle = "#9d174d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, drawnSize/2, 0, Math.PI*2);
      ctx.fill();
      ctx.stroke();
      
      ctx.fillStyle = "#ffd700"; // Golden emblem inside
      ctx.beginPath();
      ctx.moveTo(-drawnSize/4, drawnSize/6);
      ctx.lineTo(-drawnSize/4, -drawnSize/6);
      ctx.lineTo(0, 0);
      ctx.lineTo(drawnSize/4, -drawnSize/6);
      ctx.lineTo(drawnSize/4, drawnSize/6);
      ctx.closePath();
      ctx.fill();
    }
    else if (e.type.startsWith('powerup_')) {
      // Floating capsule bubble
      const pulse = 1.0 + Math.sin(state.gameTime * 0.005) * 0.1;
      ctx.scale(pulse, pulse);

      // Sphere base
      ctx.fillStyle = "rgba(168, 85, 247, 0.4)"; // translucent purple
      ctx.strokeStyle = "#a855f7";
      ctx.lineWidth = 2;
      ctx.shadowColor = "#a855f7";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 0, drawnSize/2, 0, Math.PI*2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Symbol
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${Math.floor(drawnSize * 0.55)}px Arial`;
      let symbol = "🛡️";
      if (e.type.includes('magnet')) symbol = "🧲";
      if (e.type.includes('speed')) symbol = "⚡";
      if (e.type.includes('double')) symbol = "⭐";
      ctx.fillText(symbol, 0, 0);
    }
    // 4. OBSTACLES GRAPHICS
    else if (e.type === 'obstacle_log') {
      // Log lying on Lane path
      ctx.fillStyle = "#78350f";
      ctx.strokeStyle = "#451a03";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-drawnSize * 0.9, -drawnSize * 0.25, drawnSize * 1.8, drawnSize * 0.5, 6);
      ctx.fill();
      ctx.stroke();
      
      // Cut swirl rings at edge values
      ctx.fillStyle = "#b45309";
      ctx.beginPath();
      ctx.ellipse(-drawnSize*0.9, 0, drawnSize*0.12, drawnSize*0.25, 0, 0, Math.PI*2);
      ctx.ellipse(drawnSize*0.9, 0, drawnSize*0.12, drawnSize*0.25, 0, 0, Math.PI*2);
      ctx.fill();
      ctx.stroke();
    }
    else if (e.type === 'obstacle_spikes') {
      // Wood support with metal iron spikes
      ctx.fillStyle = "#4b5563";
      ctx.strokeStyle = "#1f2937";
      ctx.lineWidth = 1.5;
      
      ctx.beginPath();
      // Draw 3 triangular spikes
      const w = drawnSize * 1.4;
      ctx.moveTo(-w/2, 0);
      ctx.lineTo(-w/3, -drawnSize * 0.7);
      ctx.lineTo(-w/6, 0);
      ctx.lineTo(0, -drawnSize * 0.7);
      ctx.lineTo(w/6, 0);
      ctx.lineTo(w/3, -drawnSize * 0.7);
      ctx.lineTo(w/2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      
      // wood board base
      ctx.fillStyle = "#7c2d12";
      ctx.fillRect(-w/2, 0, w, 12 * coords.scale);
    }
    else if (e.type === 'obstacle_branch') {
      // Suspended tree logs (Low branches, must slide)
      ctx.strokeStyle = "#7c2d12";
      ctx.lineWidth = 4 * coords.scale;
      
      // Draw hanger line from top bounding areas
      ctx.beginPath();
      ctx.moveTo(0, -drawnSize * 1.25);
      ctx.lineTo(0, -drawnSize * 0.4);
      ctx.stroke();

      // Horizontal thick branch warning leaves
      ctx.fillStyle = "#3f1b0a";
      ctx.fillRect(-drawnSize * 0.9, -drawnSize * 0.45, drawnSize * 1.8, drawnSize * 0.25);

      ctx.fillStyle = "#166534"; // Vines leaves
      ctx.beginPath();
      ctx.arc(-drawnSize*0.5, -drawnSize*0.35, drawnSize*0.2, 0, Math.PI*2);
      ctx.arc(drawnSize*0.5, -drawnSize*0.35, drawnSize*0.2, 0, Math.PI*2);
      ctx.fill();
    }
    else if (e.type === 'obstacle_fire') {
      // Exploding lava pit / bonfire
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.ellipse(0, 0, drawnSize * 0.8, drawnSize * 0.3, 0, 0, Math.PI*2);
      ctx.fill();

      // Fiery licking flames
      const flameHeight = drawnSize * 0.7 * (1.0 + Math.sin(state.gameTime*0.02 + e.wiggleOffset)*0.25);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.moveTo(-drawnSize * 0.6, 0);
      ctx.quadraticCurveTo(-drawnSize * 0.3, -flameHeight, -drawnSize * 0.25, -flameHeight * 0.4);
      ctx.quadraticCurveTo(0, -flameHeight * 1.1, drawnSize * 0.15, -flameHeight * 0.5);
      ctx.quadraticCurveTo(drawnSize * 0.4, -flameHeight, drawnSize * 0.6, 0);
      ctx.closePath();
      ctx.fill();

      // Charcoal log base
      ctx.fillStyle = "#262626";
      ctx.fillRect(-drawnSize*0.5, 0, drawnSize, 6);
    }
    else if (e.type === 'obstacle_pillar') {
      // Heavy tall broken column
      ctx.fillStyle = "#94a3b8"; // Light Gray
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 2.5;

      // Draw standard pillar body (Height must match bounding check)
      const ph = drawnSize * 2.2;
      ctx.beginPath();
      ctx.rect(-drawnSize * 0.45, -ph, drawnSize * 0.9, ph);
      ctx.fill();
      ctx.stroke();

      // Top capital detail
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(-drawnSize * 0.55, -ph, drawnSize * 1.1, drawnSize * 0.25);
      // Base detail
      ctx.fillRect(-drawnSize * 0.55, -drawnSize * 0.15, drawnSize * 1.1, drawnSize * 0.15);
    }
    else if (e.type === 'obstacle_boulder') {
      // Massive granite boulder rolling
      ctx.rotate(state.gameTime * 0.003 + e.wiggleOffset);
      ctx.fillStyle = "#64748b";
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 3;
      
      ctx.beginPath();
      const r = drawnSize * 1.1;
      ctx.arc(0, 0, r, 0, Math.PI*2);
      ctx.fill();
      ctx.stroke();

      // Draw boulder cracks
      ctx.strokeStyle = "#334155";
      ctx.beginPath();
      ctx.moveTo(-r*0.6, -r*0.2);
      ctx.lineTo(r*0.1, r*0.3);
      ctx.lineTo(r*0.5, -r*0.4);
      ctx.stroke();
    }
    ctx.restore();
  });
}

// ==========================================
// 7. HIGH-FIDELITY PROCEDURAL CAT PROCEDURES
// ==========================================

function drawCatCharacter(ctx, x, y, size, stateChar, animTime, activePowerups, isDizzyAnimScreen) {
  ctx.save();
  ctx.translate(x, y);

  // States adjustments: Jumping heights, sliding squishing
  let catYOffset = 0;
  let scaleX = 1.0;
  let scaleY = 1.0;
  let angle = 0;

  // Blinking cycle timer
  const blinkCycle = Math.floor(animTime * 0.0015) % 4 === 0;

  if (stateChar === 'jumping') {
    // Leap forward stretching bounds
    scaleX = 0.9;
    scaleY = 1.15;
  }
  else if (stateChar === 'sliding') {
    // Squeezed flat sliding mechanics
    scaleX = 1.4;
    scaleY = 0.555;
  }
  else if (stateChar === 'dizzy') {
    // Tilted tumbling on hit
    angle = Math.sin(animTime * 0.012) * 0.15;
  }
  else if (stateChar === 'victory') {
    // Stand waving up
    scaleX = 1.0 + Math.sin(animTime * 0.02) * 0.05;
    scaleY = 1.0 + Math.cos(animTime * 0.02) * 0.05;
    // float slightly up
    catYOffset = Math.sin(animTime * 0.015) * 8;
  }
  else {
    // Normal running bobbing
    catYOffset = Math.sin(animTime * 0.02) * 4;
  }

  ctx.translate(0, catYOffset);
  ctx.scale(scaleX, scaleY);
  ctx.rotate(angle);

  // Colors config
  const furOrange = "#ff8c00";
  const stripedDark = "#cf5500";
  const chestWhite = "#ffffff";
  const nosePink = "#ff94b8";

  // 1. Draw Tail (Behind body)
  ctx.save();
  // Rotate tail based on run cycle
  ctx.translate(0, size * 0.25);
  let tailRotate = Math.sin(animTime * 0.01) * 0.35;
  if (stateChar === 'victory') tailRotate = Math.sin(animTime * 0.035) * 0.8 - 0.2;
  if (stateChar === 'sliding') tailRotate = 0.8; // trailing flat tail
  ctx.rotate(tailRotate);

  // tail curves
  ctx.fillStyle = furOrange;
  ctx.strokeStyle = stripedDark;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-size*0.5, -size*0.25, -size*0.6, -size*0.9, -size*0.2, -size*1.15);
  ctx.bezierCurveTo(-size*0.4, -size*0.8, -size*0.35, -size*0.3, 0, 0);
  ctx.fill();
  ctx.stroke();

  // Dark orange tail tip
  ctx.fillStyle = stripedDark;
  ctx.beginPath();
  ctx.arc(-size*0.2, -size*1.15, size*0.14, 0, Math.PI*2);
  ctx.fill();
  ctx.restore();

  // 2. Draw Legs (alternate running steps)
  ctx.fillStyle = furOrange;
  ctx.strokeStyle = stripedDark;
  ctx.lineWidth = 1.5;

  const runStep = Math.sin(animTime * 0.03);
  const leftLegBack = runStep > 0;
  
  if (stateChar === 'running') {
    // Back left paw
    ctx.fillRect(-size * 0.28, size * 0.35 + (leftLegBack ? -4 : 4), size * 0.12, size * 0.25);
    ctx.fillStyle = chestWhite;
    ctx.fillRect(-size * 0.28, size * 0.55 + (leftLegBack ? -4 : 4), size * 0.12, size * 0.08); // white socks

    // Back right paw
    ctx.fillStyle = furOrange;
    ctx.fillRect(size * 0.16, size * 0.35 + (leftLegBack ? 4 : -4), size * 0.12, size * 0.25);
    ctx.fillStyle = chestWhite;
    ctx.fillRect(size * 0.16, size * 0.55 + (leftLegBack ? 4 : -4), size * 0.12, size * 0.08);
  } 
  else if (stateChar === 'jumping') {
    // Stretched out forward paws
    ctx.fillRect(-size * 0.35, size * 0.15, size * 0.12, size * 0.4);
    ctx.fillRect(size * 0.23, size * 0.15, size * 0.12, size * 0.4);
  }
  else if (stateChar === 'sliding' || isDizzyAnimScreen) {
    // Tucked paws
    ctx.beginPath();
    ctx.arc(-size*0.25, size*0.3, size*0.12, 0, Math.PI*2);
    ctx.arc(size*0.25, size*0.3, size*0.12, 0, Math.PI*2);
    ctx.fill();
  }
  else if (stateChar === 'victory') {
    // Sitting / standing happily on bottom paws
    ctx.beginPath();
    ctx.ellipse(-size*0.25, size*0.4, size*0.12, size*0.15, 0, 0, Math.PI*2);
    ctx.ellipse(size*0.25, size*0.4, size*0.12, size*0.15, 0, 0, Math.PI*2);
    ctx.fill();
    ctx.fillStyle = chestWhite;
    ctx.beginPath();
    ctx.arc(-size*0.25, size*0.48, size*0.10, 0, Math.PI*2);
    ctx.arc(size*0.25, size*0.48, size*0.10, 0, Math.PI*2);
    ctx.fill();
  }

  // 3. Body (Chubby orange pear)
  ctx.fillStyle = furOrange;
  ctx.beginPath();
  ctx.ellipse(0, size * 0.1, size * 0.36, size * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // White chest fur overlay
  ctx.fillStyle = chestWhite;
  ctx.beginPath();
  ctx.ellipse(0, size * 0.12, size * 0.22, size * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();

  // 4. Front running paws
  ctx.fillStyle = furOrange;
  if (stateChar === 'running') {
    ctx.fillRect(-size * 0.2, size * 0.2 + (leftLegBack ? 4 : -4), size * 0.1, size * 0.25);
    ctx.fillStyle = chestWhite;
    ctx.fillRect(-size * 0.2, size * 0.4 + (leftLegBack ? 4 : -4), size * 0.1, size * 0.05);

    ctx.fillStyle = furOrange;
    ctx.fillRect(size * 0.1, size * 0.2 + (leftLegBack ? -4 : 4), size * 0.1, size * 0.25);
    ctx.fillStyle = chestWhite;
    ctx.fillRect(size * 0.1, size * 0.4 + (leftLegBack ? -4 : 4), size * 0.1, size * 0.05);
  }
  else if (stateChar === 'victory') {
    // Raise paws waving in the air!
    ctx.save();
    ctx.translate(-size*0.25, -size*0.1);
    ctx.rotate(-1.8 + Math.cos(animTime*0.03)*0.5);
    ctx.fillStyle = furOrange;
    ctx.fillRect(0, 0, size*0.13, size*0.35);
    ctx.fillStyle = chestWhite;
    ctx.fillRect(0, size*0.30, size*0.13, size*0.06);
    ctx.restore();

    ctx.save();
    ctx.translate(size*0.25, -size*0.1);
    ctx.rotate(1.8 - Math.sin(animTime*0.03)*0.5);
    ctx.fillStyle = furOrange;
    ctx.fillRect(-size*0.13, 0, size*0.13, size*0.35);
    ctx.fillStyle = chestWhite;
    ctx.fillRect(-size*0.13, size*0.30, size*0.13, size*0.06);
    ctx.restore();
  }

  // Body Stripes
  ctx.strokeStyle = stripedDark;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  // Left stripes
  ctx.moveTo(-size * 0.32, size * 0.05);
  ctx.lineTo(-size * 0.18, size * 0.05);
  ctx.moveTo(-size * 0.34, size * 0.15);
  ctx.lineTo(-size * 0.21, size * 0.15);
  // Right stripes
  ctx.moveTo(size * 0.32, size * 0.05);
  ctx.lineTo(size * 0.18, size * 0.05);
  ctx.moveTo(size * 0.34, size * 0.15);
  ctx.lineTo(size * 0.21, size * 0.15);
  ctx.stroke();

  // 5. Head (Wide rounded cat face)
  ctx.fillStyle = furOrange;
  ctx.strokeStyle = stripedDark;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, -size * 0.22, size * 0.42, size * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cheek Stripes
  ctx.strokeStyle = stripedDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-size*0.4, -size*0.2); ctx.lineTo(-size*0.3, -size*0.2);
  ctx.moveTo(-size*0.38, -size*0.14); ctx.lineTo(-size*0.28, -size*0.14);
  ctx.moveTo(size*0.4, -size*0.2); ctx.lineTo(size*0.3, -size*0.2);
  ctx.moveTo(size*0.38, -size*0.14); ctx.lineTo(size*0.28, -size*0.14);
  ctx.stroke();

  // 6. Draw Ears (Triangles with inner pink lobes)
  ctx.save();
  // Left ear
  ctx.translate(-size * 0.26, -size * 0.44);
  const leftEarRotation = stateChar === 'jumping' ? -0.2 : -0.15;
  ctx.rotate(leftEarRotation);
  ctx.fillStyle = furOrange;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.15);
  ctx.quadraticCurveTo(-size * 0.18, -size * 0.1, -size * 0.16, -size * 0.16);
  ctx.quadraticCurveTo(-size * 0.05, -size * 0.1, size * 0.1, size * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  
  // Left inner pink ear
  ctx.fillStyle = nosePink;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.12);
  ctx.quadraticCurveTo(-size * 0.12, -size * 0.05, -size * 0.1, -size * 0.08);
  ctx.quadraticCurveTo(-size * 0.04, -size * 0.05, size * 0.06, size * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.save();
  // Right ear
  ctx.translate(size * 0.26, -size * 0.44);
  const rightEarRotation = stateChar === 'jumping' ? 0.2 : 0.15;
  ctx.rotate(rightEarRotation);
  ctx.fillStyle = furOrange;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.15);
  ctx.quadraticCurveTo(size * 0.18, -size * 0.1, size * 0.16, -size * 0.16);
  ctx.quadraticCurveTo(size * 0.05, -size * 0.1, -size * 0.1, size * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Right inner pink ear
  ctx.fillStyle = nosePink;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.12);
  ctx.quadraticCurveTo(size * 0.12, -size * 0.05, size * 0.1, -size * 0.08);
  ctx.quadraticCurveTo(size * 0.04, -size * 0.05, -size * 0.06, size * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 7. Facial Features (Sparkly anime eyes, cute nose)
  ctx.fillStyle = "#000000";

  if (stateChar === 'dizzy') {
    // Dizzy X eyes on damage state
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Left eye X
    ctx.moveTo(-size * 0.24, -size * 0.26); ctx.lineTo(-size * 0.12, -size * 0.16);
    ctx.moveTo(-size * 0.12, -size * 0.26); ctx.lineTo(-size * 0.24, -size * 0.16);
    // Right eye X
    ctx.moveTo(size * 0.12, -size * 0.26); ctx.lineTo(size * 0.24, -size * 0.16);
    ctx.moveTo(size * 0.24, -size * 0.26); ctx.lineTo(size * 0.12, -size * 0.16);
    ctx.stroke();
  } 
  else if (stateChar === 'victory' && Math.floor(animTime * 0.005) % 2 === 0) {
    // Wink happy eye rotation
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    // Left curved happy arc
    ctx.arc(-size * 0.18, -size * 0.2, size * 0.06, Math.PI, 0, false);
    // Right wink arc
    ctx.moveTo(size * 0.12, -size * 0.2);
    ctx.lineTo(size * 0.24, -size * 0.2);
    ctx.stroke();

    // Small happy mouth
    ctx.strokeStyle = "#000055";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(-size*0.05, -size*0.14, size*0.05, 0, Math.PI);
    ctx.arc(size*0.05, -size*0.14, size*0.05, 0, Math.PI);
    ctx.stroke();
  }
  else {
    // Standard cute sparkly black eyes
    const eyeR = size * 0.082;
    if (blinkCycle) {
      // Blinking closed eye line
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-size*0.26, -size*0.21);
      ctx.lineTo(-size*0.10, -size*0.21);
      ctx.moveTo(size*0.10, -size*0.21);
      ctx.lineTo(size*0.26, -size*0.21);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(-size * 0.18, -size * 0.2, eyeR, 0, Math.PI * 2);
      ctx.arc(size * 0.18, -size * 0.2, eyeR, 0, Math.PI * 2);
      ctx.fill();
      
      // Sparkling anime highlights inside pupil
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(-size * 0.18 - 2, -size * 0.2 - 2, eyeR * 0.45, 0, Math.PI * 2);
      ctx.arc(size * 0.18 - 2, -size * 0.2 - 2, eyeR * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Nose (Tiny pink heart triangle)
  ctx.fillStyle = nosePink;
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.15);
  ctx.lineTo(-4, -size * 0.17);
  ctx.lineTo(4, -size * 0.17);
  ctx.closePath();
  ctx.fill();

  // Smiling cat mouth curve
  ctx.strokeStyle = stripedDark;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(-size * 0.045, -size * 0.14, size * 0.045, 0, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(size * 0.045, -size * 0.14, size * 0.045, 0, Math.PI);
  ctx.stroke();

  // 8. POWERUP SHIELDS / VELOCITY TAIL EFFECTS
  if (activePowerups && activePowerups.shield > 0) {
    // Glowing cyan bubble boundary
    ctx.save();
    ctx.strokeStyle = "rgba(6, 182, 212, 0.7)";
    ctx.lineWidth = 4;
    ctx.shadowColor = "rgba(6, 182, 212, 0.9)";
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(0, 0, size * 1.3, 0, Math.PI*2);
    ctx.stroke();
    // inner light glow ring
    ctx.strokeStyle = "rgba(165, 243, 252, 0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, size * 1.15, 0, Math.PI*2);
    ctx.stroke();
    ctx.restore();
  }

  if (activePowerups && activePowerups.speed > 0) {
    // White/golden speedy wind tails
    ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    const tailOffset = (animTime * 0.4) % 30;
    ctx.moveTo(-size * 1.0 - tailOffset, -size * 0.1);
    ctx.lineTo(-size * 0.5 - tailOffset, -size * 0.1);
    ctx.moveTo(-size * 0.9 + tailOffset, size * 0.2);
    ctx.lineTo(-size * 0.4 + tailOffset, size * 0.2);
    ctx.stroke();
  }

  ctx.restore();
}

// Draw main character with shadow and lane offset lerps inside frame
function drawPlayer(ctx) {
  // Shadow on floor
  const z_temp = 0.95;
  const t_proj = Math.pow(z_temp, 2);
  const roadCurveDiff = Math.sin(z_temp * Math.PI) * state.roadCurve * 25;
  
  // Visual X placement lerps towards lane destination position smoothly
  const targetX = LANE_X_BOTTOM[state.player.lane];
  state.player.visualX += (targetX - state.player.visualX) * 0.22;

  const py = HORIZON_Y + (CAMERA_Y - HORIZON_Y) * t_proj;
  const shadowWidth = 60 * (state.player.isSliding ? 1.5 : 1.0);

  // Floor Shadow
  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.beginPath();
  ctx.ellipse(state.player.visualX, py + 14, shadowWidth / 2, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Flash character if invincibility is active on damage
  if (state.player.invincibleTimer > 0) {
    if (Math.floor(state.player.invincibleTimer / 100) % 2 === 0) {
      return; // Skip drawing frame
    }
  }

  // Determine active visual state (running, jump, slide, dizzy, angry)
  let activeState = 'running';
  if (state.player.angryTimer > 0) activeState = 'dizzy';
  else if (state.player.yOffset > 10) activeState = 'jumping';
  else if (state.player.isSliding) activeState = 'sliding';

  const absoluteY = py - state.player.yOffset;
  const visualScale = 60; // relative dimensions scale reference
  drawCatCharacter(ctx, state.player.visualX, absoluteY, visualScale, activeState, state.gameTime, state.powerups, false);
}

// ==========================================
// 8. INPUT TRIGGERS & SWIPE RECOGNIZERS
// ==========================================

let touchStartX = 0;
let touchStartY = 0;
const SWIPE_THRESHOLD = 40; // minimum finger drag in pixels to trigger gesture

function registerInputListeners() {
  // Keypress keyboard navigation
  window.addEventListener('keydown', e => {
    if (state.screen !== 'playing') return;

    if (e.key === 'ArrowLeft') {
      movePlayerLane(-1);
    } 
    else if (e.key === 'ArrowRight') {
      movePlayerLane(1);
    } 
    else if (e.key === ' ' || e.key === 'ArrowUp') {
      triggerPlayerJump();
      e.preventDefault();
    }
    else if (e.key === 'ArrowDown') {
      triggerPlayerSlide();
      e.preventDefault();
    }
  });

  // Touch Swipe gesture listeners
  const container = document.getElementById('gameContainer');
  
  container.addEventListener('touchstart', e => {
    // Skip if clicks on touch overlay buttons
    if (e.target.closest('.ctrl-btn-square') || e.target.closest('.ctrl-btn-wide') || e.target.closest('#btnPause')) return;
    touchStartX = e.changedTouches[0].screenX;
    touchStartY = e.changedTouches[0].screenY;
  }, { passive: true });

  container.addEventListener('touchend', e => {
    if (state.screen !== 'playing') return;
    if (e.target.closest('.ctrl-btn-square') || e.target.closest('.ctrl-btn-wide') || e.target.closest('#btnPause')) return;

    const diffX = e.changedTouches[0].screenX - touchStartX;
    const diffY = e.changedTouches[0].screenY - touchStartY;

    if (Math.abs(diffX) > Math.abs(diffY)) {
      // Horizontal swipes
      if (Math.abs(diffX) > SWIPE_THRESHOLD) {
        if (diffX > 0) {
          movePlayerLane(1); // Swipe Right
        } else {
          movePlayerLane(-1); // Swipe Left
        }
      }
    } else {
      // Vertical swipes
      if (Math.abs(diffY) > SWIPE_THRESHOLD) {
        if (diffY > 0) {
          triggerPlayerSlide(); // Swipe Down
        } else {
          triggerPlayerJump(); // Swipe Up
        }
      }
    }
  }, { passive: true });

  // Mobile Controller Grid Buttons Bindings
  document.getElementById('ctrlLeft').addEventListener('click', () => {
    if (state.screen === 'playing') { movePlayerLane(-1); audio.playClick(); }
  });
  document.getElementById('ctrlRight').addEventListener('click', () => {
    if (state.screen === 'playing') { movePlayerLane(1); audio.playClick(); }
  });
  document.getElementById('ctrlJump').addEventListener('click', () => {
    if (state.screen === 'playing') triggerPlayerJump();
  });
  document.getElementById('ctrlSlide').addEventListener('click', () => {
    if (state.screen === 'playing') triggerPlayerSlide();
  });
}

function movePlayerLane(dir) {
  let targetLane = state.player.lane + dir;
  if (targetLane >= 0 && targetLane <= 2) {
    state.player.lane = targetLane;
    
    // Spawn dirt particles side paths
    for (let i = 0; i < 4; i++) {
      spawnParticle({
        x: state.player.visualX,
        y: CAMERA_Y,
        dx: -dir * (1 + Math.random() * 2),
        dy: -Math.random() * 0.5,
        size: 3 + Math.random() * 4,
        color: ENVIRONMENTS[state.level - 1].pathColor,
        life: 0.6,
        decay: 0.05
      });
    }
  }
}

function triggerPlayerJump() {
  if (state.player.yOffset === 0 && !state.player.isSliding) {
    state.player.yVelocity = 15; // Impulse jump acceleration
    audio.playJump();
    
    // Jump takeoff dirt rings
    for (let i = 0; i < 6; i++) {
      spawnParticle({
        x: state.player.visualX + (Math.random() - 0.5) * 20,
        y: CAMERA_Y,
        dx: (Math.random() - 0.5) * 2.0,
        dy: -Math.random() * 0.4,
        size: 4 + Math.random() * 5,
        color: "rgba(255, 255, 255, 0.4)",
        life: 0.7,
        decay: 0.04
      });
    }
  }
}

function triggerPlayerSlide() {
  if (state.player.yOffset === 0 && !state.player.isSliding) {
    state.player.isSliding = true;
    state.player.slideTimer = state.player.slideMaxTime;
    audio.playSlide();

    // Spawn rich grey dust trailing the cat slidings
    for (let i = 0; i < 8; i++) {
       spawnParticle({
         x: state.player.visualX,
         y: CAMERA_Y + 10,
         dx: (Math.random() - 0.5) * 4.0,
         dy: -Math.random() * 1.5,
         size: 4 + Math.random() * 6,
         color: "rgba(200, 200, 200, 0.45)",
         life: 0.8,
         decay: 0.03
       });
    }
  }
}

// ==========================================
// 9. GAMEPROGRESSION STATE UPDATES
// ==========================================

function updateHUDStats() {
  document.getElementById('playerScore').textContent = Math.floor(state.score).toString().padStart(5, '0');
  document.getElementById('playerCoins').textContent = state.coins.toString().padStart(3, '0');
  
  // Draw hearts representing remaining health lives
  let hearts = "";
  for (let l = 0; l < 3; l++) {
    hearts += l < state.player.lives ? "❤️ " : "🖤 ";
  }
  document.getElementById('playerLives').textContent = hearts;
  
  // Powerups active HUD timelines rendering
  const container = document.getElementById('powerupContainer');
  container.innerHTML = ""; // Clear list

  // Magnet timeline
  if (state.powerups.magnet > 0) {
    container.appendChild(createPowerupTimerNode("🧲", state.powerups.magnet / 8000));
  }
  // Shield timeline
  if (state.powerups.shield > 0) {
    container.appendChild(createPowerupTimerNode("🛡️", state.powerups.shield / 8000));
  }
  // Speed Boost timeline
  if (state.powerups.speed > 0) {
    container.appendChild(createPowerupTimerNode("⚡", state.powerups.speed / 8000));
  }
  // Double point multiplier timeline
  if (state.powerups.double > 0) {
    container.appendChild(createPowerupTimerNode("⭐", state.powerups.double / 8000));
  }
}

function createPowerupTimerNode(emoji, percent) {
  const node = document.createElement('div');
  node.className = 'powerup-timer-bar';
  node.innerHTML = `
    <span class="p-timer-icon">${emoji}</span>
    <div class="p-timer-track">
      <div class="p-timer-fill" style="width: ${percent*100}%"></div>
    </div>
  `;
  return node;
}

function checkEnvironmentProgression() {
  // Shift env every 500 points
  const targetLevel = Math.min(5, Math.floor(state.score / 500) + 1);
  if (targetLevel > state.level) {
    // Check if player has run past all levels to escape temples totally!
    if (state.level === 5) {
      triggerVictory();
    } else {
      triggerEnvLevelUp(targetLevel);
    }
  }
}

function triggerEnvLevelUp(nextLevelNum) {
  state.level = nextLevelNum;
  state.speed = LEVEL_SPEEDS[nextLevelNum - 1];
  
  // UI screens level alerts
  const screen = document.getElementById('screenLevelUp');
  const levelNameText = document.getElementById('levelUpName');
  
  const envName = ENVIRONMENTS[nextLevelNum - 1].name;
  levelNameText.textContent = envName;
  
  document.getElementById('hudLevelName').textContent = envName;
  document.getElementById('hudLevelNum').textContent = `${nextLevelNum}/5`;
  
  screen.classList.remove('hidden');
  screen.style.pointerEvents = 'none'; // prevent clock captures
  audio.playLevelUp();
  
  // Adjust music sequence pitches
  audio.startMusic();

  setTimeout(() => {
    screen.classList.add('hidden');
  }, 2200);
}

// ==========================================
// 10. SCREEN SWITCHES & SYSTEM FLOW
// ==========================================

function changeScreen(target) {
  state.screen = target;
  
  // Hide all absolute panels
  document.querySelectorAll('.screen-overlay').forEach(overlay => {
    overlay.classList.add('hidden');
    overlay.classList.remove('active');
  });
  document.getElementById('hud').classList.add('hidden');

  // Activate selected views
  if (target === 'splash') {
    document.getElementById('screenSplash').classList.add('active');
    document.getElementById('screenSplash').classList.remove('hidden');
    audio.stopMusic();
  } 
  else if (target === 'instructions') {
    document.getElementById('screenInstructions').classList.add('active');
    document.getElementById('screenInstructions').classList.remove('hidden');
  } 
  else if (target === 'playing') {
    document.getElementById('hud').classList.remove('hidden');
    resetLevelState();
    audio.startMusic();
  }
  else if (target === 'paused') {
    document.getElementById('screenPause').classList.add('active');
    document.getElementById('screenPause').classList.remove('hidden');
  }
  else if (target === 'gameover') {
    document.getElementById('screenGameOver').classList.add('active');
    document.getElementById('screenGameOver').classList.remove('hidden');
    audio.stopMusic();
  }
  else if (target === 'victory') {
    document.getElementById('screenVictory').classList.add('active');
    document.getElementById('screenVictory').classList.remove('hidden');
    audio.stopMusic();
  }
}

function resetLevelState() {
  state.score = 0;
  state.coins = 0;
  state.level = 1;
  state.speed = LEVEL_SPEEDS[0];
  state.distance = 0;
  state.screenShake = 0;
  
  state.player.visualX = 270;
  state.player.lane = 1;
  state.player.lives = 3;
  state.player.yOffset = 0;
  state.player.yVelocity = 0;
  state.player.isSliding = false;
  state.player.invincibleTimer = 0;
  state.player.angryTimer = 0;
  state.player.happyTimer = 0;

  state.powerups.magnet = 0;
  state.powerups.shield = 0;
  state.powerups.speed = 0;
  state.powerups.double = 0;

  document.getElementById('hudLevelName').textContent = ENVIRONMENTS[0].name;
  document.getElementById('hudLevelNum').textContent = "1/5";

  resetRoadBricks();
  resetEntities();
  state.particles = [];
  updateHUDStats();
}

function triggerGameOver() {
  audio.playDamage();
  const isHigh = saveScoresToLocal();
  
  // Bind score labels in panel
  document.getElementById('goFinalScore').textContent = Math.floor(state.score);
  document.getElementById('goFinalCoins').textContent = state.coins;
  // High Score displaying
  document.getElementById('goHighScore').textContent = state.highScore;

  const highScoreBanner = document.getElementById('goNewHighScoreBox');
  if (isHigh) {
    highScoreBanner.classList.remove('hidden');
  } else {
    highScoreBanner.classList.add('hidden');
  }

  changeScreen('gameover');
}

function triggerVictory() {
  audio.playFanfare();
  const isHigh = saveScoresToLocal();
  
  document.getElementById('vicScore').textContent = Math.floor(state.score);
  document.getElementById('vicCoins').textContent = state.coins;
  
  changeScreen('victory');
}

// ==========================================
// 11. HIGH INTENSITY ENGINE LOOP (requestAnimationFrame)
// ==========================================

function updatePhysics(deltaTime) {
  if (state.screen !== 'playing') return;

  // Slowly gain base run score points relative to speed multiplier
  const distanceTick = state.speed * (deltaTime / 1000) * 100;
  state.distance += distanceTick;
  
  // Velocity points scoring
  const runningMultiplier = state.powerups.double > 0 ? 2 : 1;
  state.score += (distanceTick * 0.1) * runningMultiplier;

  // Decollect invincible shielding count meters (ms durations)
  if (state.player.invincibleTimer > 0) {
    state.player.invincibleTimer -= deltaTime;
  }
  if (state.player.angryTimer > 0) {
    state.player.angryTimer -= deltaTime;
  }
  if (state.player.happyTimer > 0) {
    state.player.happyTimer -= deltaTime;
  }

  // Update ticking timers for Power-ups
  Object.keys(state.powerups).forEach(key => {
    if (state.powerups[key] > 0) {
      state.powerups[key] -= deltaTime;
      if (state.powerups[key] < 0) state.powerups[key] = 0;
    }
  });

  // Jump motion vectors calculations
  if (state.player.yVelocity !== 0 || state.player.yOffset > 0) {
    state.player.yOffset += state.player.yVelocity;
    state.player.yVelocity -= 1.0; // Gravity curve

    if (state.player.yOffset <= 0) {
      state.player.yOffset = 0;
      state.player.yVelocity = 0;
    }
  }

  // Slide timelines shrinking
  if (state.player.isSliding) {
    state.player.slideTimer -= deltaTime;
    // Spawn dust particles
    if (Math.random() < 0.4) {
      spawnParticle({
        x: state.player.visualX,
        y: CAMERA_Y + 12,
        dx: (Math.random() - 0.5) * 2.0,
        dy: -Math.random() * 0.5,
        size: 3 + Math.random() * 4,
        color: ENVIRONMENTS[state.level - 1].pathColor,
        life: 0.5,
        decay: 0.05
      });
    }

    if (state.player.slideTimer <= 0) {
      state.player.isSliding = false;
    }
  }

  // Decelerate screenshakes
  if (state.screenShake > 0) {
    state.screenShake *= 0.9; // damping factor
    if (state.screenShake < 0.5) state.screenShake = 0;
  }

  updateRoadEnvironment(deltaTime);
  updateEntities(deltaTime);
  updateParticles(deltaTime);
  triggerThemeAtmosphere();
  checkEnvironmentProgression();
  updateHUDStats();
}

function renderScene() {
  ctx.clearRect(0,0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
  const currentEnv = ENVIRONMENTS[state.level - 1];

  // Screen camera shake matrix transforms
  ctx.save();
  if (state.screenShake > 0) {
    const shakeX = (Math.random() - 0.5) * state.screenShake;
    const shakeY = (Math.random() - 0.5) * state.screenShake;
    ctx.translate(shakeX, shakeY);
  }

  // Draw environmental perspective world
  drawSky(ctx, currentEnv);
  drawBackgroundRoad(ctx, currentEnv);
  
  // Draw falling items, coins
  drawEntities(ctx);
  
  // Draw orange furry player character
  drawPlayer(ctx);
  
  // Render sparkling particle systems
  state.particles.forEach(p => {
    ctx.save();
    ctx.globalAlpha = p.life;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  ctx.restore(); // camera shake restore
}

function mainThreadTick(timestamp) {
  if (!lastFrameTime) lastFrameTime = timestamp;
  let elapsed = timestamp - lastFrameTime;
  
  // Prevent massive updates on background browser tab sleeps
  if (elapsed > 100) elapsed = 16.66; 

  lastFrameTime = timestamp;

  if (state.screen === 'playing') {
    updatePhysics(elapsed);
  }
  
  renderScene();
  gameLoopId = requestAnimationFrame(mainThreadTick);
}

// ==========================================
// 12. CANVAS AVATAR SCREENS DRAWINGS (Idle Animations)
// ==========================================

function launchDedicatedMenuAnimators() {
  // Redundant continuous loop for cartoon cats inside menus
  let splashTime = 0;
  let dizzyTime = 0;
  let victoryTime = 0;

  function runMenuSubTicks() {
    // 1. Splash Screen Orange Cat
    if (state.screen === 'splash' && splashCatCtx) {
      splashTime += 16.6;
      splashCatCtx.clearRect(0, 0, 200, 200);
      // sitting happy furry cat face
      drawCatCharacter(splashCatCtx, 100, 110, 64, 'running', splashTime, null, false);
    }
    
    // 2. Dizzy Cat on Game Over
    if (state.screen === 'gameover' && gameOverCatCtx) {
      dizzyTime += 16.6;
      gameOverCatCtx.clearRect(0, 0, 160, 160);
      drawCatCharacter(gameOverCatCtx, 80, 85, 54, 'dizzy', dizzyTime, null, true);
    }

    // 3. Waving Victory dancing cat
    if (state.screen === 'victory' && victoryCatCtx) {
      victoryTime += 16.6;
      victoryCatCtx.clearRect(0, 0, 220, 220);
      drawCatCharacter(victoryCatCtx, 110, 115, 68, 'victory', victoryTime, null, false);
    }

    requestAnimationFrame(runMenuSubTicks);
  }
  
  runMenuSubTicks();
}

// ==========================================
// 13. BOOT STRAP INITIALIZATION
// ==========================================

window.addEventListener('load', () => {
  // Bind canvas contexts
  canvas = document.getElementById('gameCanvas');
  ctx = canvas.getContext('2d');
  
  splashCatCanvas = document.getElementById('splashCatCanvas');
  splashCatCtx = splashCatCanvas.getContext('2d');
  
  gameOverCatCanvas = document.getElementById('gameOverCatCanvas');
  gameOverCatCtx = gameOverCatCanvas.getContext('2d');
  
  victoryCatCanvas = document.getElementById('victoryCatCanvas');
  victoryCatCtx = victoryCatCanvas.getContext('2d');

  // Load scores
  initOfflineScores();
  registerInputListeners();

  // Screen buttons navigation events
  document.getElementById('btnStartGame').addEventListener('click', () => {
    audio.playClick();
    changeScreen('playing');
  });

  document.getElementById('btnShowInstructions').addEventListener('click', () => {
    audio.playClick();
    changeScreen('instructions');
  });

  document.getElementById('btnBackToSplash').addEventListener('click', () => {
    audio.playClick();
    changeScreen('splash');
  });

  document.getElementById('btnPause').addEventListener('click', () => {
    audio.playClick();
    changeScreen('paused');
  });

  document.getElementById('btnResume').addEventListener('click', () => {
    audio.playClick();
    changeScreen('playing');
  });

  document.getElementById('btnRestartFromPause').addEventListener('click', () => {
    audio.playClick();
    changeScreen('playing');
  });

  document.getElementById('btnPlayAgain').addEventListener('click', () => {
    audio.playClick();
    changeScreen('playing');
  });

  document.getElementById('btnVictoryPlayAgain').addEventListener('click', () => {
    audio.playClick();
    changeScreen('playing');
  });

  // Enable double-tap prevention
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) {
      e.preventDefault();
    }
  }, { passive: false });

  // Boot up main frame tick loops
  changeScreen('splash');
  launchDedicatedMenuAnimators();
  
  // Fire main thread ticks
  lastFrameTime = performance.now();
  gameLoopId = requestAnimationFrame(mainThreadTick);
});
