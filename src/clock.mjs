// Clock: due orologi a conto alla rovescia basati su timestamp.
// Nessun DOM. Sorgente temporale iniettabile (now) per test deterministici.

export class Clock {
  constructor({ whiteMs, blackMs, incrementMs = 0, now = Date.now } = {}) {
    this._now = now;
    this.incrementMs = incrementMs;
    this.initial = { w: whiteMs, b: blackMs };
    this.remaining = { w: whiteMs, b: blackMs };
    this.active = null;      // 'w' | 'b' | null
    this.lastTs = null;      // timestamp dell'ultimo settle
    this.paused = true;
    this._flagged = null;    // colore che ha esaurito il tempo
    this._onTick = null;
    this._onFlag = null;
    this._interval = null;
  }

  onTick(cb) { this._onTick = cb; }
  onFlag(cb) { this._onFlag = cb; }

  // Avvia il conteggio per il colore indicato.
  start(color) {
    this.active = color;
    this.paused = false;
    this._flagged = null;
    this.lastTs = this._now();
    this._ensureInterval();
  }

  // Contabilizza il tempo trascorso sul colore attivo dentro remaining.
  _settle() {
    if (this.active !== null && !this.paused && this.lastTs !== null) {
      const t = this._now();
      this.remaining[this.active] -= (t - this.lastTs);
      this.lastTs = t;
    }
  }

  // Il giocatore che ha appena mosso preme: ferma il proprio orologio,
  // aggiunge l'incremento a se stesso, avvia l'avversario.
  press(color) {
    if (this._flagged) return;
    this._settle();
    if (this.remaining[color] <= 0) {
      this.remaining[color] = 0;
      this._flag(color);
      return;
    }
    this.remaining[color] += this.incrementMs;
    const opp = color === 'w' ? 'b' : 'w';
    this.active = opp;
    this.lastTs = this._now();
    this.checkFlag();
  }

  // Imposta il colore attivo senza incremento (usato dall'undo).
  setActive(color) {
    this._settle();
    this._flagged = null;
    this.active = color;
    this.paused = false;
    this.lastTs = this._now();
    this._ensureInterval();
  }

  pause() {
    this._settle();
    this.paused = true;
    this._stopInterval();
  }

  resume() {
    if (this._flagged || this.active === null) return;
    this.paused = false;
    this.lastTs = this._now();
    this._ensureInterval();
  }

  // Tempo residuo (ms, mai negativo) del colore indicato.
  timeLeft(color) {
    let ms = this.remaining[color];
    if (color === this.active && !this.paused && this.lastTs !== null) {
      ms -= (this._now() - this.lastTs);
    }
    return Math.max(0, ms);
  }

  isFlagged() { return this._flagged; }

  // Controlla se il colore attivo ha esaurito il tempo; in tal caso segnala.
  checkFlag() {
    if (this._flagged || this.active === null || this.paused) return this._flagged;
    if (this.timeLeft(this.active) <= 0) {
      this._settle();
      this.remaining[this.active] = 0;
      this._flag(this.active);
    }
    return this._flagged;
  }

  _flag(color) {
    this._flagged = color;
    this.active = null;
    this.paused = true;
    this._stopInterval();
    if (this._onFlag) this._onFlag(color);
  }

  // --- Timer per la UI (assenti/non necessari nei test) ---
  _ensureInterval() {
    if (this._interval !== null) return;
    if (typeof setInterval === 'undefined') return;
    this._interval = setInterval(() => this._poll(), 100);
    // In Node l'intervallo non deve tenere vivo il processo (test); nel browser
    // unref non esiste e il tick continua normalmente.
    if (this._interval && typeof this._interval.unref === 'function') {
      this._interval.unref();
    }
  }

  _stopInterval() {
    if (this._interval !== null && typeof clearInterval !== 'undefined') {
      clearInterval(this._interval);
    }
    this._interval = null;
  }

  _poll() {
    if (this._flagged || this.active === null || this.paused) return;
    if (this._onTick) this._onTick();
    this.checkFlag();
  }

  dispose() { this._stopInterval(); }
}
