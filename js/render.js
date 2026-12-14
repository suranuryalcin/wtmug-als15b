export class TableRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(300, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(200, Math.floor(rect.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { width: rect.width, height: rect.height };
  }

  /**
   * x: [-1, 1], y: [0, 1.5], z: [-1 (ön/oyuncu), +1 (arka/rakip)]
   */
  project(x, y, z, w, h) {
    const t = (z + 1) * 0.5; // 0: ön uç (büyük), 1: arka uç (küçük)
    const frontY = h * 0.84;
    const backY = h * 0.34;
    const baseY = frontY + (backY - frontY) * t;

    const frontHalfW = Math.min(w * 0.44, 340);
    const backHalfW = frontHalfW * 0.54;
    const halfW = frontHalfW + (backHalfW - frontHalfW) * t;

    const scale = 1 - t * 0.45;
    const px = w * 0.5 + x * halfW;
    const py = baseY - y * h * 0.24 * scale;
    return { px, py, scale };
  }

  render(state) {
    const { width: w, height: h } = this.resize();
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    // 1. Rakip Silüeti (karşı ucun arkasında, z = 1.05)
    this._drawOpponentSilhouette(ctx, w, h, state.opponentX, state.opponentSwingAnim);

    // 2. Masa Yüzeyi (2.5D yamuk)
    const pFL = this.project(-1, 0, -1, w, h);
    const pFR = this.project(1, 0, -1, w, h);
    const pBR = this.project(1, 0, 1, w, h);
    const pBL = this.project(-1, 0, 1, w, h);

    ctx.beginPath();
    ctx.moveTo(pFL.px, pFL.py);
    ctx.lineTo(pFR.px, pFR.py);
    ctx.lineTo(pBR.px, pBR.py);
    ctx.lineTo(pBL.px, pBL.py);
    ctx.closePath();

    const tableGrad = ctx.createLinearGradient(0, pBR.py, 0, pFL.py);
    tableGrad.addColorStop(0, '#0f4c81');
    tableGrad.addColorStop(1, '#1d6fa5');
    ctx.fillStyle = tableGrad;
    ctx.fill();

    ctx.lineWidth = 3;
    ctx.strokeStyle = '#e2e8f0';
    ctx.stroke();

    // Orta çizgi ve file
    const midL = this.project(-1, 0, 0, w, h);
    const midR = this.project(1, 0, 0, w, h);
    const netTopL = this.project(-1.05, 0.22, 0, w, h);
    const netTopR = this.project(1.05, 0.22, 0, w, h);

    ctx.beginPath();
    ctx.moveTo((pFL.px + pBL.px) * 0.5, (pFL.py + pBL.py) * 0.5);
    ctx.lineTo((pFR.px + pBR.px) * 0.5, (pFR.py + pBR.py) * 0.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // File çizimi
    ctx.beginPath();
    ctx.moveTo(netTopL.px, netTopL.py);
    ctx.lineTo(netTopR.px, netTopR.py);
    ctx.lineTo(midR.px, midR.py);
    ctx.lineTo(midL.px, midL.py);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fill();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 3. Topun Masa Üzerindeki Gölgesi (y = 0)
    const b = state.ball;
    const shadow = this.project(b.x, 0, b.z, w, h);
    ctx.beginPath();
    ctx.ellipse(shadow.px, shadow.py, 11 * shadow.scale, 5 * shadow.scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fill();

    // 4. Top
    const ballPos = this.project(b.x, Math.max(0.04, b.y), b.z, w, h);
    const r = Math.max(4, 9 * ballPos.scale);
    ctx.beginPath();
    ctx.arc(ballPos.px, ballPos.py, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffbe0b';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // 5. Oyuncu Raketi (ön uçta, z = -0.92)
    this._drawPlayerRacket(ctx, w, h, state.playerX, state.swingPower);
  }

  _drawOpponentSilhouette(ctx, w, h, oppX, swingAnim) {
    const base = this.project(oppX, 0, 1.06, w, h);
    const s = base.scale * 1.1;

    ctx.save();
    ctx.translate(base.px, base.py);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.78)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';

    // Kafa
    ctx.beginPath();
    ctx.arc(0, -64, 11, 0, Math.PI * 2);
    ctx.fill();

    // Gövde
    ctx.beginPath();
    ctx.moveTo(0, -52);
    ctx.lineTo(0, -24);
    ctx.stroke();

    // Vuruş kol animasyonu
    const armAngle = -0.5 - swingAnim * 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -45);
    ctx.lineTo(Math.cos(armAngle) * 22, -45 + Math.sin(armAngle) * 22);
    ctx.stroke();

    ctx.restore();
  }

  _drawPlayerRacket(ctx, w, h, playerX, swingPower) {
    const p = this.project(playerX, 0.14, -0.92, w, h);
    const liftOffset = -swingPower * 26;
    const scale = 1 + swingPower * 0.14;

    ctx.save();
    ctx.translate(p.px, p.py + liftOffset);
    ctx.scale(scale, scale);

    // Sap
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.lineTo(0, 38);
    ctx.stroke();

    // Raket yüzeyi
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 20, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ef476f';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.restore();
  }
}