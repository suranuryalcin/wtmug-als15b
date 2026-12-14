export class P2PConnection {
  constructor({ onStatus, onConnected, onMessage, onDisconnected }) {
    this.onStatus = onStatus || (() => {});
    this.onConnected = onConnected || (() => {});
    this.onMessage = onMessage || (() => {});
    this.onDisconnected = onDisconnected || (() => {});

    this.peer = null;
    this.conn = null;
    this.isHost = false;
    this.roomId = '';
    this._scanStream = null;
    this._scanTimer = null;
  }

  _generateShortId() {
    const num = Math.floor(1000 + Math.random() * 9000);
    return `PP-${num}`;
  }

  createRoom(qrCanvas) {
    this.destroy();
    this.isHost = true;
    this.roomId = this._generateShortId();
    this.onStatus('Peer sunucusuna bağlanılıyor...');

    this.peer = new Peer(this.roomId, { debug: 0 });

    this.peer.on('open', (id) => {
      this.roomId = id;
      this.onStatus(`Oda hazır: ${id}`);
      if (qrCanvas && window.QRCode) {
        window.QRCode.toCanvas(qrCanvas, id, { width: 190, margin: 1 }).catch(() => {});
      }
    });

    this.peer.on('connection', (connection) => {
      this._attachDataChannel(connection);
    });

    this.peer.on('error', (err) => {
      this.onStatus(`P2P Hata: ${err.type || err.message}`);
    });
  }

  joinRoom(targetId) {
    const cleanId = (targetId || '').trim().toUpperCase();
    if (!cleanId) {
      this.onStatus('Lütfen geçerli bir oda kodu girin.');
      return;
    }
    this.destroy();
    this.isHost = false;
    this.roomId = cleanId;
    this.onStatus(`${cleanId} odasına bağlanılıyor...`);

    this.peer = new Peer(undefined, { debug: 0 });

    this.peer.on('open', () => {
      const connection = this.peer.connect(cleanId, { reliable: true });
      this._attachDataChannel(connection);
    });

    this.peer.on('error', (err) => {
      this.onStatus(`Bağlantı hatası: ${err.type || err.message}`);
    });
  }

  _attachDataChannel(connection) {
    this.conn = connection;
    this.conn.on('open', () => {
      this.onStatus('P2P bağlantı kuruldu!');
      this.onConnected({ isHost: this.isHost, roomId: this.roomId });
    });

    this.conn.on('data', (payload) => {
      this.onMessage(payload);
    });

    this.conn.on('close', () => {
      this.onStatus('Karşı tarafın bağlantısı kapandı.');
      this.onDisconnected();
    });

    this.conn.on('error', () => {
      this.onStatus('Veri kanalı hatası.');
    });
  }

  send(data) {
    if (this.conn && this.conn.open) {
      this.conn.send(data);
    }
  }

  async startQrScanner(videoEl, onCodeDetected) {
    this.stopQrScanner();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onStatus('Kamera erişimi desteklenmiyor; oda kodunu elle girin.');
      return false;
    }

    try {
      this._scanStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false
      });
      videoEl.srcObject = this._scanStream;
      await videoEl.play();

      const hasBarcodeDetector = 'BarcodeDetector' in window;
      const detector = hasBarcodeDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;

      if (!detector) {
        this.onStatus('Bu tarayıcıda yerleşik QR okuyucu yok; oda kodunu elle girin.');
        return true;
      }

      this._scanTimer = window.setInterval(async () => {
        if (videoEl.readyState < 2) return;
        try {
          const codes = await detector.detect(videoEl);
          if (codes && codes.length > 0 && codes[0].rawValue) {
            const val = codes[0].rawValue.trim().toUpperCase();
            this.stopQrScanner();
            onCodeDetected(val);
          }
        } catch (_) {}
      }, 250);

      return true;
    } catch (_) {
      this.onStatus('Kamera izni verilmedi; oda kodunu elle girin.');
      return false;
    }
  }

  stopQrScanner() {
    if (this._scanTimer) {
      clearInterval(this._scanTimer);
      this._scanTimer = null;
    }
    if (this._scanStream) {
      this._scanStream.getTracks().forEach((t) => t.stop());
      this._scanStream = null;
    }
  }

  destroy() {
    this.stopQrScanner();
    if (this.conn) {
      try { this.conn.close(); } catch (_) {}
      this.conn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch (_) {}
      this.peer = null;
    }
  }
}