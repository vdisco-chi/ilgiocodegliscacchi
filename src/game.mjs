// Game: orchestra chess.js + Clock, mantiene lo stato della partita.
// Nessun DOM.

import { Chess } from './chess.mjs';
import { Clock } from './clock.mjs';

const DEFAULT_TC = { initialMs: 300000, incrementMs: 0 };
const DEFAULT_PREFS = { soloMode: false, audio: true };

// Normalizza le preferenze accettando anche salvataggi v1.x: il vecchio flag
// `rotate` viene ignorato e scartato (la rotazione ora e' il default). Vengono
// mantenuti solo `soloMode` (bool, default false) e `audio` (bool, default true).
function normalizePrefs(prefs) {
  const p = prefs || {};
  return {
    soloMode: p.soloMode === true,
    audio: p.audio !== false,
  };
}

// Deriva le liste dei pezzi catturati dallo storico mosse (verbose).
export function computeCaptured(chess) {
  const captured = { w: [], b: [] };
  for (const mv of chess.history({ verbose: true })) {
    if (mv.captured) {
      captured[mv.color].push({ type: mv.captured, color: mv.color === 'w' ? 'b' : 'w' });
    }
  }
  return captured;
}

export class Game {
  constructor({ timeControl = DEFAULT_TC, now = Date.now, prefs } = {}) {
    this.timeControl = { ...timeControl };
    this.prefs = normalizePrefs(prefs);
    this._now = now;
    this.chess = new Chess();
    this.captured = { w: [], b: [] }; // pezzi catturati DA quel colore
    this.result = null;               // null | {winner, reason} | {draw:true, reason}
    this.clock = new Clock({
      whiteMs: timeControl.initialMs,
      blackMs: timeControl.initialMs,
      incrementMs: timeControl.incrementMs,
      now,
    });
    this.clock.onFlag((color) => this._onFlag(color));
    this.clock.start('w');
  }

  // Mosse legali (verbose) per una casella, es. 'e2'.
  legalMoves(square) {
    if (this.result) return [];
    try {
      return this.chess.moves({ square, verbose: true });
    } catch (e) {
      return [];
    }
  }

  // Esegue una mossa. Ritorna {ok, san?, state?}.
  move({ from, to, promotion } = {}) {
    if (this.result) return { ok: false };
    const mover = this.chess.turn();
    let res;
    try {
      res = this.chess.move({ from, to, promotion });
    } catch (e) {
      return { ok: false };
    }
    if (!res) return { ok: false };

    if (res.captured) {
      const oppColor = mover === 'w' ? 'b' : 'w';
      this.captured[mover].push({ type: res.captured, color: oppColor });
    }

    this.clock.press(mover);
    this._checkGameEnd();
    return { ok: true, san: res.san, state: this.state() };
  }

  // Annulla l'ultima mossa: ripristina posizione, turno e cronologia,
  // NON restituisce il tempo consumato.
  undo() {
    if (this.chess.history().length === 0) return { ok: false };
    const undone = this.chess.undo();
    if (!undone) return { ok: false };
    if (undone.captured) {
      this.captured[undone.color].pop();
    }
    this.result = null;
    // Riporta l'orologio attivo al giocatore ora di turno, senza restituire tempo.
    this.clock.setActive(this.chess.turn());
    return { ok: true, state: this.state() };
  }

  _checkGameEnd() {
    if (this.result) return;
    const c = this.chess;
    if (c.isCheckmate()) {
      const winner = c.turn() === 'w' ? 'b' : 'w';
      this.result = { winner, reason: 'scaccomatto' };
    } else if (c.isStalemate()) {
      this.result = { draw: true, reason: 'stallo' };
    } else if (c.isThreefoldRepetition()) {
      this.result = { draw: true, reason: 'triplice ripetizione' };
    } else if (c.isInsufficientMaterial()) {
      this.result = { draw: true, reason: 'materiale insufficiente' };
    } else if (c.isDraw()) {
      this.result = { draw: true, reason: 'regola delle 50 mosse' };
    }
    if (this.result) this.clock.pause();
  }

  _onFlag(color) {
    if (this.result) return;
    const opp = color === 'w' ? 'b' : 'w';
    if (this._cannotMate(opp)) {
      this.result = { draw: true, reason: 'tempo scaduto (materiale insufficiente): patta' };
    } else {
      this.result = { winner: opp, reason: 'tempo scaduto' };
    }
    this.clock.pause();
  }

  // Verifica scadenza tempo del colore attivo (usato dalla UI/poll).
  checkTime() {
    this.clock.checkFlag();
    return this.result;
  }

  // true se il colore indicato non puo' in alcun modo dare matto
  // (re solo, K+B, K+N) -> regola della bandierina = patta.
  _cannotMate(color) {
    let pawns = 0, rooks = 0, queens = 0, minors = 0;
    for (const row of '87654321') {
      for (const file of 'abcdefgh') {
        const p = this.chess.get(file + row);
        if (!p || p.color !== color) continue;
        switch (p.type) {
          case 'p': pawns++; break;
          case 'r': rooks++; break;
          case 'q': queens++; break;
          case 'b': case 'n': minors++; break;
          default: break; // re
        }
      }
    }
    if (pawns > 0 || rooks > 0 || queens > 0) return false;
    return minors <= 1;
  }

  state() {
    const c = this.chess;
    return {
      fen: c.fen(),
      turn: c.turn(),
      inCheck: c.isCheck(),
      result: this.result,
      captured: { w: [...this.captured.w], b: [...this.captured.b] },
      history: c.history(),
      times: { w: this.clock.timeLeft('w'), b: this.clock.timeLeft('b') },
      active: this.clock.active,
    };
  }

  // Esporta la partita in formato PGN.
  pgn() {
    return this.chess.pgn();
  }

  serialize() {
    return {
      version: 1,
      timeControl: this.timeControl,
      history: this.chess.history(),
      fen: this.chess.fen(),
      remaining: { w: this.clock.timeLeft('w'), b: this.clock.timeLeft('b') },
      captured: this.captured,
      result: this.result,
      active: this.clock.active,
      prefs: { ...this.prefs },
    };
  }

  // Ripristina da JSON salvato. L'orologio riparte IN PAUSA: la UI
  // chiama clock.resume() al primo tocco ("Tocca per riprendere").
  static restore(json, now = Date.now) {
    const g = new Game({ timeControl: json.timeControl, now, prefs: json.prefs });
    g.chess = new Chess();
    for (const san of json.history || []) {
      g.chess.move(san);
    }
    g.captured = computeCaptured(g.chess);
    g.clock.remaining = { w: json.remaining.w, b: json.remaining.b };
    g.clock.active = json.active ?? g.chess.turn();
    g.clock._flagged = null;
    g.clock.paused = true;
    g.clock.lastTs = now();
    g.result = json.result || null;
    return g;
  }

  // Importa una partita da PGN. Orologi pieni (time control indicato) e in pausa.
  static fromPgn(pgnText, { timeControl = DEFAULT_TC, now = Date.now, prefs } = {}) {
    const g = new Game({ timeControl, now, prefs });
    g.chess.loadPgn(pgnText); // lancia se il PGN non e' valido
    g.captured = computeCaptured(g.chess);
    g.clock.pause();
    g.clock.active = g.chess.turn();
    g._checkGameEnd();
    return g;
  }
}
