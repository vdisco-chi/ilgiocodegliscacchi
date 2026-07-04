# ♟️ Il gioco degli scacchi

Un gioco di scacchi completo **pass-and-play** (due giocatori sullo stesso dispositivo),
scritto in **JavaScript puro senza dipendenze**. Tutte le regole ufficiali sono implementate
e verificate da test automatici. L'intero gioco è un **singolo file `index.html` autonomo**:
funziona anche completamente offline, senza server né richieste di rete.

## 🎮 Demo dal vivo

👉 **https://vdisco-chi.github.io/ilgiocodegliscacchi/**

*(il link è attivo dopo la prima pubblicazione su GitHub Pages)*

## ✨ Funzionalità

**Regole complete degli scacchi**
- Movimenti legali per ogni pezzo, con vincolo di non lasciare il re sotto scacco
- Scacco, **scacco matto** e **stallo** rilevati e segnalati
- **Arrocco** corto e lungo con tutte le condizioni
- Presa **en passant**
- **Promozione** del pedone con scelta del pezzo
- Patta per **ripetizione** (3 volte), **regola delle 50 mosse** e **materiale insufficiente**

**Controllo del tempo**
- Preset (Bullet 1′, Blitz 3′+2″, Rapid 10′, 15′+10″, 30′) e tempo personalizzato con incremento
- Due orologi con conto alla rovescia, cambio automatico al termine della mossa e aggiunta incremento
- Vittoria al tempo scaduto (patta se l'avversario ha materiale insufficiente)

**Interfaccia e usabilità**
- Design **responsive mobile-first**: la scacchiera resta sempre interamente visibile
- Controlli touch: tocca un pezzo, poi la casella di destinazione; mosse legali evidenziate
- **Rotazione dei pezzi** verso il giocatore di turno (opzione "gioca da solo")
- Turno corrente, orologi, pezzi catturati, **cronologia mosse** in notazione algebrica
- **50 lingue** disponibili (incluse lingue RTL: arabo, urdu, farsi, ebraico)
- **3 temi** di scacchiera (foresta, minimal, blu) e **effetti sonori** (mossa, cattura, arrocco…)
- Salvataggio della partita in corso, annulla ultima mossa, nuova partita e ritorno al menù

## 🏗️ Architettura

Zero dipendenze runtime. I moduli ES in `src/` vengono **inlinati** dentro
`templates/index.template.html` da `build.mjs`, producendo un unico `index.html` distribuibile.

```
src/
  chess.mjs      # motore: scacchiera, mosse legali, scacco/matto/stallo, patte
  clock.mjs      # orologi con incremento
  game.mjs       # stato partita, preferenze, salvataggio/ripristino
  i18n.mjs       # 50 lingue + rilevamento e fallback
  ui.mjs         # rendering, input, temi, audio, animazioni
templates/
  index.template.html   # scheletro HTML/CSS con segnaposto {{chess}}, {{ui}}, …
build.mjs        # inliner: genera index.html autonomo
tests/           # test con il runner nativo di node (node:test)
index.html       # ARTEFATTO generato — è il file servito
```

## 🚀 Esecuzione in locale

Nessuna installazione richiesta: apri **`index.html`** con un qualsiasi browser moderno.

## 🛠️ Sviluppo

Modifica i sorgenti in `src/` e/o il template, poi rigenera il file distribuibile:

```bash
node build.mjs        # oppure: npm run build
```

`build.mjs` verifica che nel bundle non restino segnaposto o `import`/`export` residui.

## ✅ Test

```bash
node --test tests/*.test.mjs        # oppure: npm test
```

I test coprono in particolare le situazioni critiche: scacco matto, en passant, arrocco,
promozione, patte e migrazione dei salvataggi.

## 📦 Deploy (GitHub Pages)

Il repo è servito da GitHub Pages dalla root del branch `main`. Per aggiornare dopo una modifica:

```bash
node build.mjs
git commit -am "descrizione modifica"
git push
```

GitHub Pages ricostruisce automaticamente il sito.

## 📄 Licenza

Nessuna licenza esplicita: tutti i diritti sono riservati all'autore (uso e riproduzione
non autorizzati). Contatta l'autore per eventuali richieste di riuso.
