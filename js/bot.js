export class BotOpponent {
  constructor(difficulty = 'medium') {
    this.setDifficulty(difficulty);
    this.x = 0;
    this.swingAnim = 0;
  }

  setDifficulty(difficulty) {
    this.difficulty = difficulty;
    const presets = {
      easy: { speed: 1.45, missChance: 0.24, reactionZ: 0.22 },
      medium: { speed: 2.35, missChance: 0.10, reactionZ: 0.34 },
      hard: { speed: 3.4, missChance: 0.03, reactionZ: 0.45 }
    };
    this.cfg = presets[difficulty] || presets.medium;
  }

  update(dt, ball, onBotHit) {
    this.swingAnim = Math.max(0, this.swingAnim - dt * 3.5);

    // Top rakip yarı sahasına yaklaştığında hedef x konumuna kay
    let targetX = 0;
    if (ball.vz < 0 || ball.z > 0.1) {
      targetX = Math.max(-0.88, Math.min(0.88, ball.x * 0.92));
    }

    const diff = targetX - this.x;
    const step = Math.sign(diff) * Math.min(Math.abs(diff), this.cfg.speed * dt);
    this.x += step;

    // Top karşı uçta (z >= 0.84) ve bot tarafına doğru ilerliyorsa vuruş dene
    if (ball.z >= 0.82 && ball.vz > 0) {
      const aligned = Math.abs(this.x - ball.x) < 0.32;
      const willMiss = Math.random() < this.cfg.missChance;

      if (aligned && !willMiss) {
        this.swingAnim = 1;
        const returnX = (Math.random() * 1.4 - 0.7) * 0.85;
        const speed = 1.25 + Math.random() * 0.45;
        if (onBotHit) {
          onBotHit({ x: ball.x, y: Math.max(0.18, ball.y), z: 0.85, returnX, speed });
        }
      }
    }
  }
}