export class SensorController {
  constructor() {
    this.hasSensors = false;
    this.permissionGranted = false;

    // Kalibre edilmiş referans açılar (derece)
    this.zeroRoll = 0;   // Yatay sağ-sol kayma ekseni
    this.zeroPitch = 0;  // İleri-geri eğim ekseni

    // Anlık normalize değerler (-1..1 arası yatay pozisyon, 0..1 arası vuruş gücü)
    this.horizontalPos = 0;
    this.swingPower = 0;
    this.aimAngleX = 0;   // -1..1 sağ/sol yönelim
    this.aimLift = 0.5;   // 0..1 yükseklik eğilimi

    this._lastBeta = null;
    this._lastTime = null;
    this._lastSwingTime = 0;
    this._onSwingCallback = null;

    this._bindFallbackListeners();
  }

  async requestPermissionAndStart() {
    let orientationOk = false;
    let motionOk = false;

    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        orientationOk = res === 'granted';
      } else if ('DeviceOrientationEvent' in window) {
        orientationOk = true;
      }

      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        const res = await DeviceMotionEvent.requestPermission();
        motionOk = res === 'granted';
      } else if ('DeviceMotionEvent' in window) {
        motionOk = true;
      }
    } catch (_) {
      orientationOk = false;
      motionOk = false;
    }

    this.permissionGranted = orientationOk || motionOk;
    if (this.permissionGranted) {
      window.addEventListener('deviceorientation', (e) => this._handleOrientation(e), { passive: true });
      window.addEventListener('devicemotion', (e) => this._handleMotion(e), { passive: true });
    }
    return this.permissionGranted;
  }

  calibrate() {
    if (this._latestRawRoll !== undefined) {
      this.zeroRoll = this._latestRawRoll;
    }
    if (this._latestRawPitch !== undefined) {
      this.zeroPitch = this._latestRawPitch;
    }
    this.horizontalPos = 0;
    this.swingPower = 0;
  }

  onSwing(cb) {
    this._onSwingCallback = cb;
  }

  // Yatay (landscape) tutuşta sağ alt köşe aşağı eğilince sağa (+1), sol alt köşe aşağı eğilince sola (-1)
  _extractLandscapeAxes(event) {
    const angle = (screen.orientation && typeof screen.orientation.angle === 'number')
      ? screen.orientation.angle
      : (typeof window.orientation === 'number' ? window.orientation : 90);

    const beta = event.beta ?? 0;   // Ön-arka eğim
    const gamma = event.gamma ?? 0; // Sol-sağ eğim

    if (Math.abs(angle) === 90) {
      // Yatay tutuş: gamma yatay sağ/sol eğimi verir, beta öne/arkaya eğimi verir
      const sign = angle === -90 ? -1 : 1;
      return {
        rawRoll: gamma * sign,
        rawPitch: beta
      };
    }
    return {
      rawRoll: gamma,
      rawPitch: beta
    };
  }

  _handleOrientation(event) {
    if (event.beta === null && event.gamma === null) return;
    this.hasSensors = true;

    const { rawRoll, rawPitch } = this._extractLandscapeAxes(event);
    this._latestRawRoll = rawRoll;
    this._latestRawPitch = rawPitch;

    const deltaRoll = rawRoll - this.zeroRoll;
    const deltaPitch = rawPitch - this.zeroPitch;

    // Otomatik merkeze çekme yok: serbest kayma (-28° .. +28° aralığını -1..1'e eşle)
    const targetX = Math.max(-1, Math.min(1, deltaRoll / 28));
    // Küçük titremeleri filtrele
    if (Math.abs(targetX - this.horizontalPos) > 0.015) {
      this.horizontalPos = targetX;
    }

    // Vuruş anındaki eğim açısı sağ/sol yönelimi ve yüksekliği etkiler
    this.aimAngleX = Math.max(-1, Math.min(1, deltaRoll / 25));
    this.aimLift = Math.max(0.15, Math.min(1, 0.5 + deltaPitch / 50));

    // İleri eğim hızı (deg/s) ile vuruş tetikleme (sağ/sol eğim vuruş tetiklemez)
    const now = performance.now();
    if (this._lastBeta !== null && this._lastTime !== null) {
      const dt = Math.max(0.008, (now - this._lastTime) / 1000);
      const pitchSpeed = (rawPitch - this._lastBeta) / dt; // pozitif: üst kenar ileri eğiliyor
      const speedNorm = Math.max(0, Math.min(1, (pitchSpeed - 55) / 180));
      this.swingPower = Math.max(this.swingPower * 0.85, speedNorm);

      if (pitchSpeed > 130 && Math.abs(deltaRoll) < 35 && now - this._lastSwingTime > 260) {
        this._triggerSwing(Math.max(0.35, speedNorm));
      }
    }

    this._lastBeta = rawPitch;
    this._lastTime = now;
  }

  _handleMotion(event) {
    const acc = event.acceleration || event.accelerationIncludingGravity;
    if (!acc) return;
    this.hasSensors = true;

    // Cihazı üst kenardan öne itme ivmesi
    const zMove = Math.abs(acc.z || 0);
    const yMove = Math.abs(acc.y || 0);
    const forwardImpulse = Math.max(zMove, yMove);
    const now = performance.now();

    if (event.acceleration && forwardImpulse > 9.5 && now - this._lastSwingTime > 280) {
      const power = Math.max(0.35, Math.min(1, forwardImpulse / 22));
      this.swingPower = Math.max(this.swingPower, power);
      this._triggerSwing(power);
    }
  }

  _triggerSwing(power) {
    this._lastSwingTime = performance.now();
    this.swingPower = Math.max(this.swingPower, power);
    if (this._onSwingCallback) {
      this._onSwingCallback({
        power: this.swingPower,
        aimX: this.aimAngleX,
        lift: this.aimLift
      });
    }
  }

  _bindFallbackListeners() {
    // Fare / Dokunmatik yatay kaydırma
    const updatePointerX = (clientX) => {
      if (this.hasSensors) return;
      const norm = (clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      this.horizontalPos = Math.max(-1, Math.min(1, norm * 1.15));
      this.aimAngleX = this.horizontalPos * 0.8;
    };

    window.addEventListener('pointermove', (e) => {
      updatePointerX(e.clientX);
    }, { passive: true });

    window.addEventListener('pointerdown', (e) => {
      updatePointerX(e.clientX);
    }, { passive: true });

    // Klavye yedek: A/D veya Sol/Sağ ok ile kayma, Space ile vuruş
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        this.manualHit(0.72);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        this.horizontalPos = Math.max(-1, this.horizontalPos - 0.14);
        this.aimAngleX = this.horizontalPos;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        this.horizontalPos = Math.min(1, this.horizontalPos + 0.14);
        this.aimAngleX = this.horizontalPos;
      }
    });
  }

  manualHit(power = 0.72) {
    this.swingPower = Math.max(this.swingPower, power);
    this._triggerSwing(power);
  }

  decaySwing(dt) {
    this.swingPower = Math.max(0, this.swingPower - dt * 1.8);
  }

  getControlModeLabel() {
    if (this.hasSensors && this.permissionGranted) {
      return 'Kontrol: Jiroskop + İvmeölçer Aktif';
    }
    return 'Kontrol: Fare / Dokunmatik / Klavye Yedek';
  }
}