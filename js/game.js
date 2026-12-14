/**
 * Koordinat Sistemi:
 * x: [-1, 1] yatay (sol -1, sağ +1)
 * y: [0, 1.5] yükseklik (masa yüzeyi y = 0)
 * z: [-1, 1] derinlik (-1: yerel oyuncunun ön ucu / vuruş penceresi, 0: file, +1: rakibin ucu)
 */
export class PingPongGame {
  constructor({ mode = 'bot', isHost = true, targetScore = 11, sound, bot, p2p, onHudUpdate, onGameOver }) {
    this.mode = mode; // 'bot' | 'p2p'
    this.isHost = isHost;
    this.targetScore = targetScore;
    this.sound = sound;
    this.bot = bot;
    this.p2p = p2p;
    this.onHudUpdate = onHudUpdate || (() => {});
    this.onGameOver = onGameOver || (() => {});

    this.playerScore = 0;
    this.opponentScore = 0;
    this.playerX = 0;
    this.opponentX = 0;
    this.opponentSwingAnim = 0;
    this.isFinished = false;
    this.roundActive = false;

    this.ball = {
      x: 0,
      y: 0.35,
      z: -0.75,
      vx: 0,
      vy: 0,
      vz: 0,
      hitByPlayerThisApproach: false,
      missedAlertShown: false
    };

    this._serveTimer = null;
  }

  startMatch() {
    this.playerScore = 0;
    this.opponentScore = 0;
    this.isFinished = false;
    this._emitHud();
    this.scheduleServe(true);
  }

  stopMatch() {
    this.roundActive = false;
    if (this._serveTimer) {
      clearTimeout(this._serveTimer);
      this._serveTimer = null;
    }
  }

  scheduleServe(playerServes) {
    if (this.isFinished) return;
    this.roundActive = false;
    if (this._serveTimer) clearTimeout(this._serveTimer);

    this._serveTimer = setTimeout(() => {
      if (this.isFinished) return;
      this._launchBall(playerServes);
    }, 900);
  }

  _launchBall(towardOpponent) {
    this.roundActive = true;
    if (towardOpponent) {
      this.ball = {
        x: this.playerX * 0.5,
        y: 0.32,
        z: -0.78,
        vx: (Math.random() - 0.5) * 0.4,
        vy: 1.15,
        vz: 1.25,
        hitByPlayerThisApproach: false,
        missedAlertShown: false
      };
    } else {
      this.ball = {
        x: this.opponentX * 0.5,
        y: 0.32,
        z: 0.82,
        vx: (Math.random() - 0.5) * 0.45,
        vy: 1.1,
        vz: -1.25,
        hitByPlayerThisApproach: false,
        missedAlertShown: false
      };
    }
  }

  // Oyuncu öne vuruş hareketi yaptığında çağrılır
  handlePlayerSwing({ power = 0.65, aimX = 0, lift = 0.5 }) {
    if (!this.roundActive || this.isFinished) return;

    const b = this.ball;
    // Vuruş penceresi: top yerel oyuncunun ön ucuna (-1.0 .. -0.45) ulaştığında ve oyuncuya doğru geliyorken
    const inHitWindow = b.vz < 0 && b.z >= -1.05 && b.z <= -0.42;

    if (!inHitWindow) {
      return;
    }

    if (b.hitByPlayerThisApproach) {
      return;
    }

    const diffX = Math.abs(this.playerX - b.x);
    const sameSideThreshold = 0.34;

    if (diffX > sameSideThreshold) {
      // Ters Taraf / Iska
      b.hitByPlayerThisApproach = true;
      b.missedAlertShown = true;
      this.roundActive = false;
      this.sound.miss();
      this._awardPointToOpponent('Ters Taraf / Iska');
      return;
    }

    // Doğru Vuruş
    b.hitByPlayerThisApproach = true;
    const speedMag = 1.25 + power * 1.15;
    b.vx = Math.max(-1.35, Math.min(1.35, aimX * 1.25 + (b.x - this.playerX) * 0.6));
    b.vy = 0.95 + lift * 0.95;
    b.vz = speedMag; // Karşıya (+z) doğru

    this.sound.hitSuccess(power);

    if (this.mode === 'p2p' && this.p2p) {
      // Koordinat aynalama: karşı oyuncuda z = -b.z, x = -b.x, vx = -b.vx, vz = -b.vz, y korunur
      this.p2p.send({
        type: 'ball_hit',
        x: -b.x,
        y: b.y,
        z: -b.z,
        vx: -b.vx,
        vy: b.vy,
        vz: -b.vz
      });
    }
  }

  // P2P modunda karşı oyuncudan gelen veriler
  handleRemoteMessage(msg) {
    if (!msg || this.mode !== 'p2p') return;

    if (msg.type === 'paddle_move') {
      // Rakibin sağ-sol konumu aynalanır (-x)
      this.opponentX = Math.max(-1, Math.min(1, -msg.x));
    } else if (msg.type === 'ball_hit') {
      this.roundActive = true;
      this.opponentSwingAnim = 1;
      this.ball = {
        x: msg.x,
        y: msg.y,
        z: msg.z,
        vx: msg.vx,
        vy: msg.vy,
        vz: msg.vz,
        hitByPlayerThisApproach: false,
        missedAlertShown: false
      };
      this.sound.hitSuccess(0.6);
    } else if (msg.type === 'point_scored') {
      // Rakip sayı aldıysa yerel skorda rakip puanı artar
      this.opponentScore += 1;
      this.sound.scorePoint(false);
      this._emitHud(msg.reason || 'Rakip Sayı Aldı', true);
      this._checkMatchEnd();
      if (!this.isFinished) {
        this.scheduleServe(true);
      }
    } else if (msg.type === 'rematch') {
      this.startMatch();
    }
  }

  update(dt, playerX) {
    this.playerX = Math.max(-1, Math.min(1, playerX));
    this.opponentSwingAnim = Math.max(0, this.opponentSwingAnim - dt * 3.2);

    if (this.mode === 'p2p' && this.p2p) {
      this.p2p.send({ type: 'paddle_move', x: this.playerX });
    } else if (this.mode === 'bot' && this.bot) {
      this.bot.update(dt, this.ball, ({ x, y, z, returnX, speed }) => {
        this.opponentSwingAnim = 1;
        this.ball.x = x;
        this.ball.y = y;
        this.ball.z = z;
        this.ball.vx = (returnX - x) * 1.4;
        this.ball.vy = 1.15;
        this.ball.vz = -speed;
        this.ball.hitByPlayerThisApproach = false;
        this.ball.missedAlertShown = false;
        this.sound.hitSuccess(0.55);
      });
    }

    if (!this.roundActive || this.isFinished) return;

    const b = this.ball;
    const gravity = -3.4;

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.vy += gravity * dt;

    // Kenar dışına taşma kontrolü
    if (Math.abs(b.x) > 1.28) {
      if (b.vz > 0) {
        this._awardPointToPlayer('Rakip Tarafı Dışarı');
      } else {
        this._awardPointToOpponent('Top Dışarı Çıktı');
      }
      return;
    }

    // Masa yüzeyi (y = 0) sekmesi
    if (b.y <= 0.04) {
      if (Math.abs(b.x) <= 1.05 && Math.abs(b.z) <= 1.05) {
        b.y = 0.04;
        b.vy = Math.abs(b.vy) * 0.78;
        this.sound.tableBounce();
      } else {
        // Masanın dışına düştü
        if (b.vz > 0) {
          this._awardPointToPlayer('Sayı! Top Dışarı Düştü');
        } else {
          this._awardPointToOpponent('Top Masaya Düşmedi');
        }
        return;
      }
    }

    // File kontrolü (z ≈ 0)
    if (Math.abs(b.z) < 0.03 && b.y < 0.22 && Math.abs(b.x) <= 1.05) {
      if (b.vz > 0) {
        this._awardPointToOpponent('Fileye Takıldı');
      } else {
        this._awardPointToPlayer('Rakip Fileye Takıldı');
      }
      return;
    }

    // Geç Kalma kontrolü: top oyuncunun vuruş penceresini (-1.05) geçip arkaya düştüğünde
    if (b.vz < 0 && b.z < -1.05 && !b.hitByPlayerThisApproach) {
      b.missedAlertShown = true;
      this.roundActive = false;
      this.sound.miss();
      this._awardPointToOpponent('Geç Kaldın');
      return;
    }

    // Bot veya P2P karşı uç sayı kontrolü (z > 1.08)
    if (b.vz > 0 && b.z > 1.08) {
      if (this.mode === 'bot') {
        this._awardPointToPlayer('Sayı! Bot Vuramadı');
      } else {
        // P2P modunda karşı uçtaki olay karşı oyuncunun ekranında da değerlendirilir; bekleme/servis senkronu
        this.roundActive = false;
        this.scheduleServe(false);
      }
    }
  }

  _awardPointToPlayer(reason) {
    this.roundActive = false;
    this.playerScore += 1;
    this.sound.scorePoint(true);
    if (this.mode === 'p2p' && this.p2p) {
      this.p2p.send({ type: 'point_scored', reason });
    }
    this._emitHud(reason, false);
    this._checkMatchEnd();
    if (!this.isFinished) {
      this.scheduleServe(false);
    }
  }

  _awardPointToOpponent(reason) {
    this.roundActive = false;
    this.opponentScore += 1;
    this.sound.scorePoint(false);
    this._emitHud(reason, true);
    this._checkMatchEnd();
    if (!this.isFinished) {
      this.scheduleServe(true);
    }
  }

  _checkMatchEnd() {
    if (this.playerScore >= this.targetScore || this.opponentScore >= this.targetScore) {
      this.isFinished = true;
      this.roundActive = false;
      const won = this.playerScore >= this.targetScore;
      this.onGameOver({
        won,
        playerScore: this.playerScore,
        opponentScore: this.opponentScore
      });
    }
  }

  _emitHud(alertText = '', isWarn = false) {
    this.onHudUpdate({
      playerScore: this.playerScore,
      opponentScore: this.opponentScore,
      targetScore: this.targetScore,
      alertText,
      isWarn
    });
  }
}