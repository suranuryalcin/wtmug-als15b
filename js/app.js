import { SoundEngine } from './audio.js';
import { SensorController } from './sensors.js';
import { BotOpponent } from './bot.js';
import { P2PConnection } from './p2p.js';
import { PingPongGame } from './game.js';
import { TableRenderer } from './render.js';

// Service Worker kaydı
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

const screens = {
  menu: document.getElementById('menu-screen'),
  p2p: document.getElementById('p2p-screen'),
  calibration: document.getElementById('calibration-screen'),
  game: document.getElementById('game-screen')
};

function showScreen(name) {
  Object.values(screens).forEach((el) => el.classList.remove('active'));
  if (screens[name]) screens[name].classList.add('active');
}

const sound = new SoundEngine();
const sensors = new SensorController();
const bot = new BotOpponent('medium');
const renderer = new TableRenderer(document.getElementById('game-canvas'));

let game = null;
let p2p = null;
let pendingMatchConfig = { mode: 'bot', isHost: true, targetScore: 11 };
let rafId = null;
let lastFrameTime = performance.now();

const controlStatusEl = document.getElementById('control-status');
const feedbackBanner = document.getElementById('feedback-banner');
const gameoverModal = document.getElementById('gameover-modal');

function refreshControlBadge() {
  controlStatusEl.textContent = sensors.getControlModeLabel();
}
setInterval(refreshControlBadge, 1000);
refreshControlBadge();

sensors.onSwing((swingData) => {
  if (game && screens.game.classList.contains('active')) {
    game.handlePlayerSwing(swingData);
  }
});

// Menü Butonları
document.getElementById('btn-mode-bot').addEventListener('click', () => {
  sound.ensureContext();
  const targetScore = Number(document.getElementById('target-score-select').value) || 11;
  const level = document.getElementById('bot-level-select').value || 'medium';
  bot.setDifficulty(level);

  pendingMatchConfig = { mode: 'bot', isHost: true, targetScore };
  showScreen('calibration');
});

document.getElementById('btn-mode-p2p').addEventListener('click', () => {
  sound.ensureContext();
  initP2P();
  showScreen('p2p');
});

document.getElementById('btn-p2p-back').addEventListener('click', () => {
  if (p2p) p2p.destroy();
  showScreen('menu');
});

// P2P Lobi Akışı
function initP2P() {
  if (p2p) p2p.destroy();
  const statusEl = document.getElementById('p2p-status');

  p2p = new P2PConnection({
    onStatus: (msg) => {
      statusEl.textContent = msg;
    },
    onConnected: ({ isHost }) => {
      const targetScore = Number(document.getElementById('target-score-select').value) || 11;
      pendingMatchConfig = { mode: 'p2p', isHost, targetScore };
      p2p.send({ type: 'sync_ready', targetScore });
      showScreen('calibration');
    },
    onMessage: (msg) => {
      if (msg && msg.type === 'sync_ready') {
        pendingMatchConfig.targetScore = msg.targetScore || pendingMatchConfig.targetScore;
        showScreen('calibration');
        return;
      }
      if (game) {
        game.handleRemoteMessage(msg);
      }
    },
    onDisconnected: () => {
      if (game) game.stopMatch();
    }
  });
}

const hostPanel = document.getElementById('host-panel');
const joinPanel = document.getElementById('join-panel');
const qrCanvas = document.getElementById('qr-canvas');

document.getElementById('btn-create-room').addEventListener('click', () => {
  hostPanel.classList.remove('hidden');
  joinPanel.classList.add('hidden');
  initP2P();
  p2p.createRoom(qrCanvas);
  setTimeout(() => {
    document.getElementById('host-room-id').textContent = p2p.roomId;
  }, 400);
});

document.getElementById('btn-join-room-toggle').addEventListener('click', () => {
  joinPanel.classList.remove('hidden');
  hostPanel.classList.add('hidden');
  initP2P();
});

document.getElementById('btn-connect-room').addEventListener('click', () => {
  const code = document.getElementById('join-room-input').value;
  p2p.joinRoom(code);
});

const scannerBox = document.getElementById('qr-scanner-box');
const qrVideo = document.getElementById('qr-video');

document.getElementById('btn-scan-qr').addEventListener('click', async () => {
  scannerBox.classList.remove('hidden');
  await p2p.startQrScanner(qrVideo, (detectedCode) => {
    scannerBox.classList.add('hidden');
    document.getElementById('join-room-input').value = detectedCode;
    p2p.joinRoom(detectedCode);
  });
});

document.getElementById('btn-stop-qr').addEventListener('click', () => {
  if (p2p) p2p.stopQrScanner();
  scannerBox.classList.add('hidden');
});

// Kalibrasyon & Maç Başlatma
document.getElementById('btn-request-calibrate').addEventListener('click', async () => {
  sound.ensureContext();
  await sensors.requestPermissionAndStart();
  sensors.calibrate();
  refreshControlBadge();
  document.getElementById('cal-instruction').textContent = 'Sensörler sıfırlandı! Şimdi maça başlayabilirsiniz.';
});

document.getElementById('btn-start-match').addEventListener('click', () => {
  sensors.calibrate();
  const countdownEl = document.getElementById('cal-countdown');
  countdownEl.classList.remove('hidden');
  let count = 3;
  countdownEl.textContent = String(count);

  const timer = setInterval(() => {
    count -= 1;
    if (count > 0) {
      countdownEl.textContent = String(count);
    } else {
      clearInterval(timer);
      countdownEl.classList.add('hidden');
      launchGameSession();
    }
  }, 550);
});

function launchGameSession() {
  gameoverModal.classList.add('hidden');
  showScreen('game');

  document.getElementById('opponent-label').textContent =
    pendingMatchConfig.mode === 'bot' ? 'BOT' : 'RAKİP (P2P)';
  document.getElementById('match-info').textContent = `Hedef: ${pendingMatchConfig.targetScore}`;

  if (game) game.stopMatch();

  game = new PingPongGame({
    mode: pendingMatchConfig.mode,
    isHost: pendingMatchConfig.isHost,
    targetScore: pendingMatchConfig.targetScore,
    sound,
    bot,
    p2p,
    onHudUpdate: ({ playerScore, opponentScore, alertText, isWarn }) => {
      document.getElementById('score-player').textContent = String(playerScore);
      document.getElementById('score-opponent').textContent = String(opponentScore);
      if (alertText) {
        showBanner(alertText, isWarn);
      }
    },
    onGameOver: ({ won, playerScore, opponentScore }) => {
      document.getElementById('gameover-title').textContent = won ? 'Kazandınız!' : 'Mağlup Oldunuz';
      document.getElementById('gameover-score').textContent = `${playerScore} - ${opponentScore}`;
      gameoverModal.classList.remove('hidden');
    }
  });

  game.startMatch();

  if (!rafId) {
    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(loop);
  }
}

let bannerTimer = null;
function showBanner(text, isWarn = false) {
  feedbackBanner.textContent = text;
  feedbackBanner.classList.toggle('warn', Boolean(isWarn));
  feedbackBanner.classList.remove('hidden');
  if (bannerTimer) clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => {
    feedbackBanner.classList.add('hidden');
  }, 1150);
}

// Oyun İçi Kontroller
document.getElementById('btn-ingame-calibrate').addEventListener('click', () => {
  sensors.calibrate();
  showBanner('Eksenler Sıfırlandı', false);
});

document.getElementById('btn-sound-toggle').addEventListener('click', (e) => {
  const next = !sound.enabled;
  sound.setEnabled(next);
  e.currentTarget.textContent = next ? 'Ses: Açık' : 'Ses: Kapalı';
});

document.getElementById('btn-desktop-hit').addEventListener('click', () => {
  sensors.manualHit(0.75);
});

document.getElementById('btn-quit-match').addEventListener('click', () => {
  if (game) game.stopMatch();
  if (p2p) p2p.destroy();
  gameoverModal.classList.add('hidden');
  showScreen('menu');
});

document.getElementById('btn-rematch').addEventListener('click', () => {
  gameoverModal.classList.add('hidden');
  if (pendingMatchConfig.mode === 'p2p' && p2p) {
    p2p.send({ type: 'rematch' });
  }
  if (game) {
    game.startMatch();
  }
});

document.getElementById('btn-back-menu').addEventListener('click', () => {
  gameoverModal.classList.add('hidden');
  if (game) game.stopMatch();
  if (p2p) p2p.destroy();
  showScreen('menu');
});

// Ana Render & Fizik Döngüsü
function loop(now) {
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  sensors.decaySwing(dt);

  if (game && screens.game.classList.contains('active')) {
    game.update(dt, sensors.horizontalPos);
    renderer.render({
      playerX: game.playerX,
      opponentX: game.opponentX,
      opponentSwingAnim: game.opponentSwingAnim,
      swingPower: sensors.swingPower,
      ball: game.ball
    });

    // Alt gösterge çubukları
    const meterFill = document.getElementById('racket-meter-fill');
    const swingFill = document.getElementById('swing-meter-fill');
    const pct = ((game.playerX + 1) * 0.5) * 82; // %0..%82 arası
    meterFill.style.left = `${pct}%`;
    swingFill.style.width = `${Math.round(sensors.swingPower * 100)}%`;
  }

  rafId = requestAnimationFrame(loop);
}