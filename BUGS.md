# Bug da sistemare

## Aperti

(nessuno)

## Risolti

- **Tinta delle pellicole troppo forte su Nessuno; curve di C200 e Pro 400H diverse dalle schede Fuji** (v6.4). Stessa causa della
  X-Tra (v6.3). Misure in `eval/xtra/README.md`.

- **X-Tra 400 troppo verde su Nessuno, curve diverse dalla scheda Fuji** (v6.3). Tinta tarata attraverso gli scanner, che comprimono
  le ombre; curve del profilo di partenza sbagliate nelle ombre del blu. Misure in `eval/xtra/README.md`. C200 e Pro 400H: v6.4.

- **La dominante della pellicola tolta come fosse luce** (v6.2; dalla 6.0). AutoSetup (Frontier, Noritsu) e l'inversione di
  Nessuno leggevano la dominante del fotogramma dopo il carattere della pellicola. Ora la leggono rispetto al grigio della
  pellicola (`frontier.rs` `auto_setup`, `invert.js`). Misure in `eval/V4.md` 6.2.

- **Encoder JPEG vecchio dopo un aggiornamento** (v6.1; dalla 4.45). `stamp-version.sh` cercava `new Worker('export-worker.js')`
  in `app.js`, ma il worker era passato in `lib/encoder.js`: online partiva senza `?v=`, quindi il browser poteva usare quello in
  cache della versione prima. Ora prende il `?v=` del modulo che lo avvia, come gli altri worker; un worker senza `?v=` ferma il
  deploy.

- **Annulla toglieva due modifiche insieme** (v6.1). Il cambio di scanner e Auto aspettano il render in corso, ma il passo di
  annulla si salvava dopo un tempo fisso (60 / 400 ms): con un render lento finiva nella modifica dopo o si univa a quella prima.
  Ora si salva quando la modifica è applicata.

- **Libreria: una foto illeggibile decodificata all'infinito** (v6.1). Con un preset in attesa, il look in background la riprovava
  senza sosta (44 volte in 23 s) e le altre foto restavano senza anteprima. Ora si prova una volta; aprirla a mano riprova.

- **Dopo un errore grave del motore la foto successiva non si esportava** (v6.1). Aprire un'altra foto chiamava `free()` sul motore
  bloccato, che dava errore. Un solo punto lascia ora il motore (`dropEngine`, `app.js`).

- **Zip della Libreria sempre `gold200_…`** (v6.1), anche con altre pellicole. Ora `finally-cool-film_…`.

- **Striscia in alto sulle foto raw orizzontali** (v3.18). Più `writeTexture` in coda sulla stessa texture: a volte la
  prima striscia riceveva i dati della seconda (5 casi su 6 con l'ORF orizzontale in Chromium/SwiftShader). Ora
  `set_frame_rows` / `set_frame_rows_f16` fanno `queue.submit` dopo ogni striscia: 6/6 corretti, DNG, rotazione ed
  export ok.

- **Tramonti: l'arancio saturo virava al giallo** (v3.19). Non era il bilanciamento del bianco né l'esposizione: la
  colorimetria della scena coincide con la camera; è la catena pellicola + scanner a spostare i giallo-arancio di ~+5°
  (opponente). Fix nello scanner: banda calda per tinta, `warm_hue_shift` 6° + `saturation_warm` 0.2. Nuvola
  IDG_20261010_183007_728: 71°/80° → 65°/74° (camera 63°/67°). Costo: fogliame giallo-verde vivo −6% di croma (la vecchia
  banda lo spingeva; la carta Gold lo dava già troppo saturo).
