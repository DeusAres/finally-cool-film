# Versioni

Una voce per rilascio (la più recente in alto); misure e tarature in `eval/`.

- **v8.24**: **CineStill 50D e 400D.**
  - Sotto Altre, accanto alla 800T. Sono da luce diurna: toni caldi, e l'alone rosso-arancio attorno alle luci forti.
  - La 50D è la Kodak Vision3 50D senza lo strato nero sul retro: grana fine, da pieno sole.
  - La 400D è fatta sulla Vision3 250D, come dicono quasi tutte le recensioni; CineStill però non lo conferma.
  - Tutte e due sono **stime**, come la 800T: nessuna scansione vera su cui misurarle. L'alone si regola con Halation.
- **v8.23**: **DNG, NEF e ORF: le luci che sembravano perse tornano.**
  - In un cielo molto chiaro il sensore spesso satura due colori su tre. Prima lì mettevamo un bianco piatto; ora il colore rimasto ridà la forma a nuvole e foschia.
  - Si vede già senza toccare nulla. Con HT luci il cielo scende ancora.
  - Spariscono anche le bolle bianco-rosa in certi cieli azzurri. Dove tutti e tre i colori sono saturi resta bianco.
- **v8.22**: **Hyper Tone luci nuovo: niente aloni, e i bianchi hanno una forma.**
  - Il cielo accanto a una cresta o ai rami scende quanto il resto: sparisce il bordo chiaro che restava attorno.
  - Nuvole, pelo chiaro e stoffe bianche: le punte restano bianche e i lati in ombra si vedono. Nella foto di prova, sulle nuvole c'è metà contrasto in più.
  - Un cielo bruciato nel file resta bianco: prima diventava una macchia grigio-beige.
  - Le foto già modificate con HT luci cambiano un po'. Senza HT luci non cambia nulla.
- **v8.21**: **Due rifiniture per il computer.**
  - Con la scelta della pellicola aperta, un clic sul messaggio sopra la foto non la chiude più.
  - Libreria: i `.tiff` già sviluppati hanno la miniatura in Safari (non provato lì). Chrome non legge i TIFF: lì restano senza.
- **v8.20**: **Le etichette della barra non si toccano più.**
  - Tra un nome e l'altro resta sempre dello spazio, anche con i caratteri grandi: la barra scorre un po' di più.
  - Temperatura e Raddrizza hanno un nome più corto nella barra (Temp., Raddriz.). Nel comando e in Tutti restano interi.
- **v8.19**: **Rifiniture e pulizia.**
  - Con i caratteri grandi i nomi dei comandi non si spezzano più a metà parola: se manca posto, Azzera resta solo freccia.
  - Se nel rullino ci sono video, i comandi dicono "per tutti" e non più "per tutte".
  - Tolto codice mai usato: 17 funzioni del motore e la vecchia pagina `debugv3.html`. L'aspetto delle foto non cambia.
- **v8.18**: **Video: si ritrovano dopo una chiusura, e l'anteprima riparte subito.**
  - Se il telefono chiude la pagina, Riprendi ridà anche i video con le loro modifiche (fino a 300 MB, se c'è spazio libero). Di quelli più grandi tiene le modifiche: riapri lo stesso video e le ritrova.
  - L'anteprima mostra ogni fotogramma appena è pronto e aspetta meno dopo un tocco. Prima restava ferma finché non li aveva tutti e dodici.
- **v8.17**: **Video: cornici, bordo e Hyper Tone.**
  - Cornice nera, limata o limata grezza anche sui video. Intera e Perforata no: sono strisce da 35 mm per foto.
  - Bordo con colore e formato: per esempio un video in 9:16 con il bianco attorno. I video partono senza, e ricordano il loro separatamente dalle foto.
  - Hyper Tone sul Frontier, calcolato su ogni fotogramma. Nella prova non fa sfarfallare la luce. Con Hyper Tone acceso il salvataggio è più lento (circa metà tempo in più nella prova al computer).
- **v8.16**: **L'esposizione Auto segue la pellicola.**
  - Se cambi pellicola a foto aperta, Auto si aggiorna alla nuova: prima restava quella della pellicola di partenza. Si vede con poca luce: in una foto notturna, da Portra 800 a Ektar 100, erano 2,3 stop. Di giorno non cambia nulla.
  - Se avevi spostato tu Esposizione, lo scarto da Auto resta. Vale anche con preset, Incolla e Usa per tutte, e nell'anteprima mentre scorri le etichette.
- **v8.15**: **CineStill 800T: l'alone rosso attorno alle luci.**
  - Pellicola nuova, sotto Altre: è la Kodak Vision3 500T venduta senza lo strato nero sul retro. Senza quello la luce rimbalza sulla base e torna rossa attorno alle lampade.
  - Stessi colori, grana e nitidezza della 500T, 800 ISO. Si può leggere con Frontier e Noritsu, come fanno i laboratori con quella vera. La 500T resta com'era.
  - L'alone si regola con Halation. È una **stima**: scelto a occhio su foto notturne, senza una scansione vera su cui misurarlo.
- **v8.14**: **Rullino: copia e incolla le impostazioni, togli tutto.**
  - **Copia** e **Incolla** sotto il rullino e nel menu ••• della foto aperta: passano pellicola, scanner, effetti e bordo da una foto all'altra. Esposizione, ritaglio e rotazione restano di ognuna, come nei preset.
  - **Incolla su tutte** nel menu •••. Quello che copi resta anche per il rullino dopo.
  - Se i comandi dello scanner li aveva messi Auto, incollando Auto li ricalcola per la foto nuova.
  - Il menu ••• sta di nuovo in una schermata: le voci minori sono affiancate.
  - **Togli tutte** nel menu •••: si torna all'inizio, con Annulla. Dopo non c'è più niente da riprendere; gli originali non si toccano. Ora Togli vale anche per l'ultima foto rimasta.
  - Annullare dal rullino un cambio fatto su una foto sola non tocca più le altre che avevano lo stesso valore.
- **v8.13**: **I DNG di Indigo si aprono anche quando arrivano come TIFF.**
  - Un file `.tiff` (o dichiarato TIFF dal telefono) viene guardato dentro: se è un DNG si sviluppa come raw, con tutta la sua luce, uguale al file DNG.
  - Un TIFF vero, già sviluppato, resta un'immagine normale: si apre solo se il browser legge i TIFF.
- **v8.12**: **Auto dello scanner: non si inceppa più.**
  - Una foto aperta su una pellicola da cinepresa, una diapositiva o Nessuno si teneva i valori di Auto della foto prima; tornando a Frontier o Noritsu, Auto era acceso ma non la guardava più. Ora riceve i suoi.
  - Se dopo Auto muovi un comando a mano, un tocco su Auto rifà il calcolo. Prima lo spegneva soltanto, e sulla foto non cambiava niente.
- **v8.11**: **Le diapositive: Ektachrome 100 e Kodachrome 64.**
  - Sono tra le pellicole da cinepresa, per foto e video. Una diapositiva è già un positivo: niente stampa e niente scanner di laboratorio, si guarda proiettata (**Proiettore**).
  - **Ektachrome 100**: limpida, blu profondi. **Kodachrome 64**: calda, rossi e tramonti pieni.
  - Escono più scure delle altre e con i neri fondi: una diapositiva si espone per non bruciare le luci. Se serve, si schiarisce con **Esposizione**.
  - Luminosità, Magenta e Giallo muovono solo i toni medi: il nero e il bianco restano fermi.
  - I colori vengono dai dati delle pellicole, non da diapositive vere a confronto; quelli di Kodachrome, fuori produzione, sono segnati come stima.
- **v8.10**: **Auto dello scanner più svelto sulle foto difficili.**
  - Le foto che chiedevano più prove ne fanno circa un quarto in meno (in media da 25 a 18), con lo stesso risparmio di tempo. Misurato qui, non su iPhone.
  - I valori scelti sono gli stessi: identici in 168 prove su 168 (28 foto, Frontier e Noritsu, tre pellicole).
- **v8.9**: **Video: polvere e graffi da pellicola vera (Usura).**
  - Prima erano briciole e peletti troppo piccoli, che sul telefono non si vedevano. Ora granelli, scaglie e fibre hanno le forme e le misure della polvere delle foto, presa da scansioni vere.
  - Con **Cinema** metà dello sporco è chiaro (stava sul negativo) e metà scuro (sta sulla copia proiettata); con gli altri scanner è tutto chiaro.
  - Ogni tanto un **pelo resta incastrato nella macchina** e spunta nero da un bordo per qualche secondo: spesso in Super 8, di rado in 35 mm.
  - Le foto non cambiano. Un video con Usura mossa esce più sporco di prima; a 0 resta pulito.
- **v8.8**: **Tre nuove pellicole da cinema: Vision3 200T, Vision3 500T e Verita 200D.** (chiesto dall'utente)
  - **200T e 500T** sono fatte per le lampadine (3200 K). In interni e di notte pelle e bianchi restano naturali, dove una pellicola da giorno diventa arancione; al crepuscolo ombre e cielo vanno sul blu. La 500T ha più grana.
  - **Verita 200D** è da luce diurna, con un po' più di contrasto della 250D.
  - Si usano come le altre Vision3: Cinema o Nessuno, su foto e video. Un raw porta la luce misurata allo scatto. Un JPEG o un video è già bilanciato dal telefono, quindi su una T esce neutro: da Temperatura si sposta.
  - Curve e colori vengono dalle schede Kodak (profili spektrafilm); grana e nitidezza sono stime.
- **v8.7**: **Video: quello salvato tiene data, luogo e telefono della ripresa.**
  - Prima portava la data in cui lo sviluppavi e nessun luogo, quindi in Foto finiva lontano dagli altri scatti di quel giorno. Ora ha data, ora con fuso, posizione e modello del telefono dell'originale, come le foto.
  - Se l'originale non ha la data della fotocamera si usa quella del file. Il luogo c'è solo se c'era nell'originale.
  - I video già salvati non cambiano: vanno sviluppati di nuovo.
- **v8.6**: **Pellicole da cinema: ora si vedono come al cinema.** (proposto dopo la domanda dell'utente: "ha senso lo scanner con le pellicole da cinepresa?")
  - Con Vision3 50D e 250D la pagina Scanner ha due voci: **Cinema** (quella di partenza) e Nessuno. Cinema stampa il negativo sulla pellicola da proiezione Kodak 2383 e la proietta: neri pieni, luci pulite, cieli meno carichi, pelle calda. Vale per i video e per le foto.
  - Le luci della stampatrice si regolano da sole su ogni foto o video, come farebbe il tecnico del laboratorio. Luminosità, Magenta e Giallo le spostano a mano.
  - Un fotogramma di video costa quanto prima. Frontier e Noritsu non compaiono più con queste pellicole, che non leggevano comunque.
  - Foto, video e preset già salvati con una Vision3 restano com'erano, con Nessuno.
- **v8.5**: **Scanner: Tono ombre rifatto.** (seguito della 8.4)
  - **Soft** apre il dettaglio delle ombre e il nero resta nero. Prima aggiungeva grigio a tutta la foto e la velava.
  - **Hard** approfondisce le ombre senza tagliarle: a Hard 5 la parte in nero pieno passa in media dal 15 al 4 % della foto (otto foto di prova).
  - Mezzi toni chiari e luci non si muovono più con questo comando. A Normal le foto sono identiche a prima; quelle salvate con Tono ombre mosso, se riaperte, escono un po' diverse.
- **v8.4**: **Scanner: Densità e Gradazione rifatte, Auto più svelto.** (chiesto dall'utente: algoritmi degli scanner, soprattutto densità e gradazione)
  - **Gradazione**: Hard dà contrasto scurendo le ombre, non sbiancando il cielo. Prima a Hard 5 le luci salivano di 7,2 punti e tutta la foto si schiariva; ora salgono di 4,0 e sulla maggior parte delle foto la luminosità resta quasi ferma. In cambio Hard 5 chiude di più le ombre nelle foto già scure. Lo stacco è quasi lo stesso di prima, Soft anche.
  - **Densità**: in su apre le ombre come prima ma il cielo tiene il colore; in giù le ombre non si chiudono più nel nero (su una foto di scogli il nero passa dal 23,6 al 4,3 % dell'immagine).
  - Con i due comandi a 0 le foto sono identiche a prima. Quelle salvate con i comandi mossi, se riaperte, escono un po' diverse.
  - **Auto** prova meno combinazioni e sceglie gli stessi valori: su due foto di tre ci mette circa la metà. La tabella dei colori si rifà circa il 17 % più in fretta mentre giri un comando o cambi scanner (misurato qui, non su iPhone).
- **v8.3**: **Cornice Limato grezzo: più sottile e più curata.** (segnalato: "troppo grezzo e largo in alcuni punti")
  - I lati larghi sono quasi dimezzati (il più largo da 0,93 a 0,56 mm sulla pellicola), i denti e il gradino sono più bassi della metà, l'inclinazione è più leggera. I quattro lati restano diversi e i confini sfocati come prima.
  - La luce dei fori non si intravede più: ora il nero si ferma prima.
- **v8.2**: **Video in 35 mm cinema: niente più immagine storta e tagliata in diagonale.** (segnalato con uno screenshot e il video)
  - Con certe larghezze di ritaglio Safari leggeva male le righe del fotogramma, e ognuna scivolava di 2 px rispetto a quella sopra. Con un video 4K succedeva sempre in 35 mm cinema. Ora la larghezza è sempre una che Safari legge giusta.
  - I video sviluppati con quel difetto vanno rifatti.
- **v8.1**: **Video: l'anteprima che si muove non è più sfocata.** (segnalato: "è normale così tanta sfocatura?")
  - Era preparata a 640 px e lo schermo la ingrandiva 2,4 volte. Ora è grande come il fotogramma fermo, con la stessa nitidezza e la stessa grana. Parte un po' dopo, perché i fotogrammi si rileggono invece di tenerne una copia in memoria.
  - Il video finito non cambia: era già nitido.
- **v8.0**: **I video entrano nell'app.** (richiesta: "uguale a quello che abbiamo sulla nostra app per le foto")
  - Un video si apre come una foto e si sistema prima, con gli stessi comandi: pellicola, ritaglio, formato, rotazione, luce, colori, effetti. Al posto della foto ferma gira un pezzetto del video; si ferma mentre tocchi qualcosa e poi riparte.
  - Tre comandi solo suoi. Formato (Super 8, 16 mm, 35 mm cinema, 35 mm foto) cambia grana, lente, forma del quadro e velocità; Usura fa ballare il quadro, tremare la luce e aggiunge polvere e graffi; Punto sceglie il momento che vedi.
  - "Sviluppa il video" lo fa tutto, fino a 1080p e con il suo audio, e poi si salva. Si può fermare. La pagina va lasciata aperta.
  - Due pellicole da cinema, Kodak Vision3 50D e 250D, anche per le foto. Frontier e Noritsu non le leggono: con loro lo scanner è Nessuno, e quello di prima torna con una pellicola da foto. Grana e nitidezza sono stime, prese dalle Portra 160 e 400.
  - Per ora sui video non ci sono Polvere, cornici, bordo e Hyper Tone, "Tutte le foto" li salta, e dopo aver chiuso la pagina un video va riaperto (tenerne una copia occuperebbe centinaia di MB). Uno già sviluppato e non salvato invece resta lì, e si salva alla riapertura. La vecchia pagina di prova porta qui.
- **v7.29**: **Cornice nuova, Limato grezzo.** (richiesta con una foto pubblicata da Kodak come esempio)
  - Come una mascherina limata a mano: nero più largo del Limato, quattro lati di spessore diverso, un'estremità dentellata con un gradino. Le misure vengono dall'esempio, un po' più pulite.
  - I confini sono sfocati come là: quello della foto è circa sei volte più morbido che nelle altre cornici, quello esterno è più o meno nitido lungo il giro.
  - Una rotazione leggerissima dell'apertura (da 0,1 a 0,3 gradi) e un filo di luce calda che entra dal bordo, un velo anche sulla foto: diversi per ogni foto, sempre gli stessi per la stessa.
  - Dal lato più largo si intravede la luce dei fori. Con la luce infiltrata accesa, attraversa anche questo bordo.
- **v7.28**: **La luce infiltrata attraversa tutta la pellicola, e due piccoli difetti dell'app.**
  - Con Pellicola intera, Bordo nero e Carrier limato la luce infiltrata si fermava di netto dove finisce la foto. Ora continua sul bordo, sopra scritte e codici, con lo stesso colore; i fori restano neri, perché lì la pellicola non c'è. In bianco e nero la luce è bianca. Nella Perforata c'era già: la foto arriva fino al taglio.
  - Il colore sul bordo è misurato sul nero dell'app a ogni dose di luce, su quattro pellicole a colori e sulla Tri-X.
  - I raw che l'app non sa leggere (Sony ARW, Canon CR2 e CR3, Fujifilm RAF e altri) lo dicono in italiano, con la marca e cosa fare: convertirli in DNG.
  - Con il testo del telefono ingrandito i nomi degli strumenti non si accavallano più e si leggono interi. A dimensione normale non cambia niente.
- **v7.27**: **Le foto del telefono partono da una macchina a pellicola: formato 3:2 e obiettivo.** (dalla giuria cieca)
  - Il telefono scatta in 4:3, con gli angoli già schiariti dal suo software. Il 35 mm è 3:2, e gli angoli li ha più scuri. Ora queste foto si aprono ritagliate al centro in 3:2, con Vignettatura 45 e Aberrazione 60 già accese.
  - Il ritaglio non è definitivo: Ritaglia > Originale riporta tutta la foto. Vignettatura e Aberrazione si abbassano fino a 0 dai loro comandi; Azzera torna a come la foto si è aperta.
  - Foto delle fotocamere, foto già tagliate (il ritaglio) e foto che avevi già modificato restano come sono. Il telefono si riconosce dai dati di scatto: una foto passata da una chat, che li perde, si apre intera.
  - Girando una foto, il nome del formato di ritaglio gira con lei (restava 2:3 su una foto orizzontale).
- **v7.26**: **Raw più leggeri per il telefono, Esposizione più pronta.** L'aspetto delle foto non cambia.
  - Esportare un raw da 12 MP usa circa metà della memoria (picco 292 -> 151 MB, misurato qui e non su iPhone): i colori si ricostruiscono a strisce, l'immagine intera non esiste più. Meno anche per l'anteprima (253 -> 208 MB) e per i raw nel rullino (14 -> 7 MB l'uno).
  - Il primo tocco su Esposizione non fa più lo scatto: le due misure dello scanner che lo causavano si fanno prima, a foto ferma.
  - Via il codice morto: la vecchia uscita Display P3, conti scritti due volte, opzioni che nessuno usava.
- **v7.25**: **Raw: niente più chiazze bianco-azzurre dentro nuvole e tramonti arancioni.** (dal giurato, su una foto del telefono)
  - Dove il sensore satura rosso e verde l'app metteva bianco puro. Ma se il blu è ancora misurato, ed è basso, lì la luce è arancione per forza: ora il colore resta quello della nuvola intorno.
  - I cieli coperti bruciati e le magliette bianche restano bianchi come prima.
- **v7.24**: **Raw delle fotocamere (NEF, ORF, alcuni DNG): foglie e pelle non più impastate.** (dai giurati: "dettaglio lavorato dal software")
  - L'app scambiava questi raw per JPEG del telefono e ne puliva il colore su una zona tre volte più larga del dovuto: i verdi diventavano una macchia sola, la pelle una tinta sola. Ora tornano i verdi diversi, i riflessi e i rosa.
  - I DNG con i dati di rumore dentro (come quelli dell'iPhone) e i JPEG non cambiano.
- **v7.23**: **Frontier: i blu scuri restano blu, senza chiazze.** (notato da un giurato su una maglietta)
  - Una regolazione a occhio della vecchia versione scaldava i grigi-blu scuri e scambiava per grigi anche i vestiti blu: blu sulle spalle, grigio sulla schiena. Sulla pellicola la chiazza non c'è, quindi la regolazione è stata tolta.
  - Anche asfalto bagnato e colline in ombra escono un po' più freddi. Pelle e cieli restano praticamente uguali; Noritsu e Nessuno non cambiano.
- **v7.22**: **Raw Nikon (NEF): via il velo lilla da rocce, muri e grigi.** (dalla quarta giuria cieca)
  - L'app dà alla pellicola la luce della scena, letta dal bilanciamento del bianco della macchina. Sui NEF usciva quasi sempre più magenta di qualunque luce del giorno, e la pellicola la prendeva per vera. Ora il limite è la luce del giorno.
  - Le foto del telefono (DNG), gli ORF e i JPEG restano identici: lì la lettura era già giusta, e il viola di un tramonto è vero.
- **v7.21**: **Grana: più puntini gialli e blu, meno forza dove era troppa.** (dalla terza giuria cieca; misurato su 9 pellicole, due macchine)
  - Lo strato della pellicola che vede il blu ha i cristalli più grossi. Da noi i tre strati erano uguali, e la grana mescolava soprattutto verde e magenta. Ora le proporzioni sono quelle delle scansioni Noritsu vere.
  - Su quasi tutte le pellicole la grana era un po' troppo forte sul Noritsu: ritarata, pellicola per pellicola. Il bianco e nero non cambia.
- **v7.20**: **Nessuno: verdi meno acidi, cieli meno viola.** (misurato su un rullino Gold 200 vero e sulle stesse scene in digitale)
  - Il nostro negativo separava troppo il blu dal giallo, circa un quinto più della pellicola vera. Ora no: si vede su foglie al sole, cieli e cespugli; pelle e grigi restano quasi fermi.
  - Vale per tutte le pellicole a colori tranne la Phoenix, così le differenze fra l'una e l'altra restano. Su Frontier e Noritsu non cambia niente: erano già tarati sulle tavole vere.
- **v7.19**: **La grana ha il suo colore, come sulle scansioni vere.** (dalla seconda giuria cieca: "grana appoggiata sopra, quasi senza colore")
  - Nella pellicola ogni strato ha i suoi grani, quindi la grana mescola puntini di tinta diversa. La nostra era quasi grigia: aveva fra metà e due terzi del colore misurato sulle scansioni Noritsu vere.
  - La forza della grana non cambia. A foto intera si nota poco, ingrandendo sì. Il bianco e nero resta uguale.
- **v7.18**: **Le foto poco esposte non virano più al magenta.** (trovato provando l'app con raw di reflex, per la giuria cieca)
  - Raw di reflex e mirrorless: con ISO alti e diaframma chiuso (per esempio f/7.1 nell'ombra di un bosco) la pellicola riceveva fino a 2 stop in meno del giusto e i colori si rompevano, soprattutto su Nessuno.
    Ora l'app fa come un fotografo a pellicola: apre il diaframma fino a f/2.8. Le foto del telefono non cambiano, hanno già il diaframma aperto; le notti restano notti.
  - Ultramax 400 sul Noritsu: le ombre, e tutta la foto se poco esposta, prendevano un velo magenta che sulle scansioni vere non c'è. Ora sono neutre.
- **v7.17**: **Frontier: le foglie in ombra sono verde scuro, non più gialle.** (obiettivo dell'utente: "voglio tutto non distinguibile da analogica")
  - Nelle scansioni Frontier vere il verde si raffredda andando verso l'ombra. Il nostro restava dello stesso verde-giallo dalla luce all'ombra: era una regolazione a occhio della vecchia versione, ora tolta.
  - Si vede su siepi, boschi e controluce; pelle, cielo, grigi e prati al sole restano come prima. Noritsu e Nessuno non cambiano.
- **v7.16**: **Noritsu: in controluce il soggetto si vede.** (dalla giuria cieca di esperti di pellicola, chiesta dall'utente)
  - Con un cielo grande e chiaro lo scanner teneva buio il soggetto e il cielo restava grigio. Ora schiarisce di più, come farebbe un laboratorio.
  - Cambiano solo le foto con un cielo o una zona molto chiara: su otto di prova, cinque; le altre tre sono identiche. I tramonti escono un po' più chiari: se serve, Densità giù.
  - Sulle scansioni Noritsu vere l'errore medio resta lo stesso (`eval/giuria/`).
- **v7.15**: **Light leak: la luce entrata nella macchina.** (utente: "dobbiamo includere anche i light leaks")
  - Effetti > Light leak. È luce che arriva sulla pellicola prima dello sviluppo: ogni pellicola e ogni scanner la rendono a modo loro (in bianco e nero è bianca). Rossa dove è poca, arancio e gialla dove è tanta.
  - Cinque forme prese da 20 foto vere: Banda, Vampata, Bordo, Fori (la luce dalle perforazioni), Angolo. Il tasto passa alla prossima, ogni volta diversa per posto, forza e colore; ogni foto ha le sue. Gira con la foto ed è la stessa nel file salvato.
  - Di base è spenta: le foto già fatte non cambiano.
  - Il primo cambio di scanner non aspetta più: Hyper Tone, preparato a riposo dalla 7.14.1, su Chrome finiva dentro lo sviluppo dopo (qui da 1,3 a 0,2 s).
  - Il log dice subito, all'avvio, che la pagina prima si era chiusa: se si richiude mentre parte, la riga resta.
- **v7.14.1**: **Hyper Tone è pronto prima di usarlo, e il log dice cosa stava succedendo quando la pagina si chiude.**
  - I due log di chiusura su iPhone finiscono nello stesso punto: uno sviluppo con Hyper Tone appena acceso. La prima volta preparava anche il suo programma grafico in mezzo allo sviluppo (qui 2,9 s contro 0,7): ora lo fa prima, a riposo.
  - Da provare su iPhone: non è provato che la causa sia questa, qui la chiusura non si riproduce.
  - Log tecnico: scrive cosa stava facendo la pagina quando si è chiusa (pellicola, scanner, valori), o se era ferma. Prima lo diceva solo a schermo, e nel testo copiato mancava.
- **v7.14**: **Limato preso da una stampa vera.** (utente: "prendi esempio da qualcosa di esistente")
  - La forma è misurata sul portanegativi limato di una stampa di Mark Cohen del 1974: ogni lato è un cuneo inclinato, con uno scalino dove la lima è ripassata e a volte un tratto rosicchiato. Cambia da una foto all'altra.
  - Il nero medio è 0,75 % (era 0,25 %: su una foto grande non si vedeva). Lo Spessore va da 0,2 a 1,5 %; quello scelto prima riparte da 0,75 %.
- **v7.13**: **Limato: una limatura vera.** Rifatta sulle misure di stampe d'epoca (Winogrand, Cohen).
  - Ogni lato ha il suo spessore: uno quasi a filo, uno pesante. Pochi tagli lunghi e dritti, qualche scalino dove la lima è ripassata, a volte un punto rovinato vicino a un angolo.
  - Il bordo verso la foto non è più pulito: ha intacchi e ruvidità, e angoli meno tondi. Lo spessore medio resta quello scelto (0,25 %).
- **v7.12**: **Istogramma sulla foto, in alto a sinistra.** Sul telefono non occupa più una riga sopra i comandi: quello spazio torna alla foto. Mentre scorri le pellicole si toglie di mezzo.
- **v7.11**: **Istogramma: si accende dal menu ⋯.**
  - Sul telefono c'era già, ma solo toccando il numero di un valore. Acceso, resta sopra i comandi anche per le foto dopo, finché non lo nascondi.
- **v7.10**: **Cornici Intera e Perforata: le scritte stanno fuori dai fori, come sulla pellicola vera.**
  - Dal bordo verso la foto: scritte, fori, foto. Prima erano tra i fori e la foto. Posizioni prese da un negativo Portra 400 vero.
  - Sotto ci sono anche il codice a barre, il numero piccolo del mezzo fotogramma e la freccia lunga. Il codice cambia con la pellicola e col numero, ma non è quello ufficiale della marca.
- **v7.9**: **Cornice Intera: la pellicola è tagliata subito dopo la foto, niente più blocchi neri sopra e sotto.**
  - È il fotogramma ritagliato dal rullino, con i suoi 8 fori interi per lato. Prima la pellicola vuota si allungava per tenere le proporzioni della foto.
  - Per averla in 3:4, 4:5 o 1:1: Bordo > formato, oppure salva con Instagram. La foto resta intera e più grande di prima.
  - Tolto «Tutte le scritte»: serviva solo sulla pellicola vuota.
- **v7.8**: **Cornice Perforata: fori e aloni come sulla pellicola vera, non più puliti e tutti uguali.**
  - Aloni: la luce esce dai fori, più da uno che dall'altro, entra nella foto a lingue, va dal rosso all'arancio chiaro dove è forte, ed è diversa sopra e sotto. Prima era una sfumatura dritta, uguale sui due lati.
  - Fori (anche in Intera): ognuno un filo diverso per posto, forma e angoli, qualcuno consumato, col bordo tagliato che prende luce. Ogni foto ha i suoi, e il file salvato ha quelli che vedi.
- **v7.7**: **Più fluida con Frontier e Noritsu.**
  - Mentre giri Esposizione, Halation o i comandi dello scanner la tabella dei colori si rifà più piccola: con Esposizione i fotogrammi più lenti passano da 117 a 33 ms (misurato qui, non su iPhone). Appena ti fermi torna quella piena: la foto ferma e quella salvata sono identiche a prima.
  - Il foglio dei provini non sviluppa miniature finché scorre, anche quando corre da solo.
  - Passando alla foto accanto il motore non si ricostruisce più.
- **v7.6**: **Meno memoria quando salvi: il momento in cui l'iPhone può chiudere la pagina.**
  - Una foto da 24 MP (quelle dell'iPhone 15) si legge a strisce anche quando va ridotta: il picco scende da 486 a 368 MB (misurato qui, non su iPhone). La foto salvata è la stessa (al più 2 livelli su 255 su qualche pixel).
  - «Tutte le foto» non legge più un file mentre sta ancora leggendo una miniatura, e aprire un'altra foto dallo zoom lascia prima quella grande.
  - Rullino di raw: le miniature in memoria hanno un tetto (32 MB; con dodici raw arrivavano a 170).
- **v7.5**: **Quello che togli si può riprendere.**
  - Rullino: se togli più foto di fila, un solo Annulla le ridà tutte, con le loro modifiche. Prima tornava solo l'ultima.
  - All'apertura: se c'era un rullino da riprendere e scegli un'altra foto, «Torna a prima» te lo ridà. Prima spariva in silenzio.
  - Preset: se ne salvi uno con un nome che c'è già, Annulla rimette quello di prima.
  - Computer, Libreria: Annulla anche dopo Canc.
- **v7.4.1**: **«Solo questa foto» non salva più un'altra foto.** Nel rullino, con in mano una foto che non si apre, salvava l'ultima aperta prima. Ora il tasto è spento e dice perché.
- **v7.4**: **Ogni comando dice dove va, e ha lo stesso nome dappertutto.**
  - Temperatura: un fiocco e una fiamma al posto di − e +. Prima il + scaldava la foto ma abbassava il numero.
  - Raddrizza: − e + da un decimo di grado; la rotella è due volte più fine e resta dove la lasci.
  - Rullino: se le foto hanno pellicole o scanner diversi, in alto c'è scritto di quale foto sono («Pellicola · foto 3»).
  - Nomi: «Temperatura» ovunque (era anche «Luce» e «Temperatura luce»), «Normal» per tutte le posizioni neutre dello scanner, i consigli senza parole accorciate.
- **v7.3.2**: **Annulla e i numeri dicono sempre il vero** (trovati dal criticone).
  - Rullino: quello che dai a tutte le foto si annulla da qualunque foto, anche da una che non avevi ancora aperto. Prima Annulla lì era spento.
  - Mentre una foto si apre l'Esposizione resta a 0: per un attimo mostrava un numero che non era il suo.
  - Bordo: la scala conta 0, 1, 2, 3% invece di 2,25 e 3,5.
  - Auto dello scanner: niente più messaggio sopra la foto, è già scritto accanto al tasto.
- **v7.3.1**: **Le rotelle scorrono più fluide.**
  - Cursori: la rotella si disegna prima, la foto segue. Girando l'Esposizione i fotogrammi lenti passano da 50 a 17 ms (misurato qui, non su iPhone).
  - Ghiera delle pellicole: circa un terzo di lavoro in meno per ridisegnare i nomi.
- **v7.3**: **I cursori sono una rotella, e partono tutti da 0.**
  - Telefono: il segno resta fermo al centro e la scala gli scorre sotto, come una rotella vista di taglio. Se la lasci mentre gira va avanti un poco; due tocchi per azzerare. Anche Raddrizza e Bordo.
  - I valori partono da 0 o da 1×: Esposizione conta da quella automatica della foto, Grana da quella della pellicola (1× era 2,20×). Le foto e i preset già fatti non cambiano. La temperatura resta in kelvin.
  - Ghiera delle pellicole: tra un colpo e l'altro non si prepara più niente.
- **v7.2.2**: **Ghiera: mentre gira non si crea più niente.**
  - Le anteprime restano pronte su tele fisse; prima ogni etichetta attraversata decomprimeva di nuovo una foto, e più scorrevi veloce più memoria si accumulava.
  - Le etichette che passano in un lampo non cambiano la foto: cambia da quella su cui rallenti. Le anteprime si liberano quando chiudi la scelta.
- **v7.2.1**: **Ghiera: molto meno lavoro quando la giri veloce (la pagina si chiudeva).**
  - La pellicola è sviluppata una volta sola, quando la ghiera si ferma davvero: prima bastava una sosta di un attimo. L'anteprima si vede comunque subito.
  - Una sola immagine sopra la foto, prima una per ogni etichetta attraversata; le scritte non si animano mentre gira.
  - Da provare su iPhone: la chiusura non si riproduce sul computer.
- **v7.2**: **Scelta della pellicola: la foto grande, le etichette sotto come una ghiera.**
  - La foto resta in mano a mezzo schermo e cambia mentre giri: le etichette scorrono, quella al centro si apre, e quando si ferma è scelta. Le anteprime si preparano da sole, dalla più vicina; con più foto si passa all'altra con un dito di lato.
  - Le pellicole sono per marca: Kodak, Fujifilm, Ilford, Altre in alto saltano alla loro prima.
  - Sotto si passa tra Pellicola, Scanner e Preset, dal nome o scorrendo di lato; gli scanner sono etichette anche loro.
  - Computer: passando il mouse su un'etichetta la foto la mostra.
- **v7.1**: **Pellicole: si scorrono col dito, si applicano quando lo alzi.**
  - La fascia sotto il dito si apre e le altre le fanno posto. Finché tieni il dito giù non si sviluppa niente; se esci dalla lista resta la pellicola di prima.
- **v7.0**: **Interfaccia nuova: il rullino come un provino a contatto, le pellicole come etichette.**
  - Le foto stanno su un provino nero, già sviluppate, con quella in mano cerchiata a matita rossa. Pellicola e scanner scelti da lì valgono per tutte, e Annulla li toglie da tutte.
  - Ogni pellicola è una fascia col suo colore e il suo carattere, in Colore e Bianco e nero; le tue foto restano sopra mentre scegli.
  - Foto aperta grande, con un comando alla volta sul righello; «Tutti» apre tutti i comandi con i loro valori. Una correzione è di quella foto finché non tocchi «Usa per tutte».
  - «Salva» fa il file di una foto o di tutto il rullino, ognuna con le sue correzioni. Se la pagina si chiude, il rullino si riprende com'era.
  - Computer: provino, foto e comandi in un'unica schermata, su fondo chiaro o scuro.
- **v6.30**: **Transizioni: ogni passaggio si segue con l'occhio, e un tocco non aspetta mai.**
  - La foto si sviluppa sotto i tuoi occhi; pellicola, scanner e preset sfumano da un'immagine all'altra; rotazione, ritaglio, zoom e Cornice si muovono con la foto. Nessuno sviluppo in più.
  - Fogli: seguono il dito e si chiudono anche con un colpetto. Libreria: la foto esce dalla sua cella e ci rientra.
  - Tutto tra 150 e 300 ms e interrompibile. Meno lavoro per il telefono: via la sfocatura dai pannelli. Con «Riduci movimento» restano solo brevi dissolvenze.
- **v6.29**: **Telefono: più foto insieme, un look per tutte, un solo salvataggio.**
  - «Più foto insieme» nella schermata iniziale: scegli il look sulla prima, poi Esporta > «Tutte e 10 le foto». Con una foto già aperta: Esporta > «Altre foto con questo look».
  - Ogni foto tiene la sua esposizione (e il suo Auto dello scanner, se acceso). Alla fine un solo «Salva nelle Foto»; la foto di partenza torna com'era, con i suoi Annulla.
  - Una foto che non si apre viene saltata e detta per nome. «Ferma» tiene quelle già pronte. Se la pagina si chiude a metà, le foto già pronte si salvano al riavvio.
- **v6.28**: **Auto dello scanner e Bordo a formato: i difetti trovati provandoli a fondo.**
  - Auto riconosce notti e tramonti anche nelle foto JPEG e HEIC, dai dati di scatto: il nero resta nero. Se il file non li ha, decide solo dall'immagine, come prima.
  - Auto dice cosa ha fatto con parole normali: «Su questa foto ho aperto le ombre e schiarito i mezzi toni».
  - Telefono: con un formato del Bordo il foglio si vede intero sopra i comandi; un 9:16 finiva per metà sotto il pannello.
- **v6.27**: **Cornice: sul bordo c'è scritto il nome della tua pellicola.**
  - Intera e Perforata: tra i numeri si legge la pellicola scelta (GOLD 200, PORTRA 400, HP5 PLUS…), stampata come il resto, e cambia con lei.
  - Il numero del fotogramma si sceglie, da 0 a 36, accanto ai colori dei fori. Si annulla, resta per le foto dopo ed entra nei preset.
- **v6.26**: **Il Bordo porta la foto al formato del post, senza tagliarla.**
  - In Trasforma > Bordo un menu: Foto (com'era), 1:1, 4:5, 3:4, 9:16. Il bordo cresce sui due lati che servono, del colore scelto, con o senza Cornice; la foto resta intera, al centro
    e a piena risoluzione. Si annulla, resta per le foto dopo ed entra nei preset. Il file IG resta il suo 1080 × 1440.
  - File grandi con molta cornice o bordo: l'esportazione sceglie il JPEG che usa meno memoria guardando il file intero, non solo la foto.
  - Interfaccia: «Esporta» intero sui telefoni da 360 px; sul computer il nome del formato di Ritaglia non sta più sotto i tasti.
- **v6.25**: **Scanner: Auto regola i comandi al posto tuo, foto per foto.**
  - Nuovo tasto Auto nello Scanner (Frontier e Noritsu). Sviluppa la foto in piccolo con pochi valori diversi e sceglie Hyper Tone, Tono luci, Tono ombre, Gradazione e Densità
    quanto basta perché neri, mezzi toni e bianchi cadano dove li hanno 20 scansioni vere di un Frontier. Dice cosa ha mosso; ogni comando resta tuo.
  - Resta acceso: vale per ogni foto che apri dopo e quando cambi scanner o pellicola, finché non muovi quei comandi a mano. Spento, tornano a 0.
  - Una foto già a posto non viene toccata. Notti e tramonti (dai dati di scatto) tengono il loro buio.
- **v6.24**: **Cornici: seguono la pellicola e il Bordo.**
  - Pellicole in bianco e nero: cornice nera neutra, scritte e luce di bordo bianche (erano ambra e arancioni anche su Tri-X).
  - Intera: attorno alla pellicola c'è il colore del Bordo (prima una fascia bianco sporco sua, dentro il bianco del Bordo).
  - Bordo nero: ha il suo Spessore, da 0,25 a 3 % (default 0,5 %, com'era).
  - Perforata: la luce di bordo ha la grana della pellicola, niente più righe sul cielo. Limato: il taglio non finisce più tranciato dritto dove la lima va a fondo.
- **v6.23**: **La polvere che vedi è quella che salvi.**
  - Ogni volta che una foto si riapriva (Libreria, esportazione di gruppo) la polvere veniva sorteggiata di nuovo: il file poteva averne una diversa da quella vista. Ora è
    della foto, come la grana, finché non premi Mescola; e Mescola resta con le modifiche della foto e si annulla.
  - Un preset o un Annulla che cambiava insieme pellicola e polvere lasciava sullo schermo la polvere di prima (il file era giusto).
  - **Libreria: Polvere, Cornice e Bordo si perdevano ricaricando la pagina** se erano l'ultima cosa cambiata (non fanno risviluppare la foto, e solo allora si salvava).
    Ora si salvano appena li cambi; lo stesso per Riprendi sul telefono.
- **v6.22**: **Texture, Chiarezza e Nitidezza: ognuna il suo lavoro, senza gonfiare il rumore.**
  - Chiarezza partiva dal singolo pixel: a +100 alzava il dettaglio più fine (×1,82) più di Texture (×1,73) e il rumore ×2,1. Ora lavora sulle zone (da ~0,2 a 4 mm del
    fotogramma, ×1,3-1,9 come prima) e lascia il dettaglio dov'è (×1,00): cieli e muri puliti. A −100 ammorbidisce i toni senza cancellare foglie e pelo.
  - Nitidezza era già al massimo a 50: ora cresce lungo tutto il cursore. A 100 è quella di prima, a 50 la metà.
  - Texture e Nitidezza conoscono il rumore della foto (`web/lib/grit.js`: misurato sulle sue zone più lisce, anche per JPEG, ORF e NEF) e lo lasciano stare. ORF rumoroso a
    +100, zone lisce: Nitidezza ×1,53 -> ×1,14, Texture ×1,70 -> ×1,41 (è asfalto: un po' è vera texture); dettaglio ×1,37 -> ×1,25 e ×1,26 -> ×1,24. Foto pulite: come prima.
- **v6.21**: **Effetti: nessun comando morto, doppio o invisibile.**
  - Il cursore Falloff non faceva niente con Vignettatura e Aberrazione spente: ora è il tasto al centro di Vignettatura (Morbida, Media, Netta), spento finché
    non c'è vignettatura. Foto e preset salvati con un valore intermedio lo tengono. Azzera rimette a posto tutti e due.
  - Polvere: oltre 30 arrivano granelli e pelucchi che si vedono anche sullo schermo del telefono (a 100 quasi non si notava). Fino a 30 è identica a prima.
  - Mescola, che cambia la disposizione della polvere, c'era solo nell'interfaccia classica: ora è in Polvere.
  - Un'icona diversa per ogni strumento (tre avevano la stessa) e tutti e sei sullo schermo senza scorrere.
- **v6.20**: **Riprendi da dove eri**, sul telefono.
  - Se iOS chiude la pagina (memoria finita, o l'app lasciata in secondo piano) la foto e le modifiche non si perdono più: alla riapertura trovi «Riprendi», con la
    foto com'era, la pellicola, lo scanner e tutto l'Annulla. La ✕ la mette via.
  - Si tiene solo l'ultima foto, nella memoria del browser: non esce dal telefono. Non si riapre da sola, così una foto troppo pesante non richiude la pagina a ogni avvio.
- **v6.19**: **La temperatura dice la luce vera della foto.**
  - Con un raw la pellicola riceveva già la luce misurata allo scatto, ma il cursore Luce scriveva sempre 5500 K. Ora mostra quella della foto, e da lì ti sposti.
  - I JPEG non portano la misura: per loro resta 5500 K. I colori delle foto non cambiano.
- **v6.18**: **I verdi-ciano del Frontier, e una tabella sola.**
  - **Frontier**: turchesi e verdi acqua molto accesi erano 8-13 gradi troppo verdi su sei Kodak; ora girano verso il ciano come sulla macchina vera (campioni mai usati per la
    taratura: errore da 4,4-4,5 a 3,3-3,7; pellicole Fuji da 7,0-7,7 a 5,1-5,3). Gli altri colori restano: la maggior parte delle foto cambia poco o niente.
  - **Nessuno**: bianco e nero della foto si misuravano con una tabella della scansione più grossolana di quella che poi sviluppa la foto; ora è la stessa. Le ombre si spostano di
    un soffio (al massimo circa 1 unità sulle foto di controllo).
  - Anche gli strumenti di misura leggono la tabella dell'app: tarature rimisurate, restano valide.
- **v6.17**: **Quello che chiedi non si perde**, neanche con la rete lenta o mentre la foto si sviluppa.
  - Una pellicola o un preset scelti un attimo prima di passare a un'altra foto restano alla foto giusta (la pellicola andava persa o finiva sull'altra).
  - Tocchi un'altra pellicola e torni subito a quella di prima: resta quella di prima (arrivava l'altra).
  - Un cursore mosso mentre la foto si sviluppa si può annullare, e Azzera non lo prende più per il punto di partenza.
  - Un file che non si apre non cancella più l'Annulla della foto sullo schermo.
  - Se un'esportazione non riesce, il file di prima non ancora salvato torna disponibile.
  - Computer: «Esporta» di gruppo durante un'altra esportazione lo dice, invece di saltare le foto.
- **v6.16**: **L'obiettivo prima della pellicola, senza tinte sue.**
  - **Vignettatura**: niente più angoli arancioni. Scuriva già la luce prima della pellicola, ma aggiungeva anche una deriva calda (più rosso, meno blu, un'idea di
    vetro vecchio) che la pellicola raddoppiava. Ora toglie solo luce: un angolo grigio resta grigio su Nessuno (giallo da 3,9 a 0,6 a cursore pieno); il colore che
    resta con gli scanner è quello della pellicola meno esposta.
  - **Aberrazione**: le frange arrivano intere alla pellicola. La pulizia del rumore colore passava dopo l'obiettivo e ne cancellava la metà esterna; ora passa prima.
  - Con i due cursori a zero le foto sono identiche.
- **v6.15**: **Più leggera e più pronta, foto identiche.**
  - **Memoria**: il motore occupa 21 MB invece di 54; modifiche ed esportazioni ripetute riusano quasi tutto quello che prima ricreavano ogni volta (quasi 900 oggetti
    sulla scheda video alla prima esportazione, ora 8).
  - **Prima foto** più veloce: nelle prove da 1,1 a 0,7 secondi. I calcoli dello scanner durano circa il 40 % in meno.
  - Da provare su iPhone: è un altro passo contro la chiusura improvvisa della pagina, non ancora confermata come risolta.
- **v6.14**: **Interfaccia nuova.**
  - **Prima schermata**: scegli il rullino, poi la foto. **Telefono in orizzontale**: foto e comandi affiancati (prima il pannello la copriva).
  - **Cursori** più precisi: −, + e Azzera sempre nello stesso posto, *Cosa fa* spiega il controllo, il pannello si fa da parte mentre trascini.
  - **Testi** leggibili anche sulle foto chiare, pulsanti grandi quanto un dito, istogramma (si può nascondere) e mascotte più discreti.
  - **Tieni premuta la foto** per vedere l'originale. **Trasforma**: la foto sta intera sopra i comandi; Cornice e Bordo non si spostano più mentre cambiano.
  - **Esporta**: puoi chiudere il foglio, la foto pronta ti aspetta. **Annulla** anche dopo aver eliminato un preset o azzerato tutto.
  - Messaggi in italiano semplice; i numeri tecnici stanno in ⋯ > Log tecnico.
  - **Fujifilm Pro 400H** ritarata sulle sue tavole: nuvole non più rosate, cieli più ciano come sulla pellicola vera. Errore medio sui colori, su esposizioni non usate
    per tararla: da 5,2 a 4,3 (Frontier) e da 5,1 a 3,8 (Noritsu). Le altre pellicole non cambiano.
  - **Esportazione corretta**: con Trasforma aperta il ritaglio veniva ignorato; toccare i comandi durante un'esportazione poteva rovinare la foto (pezzi spostati,
    Hyper Tone diverso). Ora vale quello che c'era sullo schermo quando è partita.
  - **Altri errori corretti**: Annulla più volte di fila dopo una rotazione poteva lasciare la foto girata male; Azzera tutte lasciava la cornice accesa nel menu; uno
    slider interrotto da una chiamata ora si può annullare; il doppio tocco poteva tornare subito indietro.
  - **Computer**: scegliendo un'altra foto durante un'esportazione la striscia segnava quella sbagliata e la modifica si perdeva; le frecce della Libreria non
    rispondevano più dopo un clic su un pulsante.
- **v6.13**: **Molta meno memoria video, soprattutto in esportazione.**
  - Con un raw da 10 MP: circa 280 MB a riposo dopo un export (prima 450-525), picco in esportazione circa 360 (prima 530-620). Foto identiche.
  - **Lente 1:1**: se la foto intera non si decodifica lo dice e si ferma (prima riprovava senza fine); aprire un'altra foto ferma la decodifica in corso.
  - Da provare su iPhone: la chiusura improvvisa della pagina non è ancora confermata come risolta.
- **v6.12**: **iPhone: molta meno memoria video buttata aprendo, ruotando e ritoccando le foto.**
  - Texture e memorie di lavoro ora si riusano: prima ne venivano buttate circa 80 MB a ogni foto o rotazione, e Safari le libera in ritardo. È la causa più probabile
    della chiusura improvvisa della pagina su iPhone 15, non ancora confermata sul telefono.
  - Il log segna la memoria video in uso e gli errori della GPU appena succedono.
- **v6.11**: **Ombre calde sul Noritsu, bianchi e cieli puliti su tutti e due gli scanner.**
  - **La tavola di riferimento non era illuminata in modo uniforme**: ora ne teniamo conto e il confronto con gli scanner veri è più affidabile.
  - **Ombre del Noritsu** più calde, come le stampa la macchina vera; bianchi meno gialli anche sul Frontier.
  - **Bilanciamento automatico** più giusto in controluce e di notte: la tinta delle ombre non viene più scambiata per luce colorata.
- **v6.10**: **Noritsu: gialli e bianchi come quelli veri.**
  - **Gialli vivi**: uscivano aranciati su tutte le pellicole; ora sono color limone come sullo scanner vero. Errore sulle tavole di sei Kodak
    da 6,1 a 3,5. Arancio, verdi pieni, pelle e grigi non cambiano.
  - **Bianchi e nuvole**: erano più crema del vero; ora sono più puliti, con ancora un po' di calore.
  - Il Frontier e Nessuno non cambiano.
- **v6.9**: **Scegliere la pellicola è come prendere un rullino.**
  - **Nuovo selettore**: ogni pellicola è un rullino 35 mm disegnato, con il suo colore, l'ISO e il codice DX. Quello scelto srotola la
    pellicola, con scritto com'è e quanto è forte la sua grana. Colore e bianco e nero separati. Phoenix e Sun-kissed portano la scritta "stima".
  - **Colori scuri più veri su Frontier e Noritsu**: le macchine vere stampano i colori scuri più profondi e meno accesi, e i blu notte meno viola.
    Tarato sulle tavole vere di sei Kodak: errore sui colori scuri da 6,4 a 5,1 (Frontier) e da 7,1 a 5,3 (Noritsu).
  - **Delta 3200 su Nessuno**: la grana nelle ombre era un puntinato nero. Un negativo sottile ora tiene i neri un po' grigi, come fa un
    laboratorio vero. Vale per tutto il bianco e nero, solo quando il negativo è sottile. Il colore su Nessuno non cambia.
- **v6.8**: **Cambio scanner quasi immediato, primo avvio più leggero.**
  - Passare da uno scanner all'altro non risviluppa più la pellicola: si rilegge lo stesso negativo, come nella realtà. Nelle prove
    l'attesa scende da circa 8,6 secondi a meno di uno. L'immagine è identica, pixel per pixel, a quella di una pagina appena aperta.
  - Il primo avvio scarica circa 3 MB in meno (tabella dei colori compressa senza perdite: da 4,8 a 1,8 MB).
  - Un controllo nuovo verifica che cambiando scanner o pellicola non resti nulla di quelli di prima.
- **v6.7**: **Ogni pellicola con la sua nitidezza.** Prima la luce si diffondeva uguale in tutte. Ora ognuna segue la curva MTF della
  sua scheda tecnica, strato per strato (il rosso è sempre il più morbido): Kodak professionali, Tri-X, T-Max e le Fuji. Gold e Ultramax non
  hanno la curva pubblicata: ricavata dalle stesse tavole vere scansionate su Frontier e Noritsu. Ilford, Phoenix e Sun-kissed: stime.
  - Gold resta com'era; Ektar, Portra, T-Max e Tri-X più nitide. Colori e toni non cambiano.
  - Aggiunto l'obiettivo della macchina (4 µm): con quello del telefono dà la morbidezza delle scansioni vere.
  - Corretto: Halation a 0 toglieva anche la diffusione della pellicola (foto più nitida); CPU e GPU usavano due forme diverse.
- **v6.6**: **Grana rifatta: ogni pellicola ha i suoi cristalli, e la grana è l'immagine.**
  - **Quantità e dimensione per pellicola**, dalla chimica: cristalli di alogenuro d'argento più grandi = grana più forte, nuvolette di
    colorante (o argento, nel bianco e nero) = quanto è fine. Dalla più fine: Ektar 100, Portra 160, T-Max 100, Portra 400, C200, X-Tra,
    Ultramax, Pro 400H, Portra 800, Gold, Sun-kissed, Phoenix; nel bianco e nero T-Max 400, Tri-X, FP4, HP5, Delta 3200. Tarate su
    scansioni vere delle stesse tavole su Frontier e Noritsu: scarto medio entro il 10 % circa (15 pellicole; Phoenix e Sun-kissed sono stime).
  - **Bianco e nero con la grana dell'argento**: cresce fino alle luci, non si concentra nelle ombre come nel colore.
  - **Bordi non più troppo netti**: la luce si diffonde nell'emulsione a grandezza vera (era dimezzata) e lo scanner sfoca immagine e grana
    insieme. Il Frontier è più morbido, il Noritsu più nitido e con la grana più in vista, come le macchine vere.
  - Il cursore Grana al valore di partenza è la grana vera della pellicola.
- **v6.5**: **Otto pellicole nuove, e ogni scanner legge le pellicole a modo suo.**
  - **Bianco e nero**: Tri-X 400, T-Max 100, T-Max 400, HP5 Plus, FP4 Plus, Delta 3200. Curve, sensibilità ai colori e grana vengono
    dalle schede Kodak e Ilford e da scansioni vere fatte su Frontier e Noritsu. Grigio puro su tutti gli scanner.
  - **Harman Phoenix 200**: dalla sua scheda (niente maschera arancione, contrasto alto, aloni forti). I coloranti non sono pubblicati: stimati.
  - **LomoChrome Color '92 Sun-kissed**: non esiste una scheda tecnica. È una stima, da una tavola colori e da una ventina di foto vere: colori smorzati, magenta verso il mattone.
  - **Frontier e Noritsu separati**: Kodak e Pro 400H hanno ora una tinta per ciascuna macchina, come i canali per pellicola degli
    scanner veri (Ektar sul Noritsu: scarto dalle scansioni reali da 4,7 a 1,7). Gold, C200, X-Tra e tutto Nessuno non cambiano.
- **v6.4**: **Tutte le altre pellicole sistemate come la X-Tra.** Su Nessuno la tinta di ogni pellicola era troppo forte nelle ombre:
  ora è tarata sulle foto contro le scansioni reali, coi bianchi neutri. C200 e Pro 400H hanno le curve delle loro schede tecniche
  Fuji (quelle di partenza erano sbagliate) e una tinta rifatta anche su Frontier e Noritsu. Le Kodak su Frontier e Noritsu, e
  Gold ovunque, non cambiano: i loro profili sono stati confrontati con le schede Kodak e tornano.
- **v6.3**: **Superia X-Tra 400 rifatta dal negativo.** Le curve ora seguono la scheda tecnica Fuji (il blu nelle ombre aveva circa
  metà della densità dovuta). La tinta su Nessuno era da 3 a oltre 10 volte troppo forte (rocce e asfalto verdi): ora i grigi restano grigi e
  i neri neutri, come in un negativo Superia vero fotografato in raw. Frontier e Noritsu leggono lo stesso negativo e ci
  aggiungono la loro parte (ombre verdi e calde), tarata sulle scansioni reali. Le altre pellicole non cambiano.
- **v6.2**: **Il carattere delle pellicole non si perde più nello scanner.** L'AutoSetup di Frontier e Noritsu scambiava la
  dominante della pellicola per quella della luce e la toglieva: quasi tutta sul Noritsu (la 400H diventava rosa), e i valori
  gonfiati per compensare rendevano ciano tutte le Kodak su Nessuno (pelle grigia, arancio marrone). Ora viene tolta solo la luce:
  ogni pellicola ha la stessa identità sui tre scanner, come nelle scansioni vere. Caratteri rimisurati; X-Tra e 400H ora su
  chart Fuji scansionati su Frontier e Noritsu: X-Tra senza più ombre viola, verdi pieni; Portra di nuovo calde sulla pelle.
  Gold 200 non cambia su Frontier e Noritsu (Nessuno: al massimo 3/255).
- **v6.1**: **Correzioni.** Nessun cambio d'immagine. Annulla non toglie più due modifiche insieme quando cambi scanner o tocchi
  Auto durante un render; in Libreria una foto illeggibile non blocca più le anteprime delle altre; dopo un errore del motore la
  foto successiva si apre e si esporta; l'encoder JPEG segue la versione pubblicata; lo zip della Libreria si chiama
  `finally-cool-film_…`. Dettagli in `BUGS.md`.
- **v6.0**: **Ogni pellicola con il suo carattere.** Prima lo scanner (Frontier, Noritsu e Nessuno) riportava ogni pellicola
  sullo stesso grigio: dominante, contrasto e resa erano quasi uguali per tutte. Ora ognuna ha la sua dominante in ombre,
  mezzitoni e luci, il suo contrasto e la sua resa dei colori, misurati su scansioni vere di laboratorio (Kodak: stesse
  negative su Frontier e Noritsu; Fuji: coppie di foto della stessa scena). Lo scanner aggiunge il suo occhio sopra, non lo
  cancella. Le Portra ed Ektar più fredde e ciano nelle ombre, Ultramax più contrastata e satura, X-Tra con ombre verdi e
  cieli lavanda, C200 con luci rosate. Su Nessuno la dominante si vede piena. Gold 200 non cambia.
- **v5.9**: **X-Tra 400 con le sue ombre verdi.** Misurate su scansioni vere di laboratorio (Superia X-Tra 400 contro
  Ultramax 400, stesse scene, Ikigai Film Lab): le ombre di Superia sono più verdi (a* −3.5), le luci come quelle di Ultramax
  (niente giallo in più: le luci gialle non risultano dalle scansioni). Da noi X-Tra usciva neutra nelle ombre; ora le ombre
  profonde virano al verde-oliva su Frontier e Noritsu. Le altre pellicole non cambiano.
- **v5.8**: **Frontier più fedele al Frontier vero** (stesse negative Color Precision). *Colori pieni*: la compressione del
  gamut in uscita ora vale solo per Nessuno; su Frontier / Noritsu toglieva croma ai colori vivi (sul grafico reale dE00 4.81
  → 4.02). *Scene scure con soggetto illuminato* (palco, notte, sagome su tramonto): il Frontier vero le schiarisce solo a metà
  quando sono sottoesposte (−3.9 L* a −1 EV), noi le schiarivamo del tutto; ora come lui (neri più neri, niente grigio
  slavato). Le foto di giorno non cambiano.
- **v5.7**: **Lente che segue la vista.** Spostando o zoomando mentre la lente sta rendendo, il tassello successivo è sempre
  quello al centro della vista attuale, non della vista di partenza.
- **v5.6**: **Cornice Perforata e colore dei buchi.** Nuova cornice *Perforata*: fori, numeri ambra e alone arancio sui bordi
  disegnati sopra la foto (la foto occupa tutta la larghezza della pellicola), senza aggiungere bordo. *Pellicola intera* ora
  mantiene il formato della foto (prima 1.51 → 1.14): la striscia prosegue oltre il fotogramma; le scritte solo sul fotogramma o
  su tutta la striscia (*Scritte: una / Tutte*). Colore dei buchi scelto come quello del Bordo (nero dello scanner di default).
- **v5.5**: **Lente 1:1.** Zoomando oltre i pixel dell'anteprima, la parte visibile si rende a piena risoluzione, a tasselli
  (al massimo 6; con più tasselli resta l'anteprima): gli stessi tasselli dell'export, pixel per pixel (grana e nitidezza vere).
  Durante le modifiche resta l'anteprima ridotta; i tasselli arrivano dopo un attimo di pausa, dal centro. Il motore tiene
  anteprima e foto intera in due texture: l'export non ricarica più l'anteprima. Solo con WebGPU.
- **v5.4**: **Esposizione dallo scatto.** Con un raw, Auto legge ISO e tempo del telefono: la pellicola (alla sua sensibilità di
  scatola) non riceve più luce di quella che ebbe lo scatto, a mano non sotto 1/30 s. Di giorno nulla cambia; di notte il cielo
  resta nero e le luci piene, come la Gold vera, invece del cielo grigio-azzurro. I JPEG non cambiano. Dettagli: `eval/V4.md` (5.4).
- **v5.3**: **La luce vera e ombre alla Lightroom.** Con un raw la pellicola vede la luce dello scatto (il bianco "as shot"
  del DNG / ORF), non più il bilanciamento automatico del telefono: una stanza a lampadine registra arancio, un'ombra blu, e
  l'AutoSetup del lab ne toglie una parte come sulle scansioni vere; ombre più colorate (croma delle ombre 5.2 -> 7.8, scansioni
  Frontier reali 10.2). Temperatura sposta da lì. I JPEG non cambiano. Hyper Tone ombre riscritto: l'area decide quanto aprire,
  il tono del pixel se aprirlo, così i neri e il contrasto locale restano (niente velo grigio-verde sulle foto notturne e col
  flash); uno sfondo che è solo rumore si apre poco. Dettagli e misure: `eval/V4.md` (5.3).
- **v5.2**: **Pulizia.** Nessun cambio d'immagine (render dei casi di prova identici al pixel alla 5.1). Tolte la v3 e la v2
  (`index.html?v3` / `?v2` aprono l'app attuale) e quello che la v4 non usava più: Luci auto (`dodge.js`), Interno
  (`interno.js`), Contrasto / Alte luci / Bianchi / Nero della scheda Luce (sempre a 0 nella v4; le foto della Libreria salvate
  con quei valori si aprono come prima). I parametri del laboratorio v4 stanno tutti in `web/lib/look.js` (prima metà venivano
  dalla base v3 in `app.js`); i commenti di `look.js` tengono valore e fonte, la storia delle tarature è in `eval/V4.md`
  ("Look constants"). Il caso di prova della v3 su JPEG + export IG ora gira sulla v4.
- **v5.1**: **Pellicole, esposte giuste.** L'AutoSetup di Frontier e Noritsu leggeva la luce in densità tarate sulla Gold: una
  pellicola con la rampa dei grigi più ripida (C200 e X-Tra 400, +29 / +37 % di densità per stop) toccava prima la spalla e
  usciva sottoesposta, non diversa (foto del mare −6 / −7 L* sotto le Kodak, grigio medio di un chart −9 / −12 L*, ombre
  chiuse). Ora la chiave è in stop (motore `ref_d_per_ev`, `web/lib/look.js`): grigio medio di tutte entro ~3 L* e ognuna
  tiene il suo contrasto (le Fuji più contrastate e sature: chart ×1.15-1.23 di croma della Gold, cieli più freddi). Gold:
  al più 1 livello su 255. Differenza dalla Gold, ΔE medio sul mare / sui colori saturi di un chart (Frontier): Kodak e Pro
  400H 1-2 / 3-6, C200 4.8 / 9.8, X-Tra 6.1 / 12.1. Le Kodak restano vicine tra loro: è quello che dicono i profili (stesse
  pendenze, coloranti simili). Limite: senza scansioni vere delle altre pellicole non c'è un dato per dar loro una dominante o
  una saturazione propria (gli accoppiatori DIR di spektrafilm sono uno per tutte le negative); il laboratorio, anche la sua
  saturazione più bassa (misurata sul Frontier vero), è quello della Gold. `eval/V4.md`.
- **v5.0**: **Pellicole.** Nuovo strumento, primo in Base: Pellicola. Oltre alla Gold 200 (sempre la predefinita) le
  negative colore di spektrafilm: Ultramax 400, Portra 160 / 400 / 800, Ektar 100, Fuji C200, X-Tra 400, Pro 400H
  (`web/lib/films.js`; profili copiati senza modifiche da spektrafilm @ `3bb2c2d`, stesso formato della Gold, il cui file là è
  identico). Ogni pellicola porta dal suo profilo sensibilità, curve, coloranti, maschera e halation (l'antialone del
  profilo: Portra ed Ektar ne hanno meno), e i tre scanner si tarano da soli sul suo asse dei grigi. Le misure della v4
  (scanner, laboratorio, quantità di grana) sono fatte sulla Gold e valgono per tutte; le due correzioni del profilo Gold
  (velocità del rosso, spalla) restano solo alla Gold, che rende identica al pixel a prima. La scelta è ricordata ed entra
  in annulla / ripristina, Libreria, preset e Copia (uno stato o un preset di prima vale come Gold); il file esportato si
  chiama `_portra400` ecc. e i metadati nominano la pellicola. Il profilo (~200 kB) si scarica la prima volta che la scegli;
  l'app installata li tiene già tutti per l'offline (`sw.js`). Grana: il modello di spektrafilm la fa crescere con la densità massima del profilo, non con la
  sensibilità, e le altre uscivano 1.2-1.5× più granulose della Gold e nell'ordine sbagliato (Ektar 100 sopra Gold 200,
  Portra 160 come Portra 800): ogni pellicola è riportata alla grana misurata della Gold (fattore misurato sul cuneo di
  `scripts/eval/areas/grain.py`). Limiti: nessuna scansione vera di riferimento per le altre pellicole (il look è quello
  dei profili spektrafilm, non verificato); grana uguale per tutte (i Print Grain Index di Kodak bastano solo per Portra 400
  e Ultramax 400); diapositive e cinema esclusi. `eval/V4.md`.
- **v4.87**: **Griglia.** Nuovo strumento, primo in Trasforma: la guida di composizione sopra il ritaglio, a scelta tra Nessuna,
  Terzi (la griglia di prima, terzi + noni), Sezione aurea, Spirale aurea, Metà, Quarti, Diagonali, Diagonali 45° (metodo
  diagonale), Triangoli (aurei), Rabatment, Armatura (armonica), Radiale, Prospettiva (punto di fuga centrale), Cerchi,
  Isometrica, Quadretti (`web/lib/grids.js`). Ogni guida è disegnata sulla forma vera del riquadro (la spirale e le
  diagonali seguono le proporzioni); ⟲ specchia spirale (4 versi) e triangoli (2). Con Griglia aperta il ritaglio ha le
  maniglie. La scelta resta sul dispositivo, non entra nell'annulla né nell'export. Anche: lo zoom a due dita con un dito sul
  riquadro di ritaglio ora zooma giusto e il ritaglio non si sposta.
- **v4.86**: **Ritaglio: maniglie sempre a portata.** In Trasforma il riquadro di ritaglio con le maniglie c'è sia in Raddrizza
  sia in Ritaglia (prima solo in Ritaglia; Bordo e Cornice mostrano ancora la foto ritagliata). Oltre ai quattro angoli,
  una maniglia a metà di ogni lato sposta solo quel lato (con le proporzioni bloccate l'altro lato segue, centrato). Sul
  telefono le maniglie in alto finivano sotto la riga di stato e l'istogramma, quelle in basso sotto il pannello, i
  pulsanti A/B / Adatta o la mascotte: mentre si ritaglia la foto sta tutta sopra di loro e le maniglie vengono prima.
- **v4.85**: **NEF Nikon.** L'app apre i raw Nikon (`web/lib/nef.js`): compressione Nikon senza perdita e con perdita a
  12 / 14 bit e non compresso, serie D e Z, Df, Coolpix A, Nikon 1; nero, bilanciamento e ritaglio dal MakerNote, matrice
  Adobe del modello. Valori grezzi identici a LibRaw su 31 file di prova (tra cui D3300, Z 6, Z 7, D750, D850). NEF High
  Efficiency, sRAW, D1 / D1X e Coolpix diverse dalla A rifiutati con un messaggio. Codice in comune con ORF / DNG (ritaglio
  del livello di clip, linearizzazione nella CFA, dati di scatto) riunito in `dng.js`: ORF e DNG decodificano identici a prima.
- **v4.84**: **Coda DIR uguale al modello CPU.** La coda di diffusione degli inibitori (DIR) sulla GPU era una sola gaussiana
  di σ = 200 um; il modello su cui sono state fatte le misure della v4 (sf-eval, CPU, come spektrafilm) usa un filtro
  esponenziale, approssimato da 3 gaussiane (`EXPONENTIAL_GAUSSIAN_FIT`, ora una sola costante condivisa da CPU e GPU), ~1.7x
  più largo in rms. Effetto sull'immagine: media 0.06-0.09/255, max 2/255 (6/255 su pochi pixel al bordo) su gatto, mare,
  roccia Frontier; nessuna differenza visibile. Commento di `EXPORT_PAD` aggiornato con la portata della coda.
- **v4.83**: **Render più leggero (analisi del calcolo, 2026-12-12).** Stesso aspetto (differenze ≤ 2/255 sui casi di prova),
  molto meno lavoro sulla GPU:
  - l'alone (rimbalzi) e la coda DIR, campi morbidi, si sfocano su una copia ridotta 2x / 4x e tornano a piena risoluzione in
    un passaggio (`SmoothField`): erano il ~40 % del tempo GPU dell'anteprima;
  - lo scatter dell'alone e il nucleo DIR dell'anteprima ridotta (sfocature sotto ~0.3 px, che non cambiavano nulla) si saltano;
  - il render va alla GPU in 4 invii per stadio invece di uno solo da ~3.5 s (il «device lost» del tablet Adreno);
  - una seconda cache della pellicola, prima della grana: muovere Grana rifà solo la grana;
  - meno memoria GPU: niente buffer azzerati per nulla, 2-4 buffer a pieno formato in meno per frame;
  - la stampa (curve, shader spettrali) non si prepara più a ogni render: lo scanner legge la pellicola;
  - la fine della catena: lo scanner esce già codificato sRGB quando nulla di lineare lo segue (un passaggio in meno), e
    l'uscita a 8 bit arrotonda una volta sola (una LUT identità quantizzava due volte);
  - la mascotte (UI 2) calcola il suo riferimento a metà lato e senza scalzare l'anteprima dalla cache;
  - gli shader d'ingresso / uscita restano compilati quando si alternano (Hyper Tone on/off).
- **v4.82**: **Diagnosi GPU, seconda.** Gli errori di WebGPU e il «device lost» si leggono dal lato JS (`common.js`): le callback
  registrate dal motore (4.81) andavano esse stesse in crash sul tablet («closure invoked recursively or after being
  dropped») e il messaggio si perdeva. Il «device lost» finisce nel log appena succede.
- **v4.81**: **Diagnosi GPU.** Il log scrive all'avvio la GPU e i limiti che il motore ha ottenuto, e dopo un render fallito il
  messaggio di WebGPU (validazione, memoria esaurita, device perso) invece del solo «GPU readback failed». Un panic del motore
  propone subito di ricaricare (prima: al secondo errore, e il cambio di scanner successivo dava un secondo errore). Serve a
  capire il Frontier che fallisce sul tablet Android (anche in Chrome).
- **v4.80**: **Check più veloci.** Il set di regressione passa da 18 casi (~15 min) a 12 (~3 min): ogni percorso del codice una
  volta, i casi di colore su una preview da 600 px (`index.html?preview=600`, solo per i check), quelli spaziali (grana,
  halation, nitidezza) a 2000 px. Un viraggio rosso del 3 % viene ancora segnalato su ogni caso piccolo provato. Per l'app non
  cambia niente.
- **v4.79**: **App Android: Salva log.** Nel pannello del log, accanto a «Copia log», **Salva log** scrive il log in un file
  (`fcf-log_<data>_<ora>.txt`) nella cartella del tablet che scegli: la chiede al primo tocco, **Cartella log…** la cambia.
  Serve l'APK 1.1 (gli APK precedenti non mostrano i pulsanti). `check.py --auto`: `android.js` conta come interfaccia (nel
  browser non gira).
- **v4.78**: **Fix app Android**: aggiungere più foto da «Scegli foto» dava errore (TypeError in `addNow`): i file del
  selettore di Android senza data rispondono `lastModified` con l'ora attuale, così la chiave della foto cambiava tra due
  letture. Ora la chiave si calcola una volta per file.
- **v4.77**: **App Android (tablet).** L'APK (fuori dal repo) apre il sito pubblicato in una WebView con un ponte nativo
  (`web/lib/android.js`): **desktop in entrambi gli orientamenti**, **Apri cartella** col selettore di Android (il
  permesso resta: al riavvio la cartella si rilegge da sola), le foto lette dall'originale solo quando servono (intestazione
  a pezzi per stelle e tipo, file intero per miniatura e apertura; niente copia della cartella), l'export salvato in
  Galleria (`Pictures/finally cool film`, gli zip in `Download/`). Nel browser non cambia nulla; il layout desktop è ora
  la classe `body.desk` da `DESK` (prima la stessa media query ripetuta nel CSS).
- **v4.76**: **Più veloce.** Aprire una foto dalla Libreria fa **un solo render** (prima 2-3: base, poi rotazione, poi
  scanner) e le foto **accanto** nella striscia si decodificano in anticipo (la decodifica era ~0.7 s dell'apertura). Gli
  slider che restano lenti trascinandoli (sotto i ~12 fps sul dispositivo) passano da metà a **un terzo** del lato; il log
  dice quale slider e a che scala. **Cache dei fotogrammi**: tornando su valori già visti dello stesso slider l'immagine
  arriva subito; grande in proporzione alla RAM (16 MB per GB, 16-128 MB; 32 se il browser non la dice), le più vecchie
  escono per prime, svuotata cambiando foto, ruotando, toccando un altro controllo o con l'app in background.
- **v4.75**: **Sfondo a tre stati**: un tocco cicla nero (luna, quello di sempre) → grigio (mezzo disco, #808080) → bianco
  (sole). Solo lo sfondo dietro la foto; ricordato.
- **v4.74**: **Sfondo chiaro / scuro** dietro la foto (sole / luna nell'intestazione): solo lo sfondo, i pannelli restano
  scuri; grigio neutro per non falsare i colori; ricordato. **Trasforma**: la griglia (terzi + noni, la stessa di Raddrizza)
  c'è sempre mentre il gruppo è aperto, non solo trascinando Raddrizza.
- **v4.73**: **Le stelle passano al JPEG esportato.** La classificazione della foto originale (EXIF di Windows o XMP di
  Lightroom) finisce nei metadati dell'export: EXIF Rating + RatingPercent (Esplora file → Classificazione) e xmp:Rating
  (Lightroom, Bridge, Capture One). Una foto rifiutata resta rifiutata (solo XMP).
- **v4.72**: **Cieli bruciati senza rettangoli.** Nei raw (DNG, ORF) il recupero delle alte luci riempiva le zone
  bruciate a blocchi da 256 px e ne inventava la luminosità dai colori lontani (foglie): sul P5282761 il cielo accanto alla
  testa usciva a riquadri più chiari, fino a 1.8× il bianco. Ora il riempimento è continuo e, con due o tre canali al
  bianco, il pixel resta bianco al livello di clip (come LibRaw). Nuovo caso di check `v4_buddha_ht`.
- **v4.71**: **Anteprima ridotta su tutti gli slider** mentre li trascini (anche Raddrizza), non solo su quelli della
  pellicola: Densità, toni, saturazione, Hyper Tone, gradazione ora aggiornano a metà lato. Il motore tiene due pellicole
  sviluppate (quella intera e quella ridotta, `wgpu_backend FILM_SLOTS`, solo per l'anteprima: `io.film_cache`), così i
  passi ridotti degli slider dello scanner saltano la pellicola e al rilascio il render intero ritrova la sua. Misurato
  (Chromium headless, SwiftShader, 1500x2000): Tono luci / Densità da ~0,5-0,8 s a ~0,1-0,3 s a passo, rilascio ~0,4-0,5 s.
  Anche i ritagli ora tengono la pellicola in cache (prima solo il fotogramma intero).
- **v4.70**: **Libreria più veloce a caricare**: le anteprime della griglia si fanno in parallelo in worker separati (metà dei
  core, da 2 a 4), fuori dal thread della pagina. Le foto come scattate, prima del look: JPEG / HEIC decodificati già ridotti;
  DNG con la loro anteprima JPEG interna letta a pezzi (non più tutto il file); **ORF ora con anteprima** (quella della maker
  note Olympus, 3200x2400; prima solo il nome); DNG senza anteprima (Indigo) con una decodifica ridotta (~0,5-0,9 s l'uno).
  I DNG senza estensione (IDG_…) ora entrano in Libreria anche da Aggiungi e Cartella. Misurato (Chromium headless, 4 core):
  19 file misti (12 JPEG, 5 Indigo, 1 ORF, 1 DNG) tutti in griglia in 4 s.
  Griglia e striscia: ogni cella ritrova la sua foto per identità, non per posizione in lista (dopo un'aggiunta, una
  rimozione o l'indice ricaricato, la vista non ridisegnata poteva aprire un'altra foto al clic). Stress test (preset su
  tutte, ordinamenti alternati durante i look in background, frecce e clic rapidi): ogni miniatura e ogni foto aperta è la sua.
- **v4.69**: **Densità senza effetto molla con Hyper Tone**: la mappa di Hyper Tone non segue più Densità (solo la chiave
  di AutoSetup). Prima, al rilascio dello slider, la mappa si ricalcolava e annullava parte del passo (Densità -4 con Hyper
  Tone luci 5: L* 23.9 invece di 20.5 sul tramonto); ora Densità agisce sopra Hyper Tone, subito e per intero, e il
  trascinamento non aspetta più il ricalcolo. Nuovo caso del check `v4_sky_frontier_ht_d` (HT luci 5 + Densità -4).
- **v4.68**: corretto un crash con il **ritaglio che parte dall'angolo in alto a sinistra** (solo ridotto da destra / dal basso,
  senza spostarlo): la vista «prima» (e quindi la rotazione di 90° e l'apertura dalla Libreria) dava `IndexSizeError`, e la
  mappa di Hyper Tone era letta storta. `tilt.js frameImage` restituiva il fotogramma intero con le misure del ritaglio;
  ora lo ritaglia. Nuovo caso nel check di geometria. **Copia / Incolla** della Libreria prende ora esattamente quello che
  salva un preset (una sola funzione, `ui2.js lookOf`): anche Base tranne l'esposizione, bordo e cornice; mai raddrizza,
  ritaglio o rotazione (prima Incolla portava con sé raddrizza e ritaglio). Il doppio clic su una foto che la Libreria sta già
  aprendo in background non la decodifica più una seconda volta.
- **v4.67**: **Export in serie della Libreria** senza chiedere niente: va dritto nei download, una foto come JPEG, più foto in
  un unico **zip** (`gold200_AAAAMMGG-HHMM.zip`, JPEG non ricompressi). Le foto si esportano una alla volta come prima (stessa
  memoria dell'export singolo); i JPEG finiti restano come Blob fino allo zip, che non li copia. Oltre 2 GB lo zip si divide
  in parti (`_parte1`, `_parte2`…). Annulla o un errore scaricano comunque quelle già fatte.
- **v4.66**: **Indice della Libreria**: le foto della Libreria, le loro modifiche, le stelle e le miniature col look restano
  nel browser (IndexedDB) anche chiudendo la pagina. Al ritorno la griglia è com'era; per modificare o esportare serve di
  nuovo il file: su Chrome / Edge «Riapri cartella» (la cartella scelta con Cartella… è ricordata, il browser chiede il
  permesso una volta), altrove si riaggiungono le foto e ritrovano le modifiche. Nuovo «Rimuovi dalla libreria» (anche col
  tasto Canc): toglie le foto dall'indice, i file restano. **Tono luci / ombre** da -5 a +5 (Soft 5 … Standard … Hard 5): gli
  estremi sono i Soft / Hard di prima, in mezzo 4 passi per lato; i preset salvati prima vengono convertiti. **Preset** più
  completi: anche Base tranne l'esposizione (luce, vividezza, grana, halation), il bordo (spessore e colore), la cornice e lo
  spessore del Carrier limato; esposizione, raddrizza e ritaglio restano della foto. Bordo e cornice ora fanno parte delle
  impostazioni di ogni foto (e di Annulla).
- **v4.65**: **Libreria: ordina per stelle**. In alto Ordina: Nome / Stelle ★ (prima le 5 stelle, poi giù; le scartate in
  fondo; a parità, per nome), ricordato. Le stelle sono quelle del file: la Classificazione di Windows (Proprietà > Dettagli,
  EXIF Rating) o l'xmp:Rating di Lightroom / Bridge; si leggono all'aggiunta delle foto e compaiono sotto ogni miniatura.
  L'ordine vale anche per la striscia di Sviluppo, le frecce e la selezione con Shift.
- **v4.64**: **Libreria (desktop)**: si possono aprire tante foto insieme (scelta multipla, una cartella, trascinandole).
  Due viste in alto: **Libreria**, la griglia di tutte le foto (clic, Shift / Cmd per selezionarne più, Cmd+A, doppio clic
  apre; filtri Tutte / Modificate / Da modificare), e a destra le azioni in serie sulle selezionate o su tutte: un preset,
  Copia / Incolla delle impostazioni (tutto tranne Base e la rotazione di 90°), Esporta (una alla volta, in una cartella su
  Chrome / Edge), Azzera; **Sviluppo**, l'editor di prima con sotto la striscia delle altre foto (frecce ← →). Tasti G / D.
  Si carica solo ciò che serve: le miniature man mano che entrano in vista; ogni foto aperta tiene le sue impostazioni e
  la sua storia di Annulla, la miniatura diventa quella col look, e le ultime 6 aperte restano decodificate (si riaprono
  senza ricaricarle). Una foto nuova parte dai valori di default (non più da quelli della foto precedente). Solo per la
  sessione: ricaricando la pagina la libreria si svuota. Telefono invariato.
- **v4.63**: **Grana di default 2.2×** (era 3.1×, la Gold misurata): Azzera la riporta a 2.2×. La scala resta quella:
  3.1× è sempre la Gold 200 misurata.
- **v4.62**: **Icona**: favicon e icona per la schermata Home (iOS) dal rullino mascotte, in pixel art
  (scripts/icons/make_icons.py le genera da web/lib/rullino.js).
- **v4.61**: **Preset**: nuova tab Preset. In alto un campo per il nome e Salva (salva l'attuale), sotto l'elenco
  scorrevole dei preset salvati: un tocco sul nome lo applica (un passo di Annulla), il cestino a destra lo elimina. Un preset
  tiene tutto lo Scanner (scanner e tasti del lab, Hyper Tone, Hyper Sharpness, Magenta / Giallo) e gli Effetti; Base
  (esposizione, luce, vividezza, grana, halation) e Trasforma (raddrizza, ritaglio, bordo, cornice) restano della foto.
  Salvati nel browser; lo stesso nome sostituisce il vecchio.
- **v4.60**: **Grana più pulita nei medi**: misurata all'anteprima (18 µm), la grana dei toni medi e scuri era ~3 volte
  quella delle luci, nelle scansioni Gold 200 vere ~2 (le 35 mm Frontier dell'utente nei cieli chiari, le 20 di kg200 nei
  medi). Grana -29 % su tutti i toni e tolto il taglio nelle luci della 4.47: medi 4,1 -> 3,0, luci invariate (0,85-1,55).
  Dimensione dei grani, colore e nitidezza invariati; il cursore Grana parte dallo stesso valore. Baseline dei check
  aggiornate.
- **v4.59**: **Hyper Tone ombre senza alone sui JPEG**: attorno alle zone nere (fessure tra travi illuminate, il bordo nero
  di una scansione) la 4.58 schiariva anche i vicini, un orlo chiaro / lattiginoso. Due cause: nei JPEG il nero tagliato a
  zero veniva letto ~16 EV sotto il grigio e schiarito di 5-10 EV (già nella 4.57), e la mappa ammorbidita della 4.58 lo
  spalmava intorno. Ora il nero di un JPEG conta al massimo 6 EV sotto il grigio (più giù il Gold stampa nero comunque) e un
  pixel non prende più lift di quanto gli spetti per la sua luminosità (+0,5 EV). Lift uniforme nelle aree invariato.
- **v4.58**: **Hyper Tone ombre uniforme**: la mappa delle ombre si portava dietro la texture dell'area (serrande, tegole,
  una cupola al tramonto: nel buio il log della luminanza oscilla più di 1 EV), così ogni pixel riceveva il suo lift e
  l'ombra veniva a chiazze, effetto HDR. Ora la mappa delle ombre si legge da una luminanza prima ammorbidita (1 % del
  fotogramma): lift uniforme dentro l'area, netto sulla sagoma; il passaggio dalla zona morta è graduale (niente isole).
  Sul vicolo il contrasto locale nelle ombre a Ombre 5 resta (0,97 EV contro 0,80 prima, 0,89 a Ombre 0). Luci, colore
  e forza invariati. Baseline dei check aggiornate.
- **v4.57**: **Bordi senza orlo chiaro**: su un contorno netto (pelo bianco su fondo scuro, cielo contro una collina)
  la pellicola disegnava un orlo chiaro di ~7 L* all'export, con meno grana dentro, contro 0,3-1 L* delle scansioni vere
  Gold 200. Era l'effetto bordo degli accoppiatori DIR con una diffusione di 20 µm ereditata da spektrafilm senza fonte:
  misurato, l'orlo cresce col raggio; ora 7 µm (orlo 0,9 L*, grana normale vicino al bordo). Prezzo: un filo meno
  micro-contrasto (texture fini più morbide, soprattutto negli ORF: -20 %; foto del telefono -1/-2 %), Texture / Nitidezza /
  Hyper Sharpness un po' meno incisivi sul dettaglio fine. Grana (forza, colore, grumi) invariata. Baseline dei check
  aggiornate.
- **v4.56**: **Più dettaglio nelle luci (Frontier)**: il pelo bianco o le nuvole al sole perdevano texture non nella
  pellicola (lineare fino a +5 EV) ma nella curva dello scanner, piatta negli ultimi stop: 2-5 L* per stop contro ~22 nei
  medi. Tre cambi: (1) la cima della curva Frontier sale fino al bianco pieno sopra L* 93 (il patch più chiaro della carta
  colori usata per tararla; le scansioni vere arrivano a L* 98-100, noi 96), sotto invariata; (2) **Tono luci Soft** ora è
  la metà alta della curva più morbida invece di comprimere il negativo; (3) **Hyper Tone luci** agisce da +0,5 EV sopra il
  grigio invece che da +1 (la soglia era una scelta a occhio): a parità di livello dettaglio nelle luci 1,2-1,4x, luci più
  scure e un po' più d'alone sui contorni scuri. Pendenza a +2,5 / +3 EV con D+1 Hard1: 3,3 / 1,8 -> 5,1 / 3,6 L*/EV.
  Baseline dei check aggiornate (luci Frontier, casi Hyper Tone, slider Gradazione / Tono luci / HT luci).
- **v4.55**: **Spessore del carrier limato**: in Trasforma → Cornice → Limato un righello regola il nero da 0,1 % a 1 % del
  lato lungo (default 0,25 %, la scelta dell'8/11; doppio tocco: torna lì), ricordato tra le foto come il Bordo, uguale in
  anteprima ed export. Si allarga la banda, la limatura resta della stessa irregolarità. I pulsanti della Cornice ora hanno
  nomi brevi (Nessuna / Nero / Limato / Intera) per far stare il righello. Nessun caso del check cambia.
- **v4.54**: **Slider di nuovo visibili su iPhone**: dalla 4.52 il pallino degli slider aveva la grandezza in una variabile
  CSS, che Safari su iPhone non applica al pallino: senza pallino lo slider (Qualità JPEG nell'Esporta) sembrava sparito.
  Ora grandezze fisse (28 px, 16 px nella lista del desktop). Solo interfaccia; nessun caso del check cambia.
- **v4.53**: **Grana: niente macchie né grappoli**: il colore della grana era quasi tutto blu/giallo (b/a 2,2-2,8 nei
  grigi contro 1,1-1,3 della pellicola vera), da qui le "macchie"; e i pochi cristalli grossi della 4.46 facevano grappoli di
  grani. Strato giallo meno grosso e ciano con i suoi grumi (layer_blur_fast [1, 1, 2,5] -> [1,3, 1, 1,6]), rumore dello
  scanner quasi senza colore (0,35 -> 0,15), cristalli grossi più piccoli e più numerosi (blur_fast 1,2 -> 0,7,
  fast_count_frac 0,0023 -> 0,0068: la via di mezzo scelta dall'utente fra tre). Frontier, grigi a schermo: colore C/L
  ~0,9 -> ~0,6 (vero ~0,64), b/a 1,0-1,5, grumi mezzitoni 0,88 -> 0,65 px (vero 0,74, più fini per scelta), forza per tono
  invariata; Nessuno: luci -10 %. Baseline dei check aggiornate (texture e bordi seguono la grana).
- **v4.52**: **Interfaccia sul telefono**: il pannello degli slider è semitrasparente e sta sopra la foto (una foto
  verticale o zoomata continua sotto e si vede attraverso; un'orizzontale resta centrata sopra il pannello). **Slider a una
  riga**: nome a sinistra, slider al centro, valore a destra (telefono e desktop), colonne fisse; doppio tocco sul nome o
  sul pallino: torna al valore di partenza. **Tocchi veloci tra Base / Scanner / Trasforma**: le pagine non si sovrappongono
  più (una transizione interrotta lasciava la pagina entrante per sempre). **Esporta**: a fine export la barra sparisce,
  «Foto intera» e «Instagram» tornano attivi e il solo bottone giallo è «Salva nelle Foto». Nessun caso del check cambia.
- **v4.51**: **Ritaglia: fuori dallo strumento si vede ritagliato**: il riquadro sulla foto intera restava per tutto
  Trasforma, così Raddrizza, Bordo e Cornice mostravano la foto non ritagliata (bordo e cornice attorno alla foto intera).
  Ora solo Ritaglia mostra la foto intera col riquadro; il resto mostra il ritaglio. Raddrizza ruota sempre attorno al
  centro del fotogramma intero e il ritaglio è una finestra della foto ruotata, quindi ruotando entra anche quello che sta
  fuori dal ritaglio; mentre si trascina, la griglia fine sta sulla foto ritagliata.
- **v4.50**: **Esporta su iPhone: «Salva nelle Foto»**: dall'app sulla schermata Home il download finiva in File e non
  in Foto. Ora sul telefono, a export finito, compare il bottone «Salva nelle Foto»: apre il foglio di condivisione di iOS,
  da cui «Salva immagine» la mette nel rullino (serve un tocco nuovo: iOS non apre la condivisione alla fine di un export
  lungo). Sul computer resta il download. Solo interfaccia; nessun caso del check cambia.
- **v4.49**: **Sottoesposizione più vera col Frontier**: un negativo sottile veniva riportato del tutto alla luminosità
  normale e senza correzione colore, quindi -2 / -3 EV uscivano come 0 EV ma più gialli e saturi. Su un bracketing vero di
  Gold 200 su Frontier il laboratorio compensa solo in parte: -1 / -2 / -3 EV stampano 2,0 / 3,7 / 7,9 L* più scuri, con
  meno colore e meno giallo. Nuovo parametro del motore (thin_lift: si recupera l'85 % oltre 0,8 EV) e correzione colore
  anche sui negativi sottili: ora -0,6 / -3,6 / -6,6 L*, croma 0,0 / -1,3 / -4,6 (vero -1,3 / -2,7 / -5,4). Resta
  il contrasto dei negativi molto sottili (vero -12,7 a -3 EV, nostro -3,9). Solo Frontier; nessun caso del check cambia.
- **v4.48**: **Niente più cieli rosa nei raw bruciati**: dove il sensore satura due canali su tre (verde e blu in un cielo
  coperto, il rosso no) il colore vero non si può sapere, e il recupero delle luci lo prendeva dai pixel non saturi più
  vicini, a volte i muri caldi di una via: una chiazza rosa che Hyper Tone rendeva visibile (DNG Olympus dell'utente, la
  torre). Ora quei pixel vanno a bianco neutro, come fanno LibRaw e gli altri decodificatori; con un solo canale saturo il
  recupero resta (il cielo resta azzurro). DNG e ORF; nessun cambio sui casi del check.
- **v4.47**: **Grana nelle luci come la pellicola vera**: a schermo le luci (L* 65-85) avevano 1,6x la grana delle scansioni
  Gold 200 vere a parità di mezzitoni (2,16 contro 1,36). Non era la curva né la divisione dei cristalli: il modello del
  negativo dava troppa grana nelle zone dense. Nuovo parametro del motore (GPU = CPU) che la dimezza da metà delle luci in
  su: luci 1,34, mezzitoni 2,68 (vero 2,67), ombre invariate; cieli e nuvole più puliti. **Tono luci Soft rifatto**
  (Frontier / Noritsu): prima abbassava il bianco dopo la curva (luci grigie e piatte, "sbiadite"), ora comprime il
  negativo prima della curva, le luci scendono tenendo la separazione.
- **v4.46**: **Grana più pellicola, meno sabbia**: a schermo la nostra grana era rumore quasi al pixel (grumi r50 0,51 px a
  29,6 µm/px contro 0,74 delle scansioni Gold 200 vere) e troppo colorata. Ora pochi cristalli grossi fanno i grumi
  (blur_fast 0,35 -> 1,2, fast_count_frac 0,02 -> 0,0023), meno rumore colorato dello scanner (0,0098 -> 0,004), forza nei
  mezzitoni invariata: mezzitoni r50 0,87 px, quota fine 0,67 (vero 0,75), colore 0,87 (vero 0,71). Restano: luci ~1,5x il
  vero (la divisione dei cristalli per densità è fissa nel motore: prossimo passo) e grumi un po' grossi nelle ombre
  all'export al 100 %. Baseline dei check aggiornate (bordi creati e texture delle luci seguono la grana).
- **v4.45**: **Codice diviso per aree, check per area** (nessun cambio visibile: render ed export identici al byte).
  `app.js` 1846 -> ~1250 righe: costanti tarate in `lib/look.js`, zoom (`viewport.js`), ritaglio (`cropui.js`), encoder JPEG
  (`encoder.js`), istogramma, pannello, slider, luce in `color.js`. `check.py --auto` lancia i check delle aree toccate:
  geometria (<1 s, sempre), grana (~1 min), slider (~3 min: ogni slider sposta l'immagine nel suo verso e della stessa
  quantità); il set completo di foto (~14 min) solo per la resa.
- **v4.44**: **Slider più veloci**: mentre trascini uno slider che ricalcola la pellicola (Esposizione, Temperatura, Grana,
  Halation, Hyper Tone, gli effetti di obiettivo) l'anteprima si fa a metà lato (~4x meno pixel; GPU software: 2,8 s invece di
  13-15) e torna a piena risoluzione 250 ms dopo che lo slider si ferma (stessi pixel di un render normale; istogramma,
  mascotte ed export solo sui render pieni). Gli slider dello scanner restano pieni: riusano la pellicola già sviluppata.
  **Densità con Hyper Tone acceso** ricalcolava la pellicola a ogni passo (sul PC dell'utente ~270 ms invece di ~20-80): ora la
  mappa di Hyper Tone resta ferma durante il trascinamento e si rifà una volta a slider fermo.
- **v4.43**: **Modalità Movie** (desktop): il pulsante a schermo accanto alla cartella sposta foto e pannello a destra e lascia
  libero il 46 % sinistro della finestra, per un video in Picture-in-Picture mentre si modifica; resta ricordata. Motore: il
  test GPU/CPU della grana per strato ora lavora alla scala dell'anteprima (prima passava comunque) e conferma la GPU;
  `cargo test -p spektrafilm-core` compila di nuovo. La crema nelle luci del bracketing non era un errore della catena
  (eval/V4.md).
- **v4.42**: **Interfaccia desktop a pannelli**: su schermi larghi (orizzontale, da 900 px) la colonna a destra ha
  l'istogramma in alto, le schede Base / Scanner / Trasforma / Effetti e sotto tutti gli strumenti della scheda insieme
  (prima uno slider alla volta come sul telefono, con ~600 px vuoti); Trasforma mostra Raddrizza, Ritaglia, Bordo e
  Cornice uno sotto l'altro. Doppio clic su uno slider lo azzera; la riga di stato sta in fondo alla colonna invece che
  sopra la foto. Telefono e tablet in verticale invariati.
- **v4.41**: **Pulizia dei campioni**: tolti dal repo i 14 DNG che non usa nessun check (restano i 5 dei casi di
  `eval/check/cases.json`, l'ORF e i JPEG kg200). I nomi nei commenti restano come fonte delle misure; i file sono nella
  cronologia git (`samples/README.md`). Nessun cambio all'app, check completo senza regressioni.
- **v4.40**: **Nessuno tiene la luce della scena**: l'inversione metteva sul grigio medio la mediana della foto, così una scena
  scura (un volto al sole in una stanza in ombra, 7 stop di differenza) usciva con la stanza schiarita a grigio (L* 49, l'iPhone
  15) e le ombre tirate 3 volte il contrasto della pellicola, che trasformava i piccoli colori della stanza in dominanti a
  chiazze (muro blu, colonna arancio). Ora il grigio medio è quello dell'esposimetro (1 EV sotto, dove sta la mediana di una
  foto normale, misurato): sulla foto dell'utente stanza 17, volto 88 invece di 93, muri entro ~4 dall'iPhone; le foto normali
  si spostano di ±0,3-0,65 EV ciascuna. **La mascotte sui bianchi bruciati** (Frontier) consiglia Hyper Tone luci + Tono luci
  Soft invece di Densità, che scurisce tutto: sul volto al sole 95,8 -> 79 con la stanza com'era (con Densità -9: volto 88,
  stanza nera). Il Frontier di default resta com'è: come un AutoSetup vero stampa per la stanza e lascia il volto all'operatore.
- **v4.39**: **il colore della grana a grumi, come sulla pellicola**: il colore della nostra grana era un pepe fine pixel per
  pixel, quello delle scansioni Gold vere si raccoglie in piccole chiazze alla scala dei grumi (27-108 µm: 0,04 contro
  0,09-0,25 per unità di grana). Nella pellicola i tre strati non hanno la stessa grana: lo strato del giallo (sensibile al blu)
  ha i cristalli veloci più grossi. Ora anche da noi (motore: `layer_blur_fast`, solo i cristalli grandi, ogni strato con la
  sua forza di prima): nei mezzitoni le chiazze di colore passano da 0,04 a 0,06-0,08 (il vero 0,15), il colore fine non sale
  (nelle luci scende, era il doppio del vero), forza e grandezza della grana come prima (entro 2,5 %). Il colore del rumore
  dello scanner scende da 0,5 a 0,35. La v3 non cambia.
- **v4.38**: **la mascotte non parla da sola**: quando ha un consiglio saltella (due saltelli ogni 2,4 s) e fa la faccia
  sorpresa, senza aprire il fumetto sulla foto; lo apri toccandola, e un secondo tocco (o un tocco sul fumetto) lo richiude.
  Se non ha niente da dire sbatte le palpebre e respira, e toccandola dice che è tutto ok.
- **v4.37**: **Carrier limato, gli angoli**: con il nero sottile della 4.35 gli angoli arrotondati del bordo limato tagliavano
  l'angolo della foto, che spuntava squadrato oltre il nero sul Bordo (screenshot dell'utente). Ora l'angolo del limato segue lo
  spessore del nero (al massimo 2 volte la banda) e dentro il riquadro della foto il nero non lascia mai passare il Bordo.
- **v4.36**: in Trasforma le rotazioni di 90° sono due pulsanti nell'intestazione di Raddrizza (non più strumenti a sé, e
  annulla / ripeti le prende); la Cornice ha la sua icona (una pellicola coi fori).
- **v4.35**: **Bordo e Cornice in Trasforma**, con l'anteprima: il Bordo (il passe-partout colorato attorno alla foto) non è più
  nel foglio di Esporta ma in Trasforma, con un righello a tacche come Raddrizza (0,25 % per tacca, fino al 10 %) e i colori
  sotto; si vede nell'anteprima com'è nell'export. Accanto la Cornice (Nessuna, Bordo nero, Carrier limato, Pellicola intera).
  Bordo e Cornice restano impostati da una foto all'altra. **Carrier limato più fine**: nero ~0,25 % del lato lungo e un
  quarto dell'irregolarità, senza più un bianco suo: fuori dal bordo limato c'è il Bordo che scegli.
- **v4.34**: **meno macchie di colore sui JPEG**: la foto del telefono porta già le sue chiazze di colore (compressione,
  riduzione rumore del telefono) e la pellicola le raddoppia in macchie "digitali" sulla pelle. La riduzione rumore colore (solo
  il colore, prima della pellicola: luce, dettaglio e grana intatti) sui JPEG ora lavora su un raggio 3 volte più largo: sul
  gatto le macchie a media scala passano da 0,67 a 0,38 (la foto originale 0,33). La nostra grana non c'entrava: ha meno
  macchie di colore delle scansioni Gold vere (0,17 contro 0,5-0,7 per unità di grana). E l'export ora pulisce la stessa
  area di pellicola dell'anteprima (prima un quarto, a 12 MP).
- **v4.33**: **la Cornice** (Effetti → Cornice): il bordo della pellicola attorno alla foto, in tre stili.
  **Bordo nero**: la pellicola non esposta attorno al fotogramma, sottile (0,5 % del lato lungo), nero vivo e un po' irregolare, angoli
  arrotondati. **Carrier limato**: come le stampe da portanegativi limato, il bordo esterno del nero frastagliato a colpi di
  lima, il bianco del portanegativi fuori. **Pellicola intera**: la striscia 35 mm con i fori e i numeri dei fotogrammi in ambra,
  senza fotogrammi vicini. È un negativo invertito: la pellicola vuota esce nera, i fori più neri ancora, dove il portanegativi
  copre la luce esce bianco. La Polvere ci finisce sopra (stesso campo, stessa densità per mm), il Bordo colorato va fuori.
  Si vede nell'anteprima e finisce nell'export.
  **La mascotte giudica la foto finale**: il riferimento per dominante e saturazione era il primo render dopo l'apertura, quasi
  sempre Nessuno; ora è la stessa foto con lo scanner scelto e gli slider a default (un render in più, fuori schermo, solo se
  hai toccato qualcosa). Temperatura -2000 su Frontier / Noritsu non passa più per "ok", Saturazione +9 non è più letta come
  dominante gialla, cambiare scanner da solo non la fa parlare.
  **Bug: Frontier → Noritsu (e viceversa) diretto** lasciava nel motore le chiavi dell'altro scanner (l'AutoSetup del Frontier
  pesava le luci): un tramonto in controluce usciva quasi nero. Ora ogni cambio di scanner riparte da un motore pulito.
- **v4.32**: **il rullino in 16 bit**: ridisegnato a 48×48 con sfumature a più toni, contorni colorati e luce da in alto a
  sinistra; respira, sbatte le palpebre e muove la linguetta, e quando parla la bocca segue il testo che si scrive.
  **Il controllo della mascotte non si fa più fregare**: una Temperatura estrema passava per "ok". Ora guarda la dominante
  rispetto alla foto appena aperta (oltre 10 di a*/b* parla) e sui toni meno saturi (oltre 14, più di qualunque scansione Gold
  vera), e la saturazione (×1,7 o ÷2 rispetto alla foto di partenza, o fuori 3..30 di croma); dice "tutto ok" solo se passano
  tutti i controlli.
  **Gradazione fino a Hard5**: dopo Hard2 (l'ultimo livello del Frontier vero) ci sono Hard3, Hard4 e Hard5, stesso passo
  dei livelli esistenti (circa +10 % di contrasto nei mezzitoni ciascuno). Bianchi e neri non si spostano; il prezzo lo pagano
  le luci, più compresse (misurato su una rampa grigia, `eval/out/gradazione_levels.png`).
- **v4.31**: **la mascotte**: un rullino in pixel art (8 bit, disegnato nel codice) nell'angolo della foto guarda il risultato
  e parla solo quando serve: bianchi bruciati, neri chiusi, foto troppo scura o chiara, dominante sui grigi. Le soglie sono
  appena oltre quello che fanno le 20 scansioni Gold vere di `samples/kg200` (parla su 3 di 20: quelle con difetti netti).
  Ogni consiglio porta allo strumento giusto per lo scanner scelto (tasto "Apri …"); un tocco sul fumetto lo zittisce per
  quella foto, un tocco sul rullino lo ripete (o dice che è tutto ok).
  **Tono luci Hard non brucia più i bianchi**: alzava le luci avvicinandole al bianco fino al 42 %, così i toni
  sopra le luci medie tenevano solo il 57 % della loro separazione (pelo bianco, nuvole piatti). Ora il 25 %: tengono il 75 %,
  le luci salgono ancora (meno di prima). Per rendere più luminosa una foto la leva giusta è **Densità +** (schiarisce tutto
  il negativo, la spalla dello scanner tiene il dettaglio dei bianchi), con Tono luci Soft se il cielo sale troppo.
- **v4.30**: **Nessuno: mezzitoni non più schiacciati**. La curva di inversione era fatta di due rette (nero → grigio medio,
  grigio medio → bianco) con un angolo sul grigio medio: sopra, la pendenza si dimezzava e i mezzitoni chiari si
  ammucchiavano subito sopra il grigio (un picco o uno scalino a ~118/255 in ogni istogramma). Ora le due pendenze si
  raccordano dolcemente (in un quinto circa della gamma tonale); nero, grigio medio e bianco restano esattamente dove
  erano (la luminosità media non cambia, niente si brucia), la curva sale sempre. Frontier e Noritsu invariati.
- **v4.29**: **grana come nelle scansioni vere, non sabbia**. Tarata su due riferimenti misurati allo stesso modo, tono per
  tono e nei loro colori (forza, larghezza dei grumi, colore, dettaglio fine): 6 scansioni Frontier di `samples/kg200` (JPEG
  q70: la nostra passata nello stesso JPEG) e 4 scansioni Noritsu HS-1800 35 mm ad alta qualità (5,3 µm/pixel, portate a 12 MP).
  La nostra era una macchia morbida di ~15 µm a ogni tono. Il modello (motore, grana):
  - lo scanner del laboratorio rende nitida la grana (solo la grana: l'immagine resta a Hyper Sharpness);
  - cristalli veloci (pochi, grossi: la grana delle ombre) e lenti (fini: quella delle luci), ognuno con la sua nuvola;
  - il rumore del sensore dello scanner, più forte dove il negativo è denso (le luci), indipendente per canale.
  Frontier / Noritsu: grumi entro ~1 µm da entrambi i riferimenti, forza per tono dentro la variabilità vera (da un
  fotogramma all'altro x3-5), colore della grana nelle luci come il vero. Anteprima ed export uguali, GPU = CPU.
  Scanner Nessuno: grana nuova senza il rumore da laboratorio; verificata sulle scansioni raw vere a banda stretta del
  dataset gold200 (stesse scene, stessa inversione): forza per tono 1,0-1,4 volte la vera, grumi ~2 µm più larghi.
- **v4.28**: **la sovraesposizione come la Gold vera**: una foto schiarita di +3/+5 EV non si slava più. Su un bracket vero
  (Gold 200 su Frontier SP-3000, stessa scena da -3 a +5 EV) il laboratorio stampa tutto quasi uguale; noi a +5 eravamo
  +12 L* e con un terzo del contrasto. Ora: la curva della pellicola continua oltre la vecchia spalla (si appiattiva verso
  +3 EV) e l'AutoSetup può scurire fino a ~7 EV (era ~3, numero senza fonte). A +5 EV: luminosità +3 (vera +2), contrasto
  -11 (vero -14). Le foto esposte normalmente non cambiano (solo le luci più forti), la grana resta quella misurata.
- **v4.27**: **la fila degli strumenti e i formati di ritaglio tornano a scorrere col dito** (l'interruttore della
  vibrazione si prendeva lo scorrimento): lì niente tick, resta su schede, scanner e pulsanti.
- **v4.26**: **vibrazione su iPhone**: ogni tocco su icone, schede, scanner, Azzera, formati di ritaglio, colori e pulsanti
  fa il tick di iOS (sotto il dito c'è un interruttore vero, invisibile: è l'unico modo che iOS permette). Durante il
  trascinamento degli slider iOS non lo consente. Tolto il riquadro di prova.
- **v4.25**: **la nuova interfaccia è quella predefinita** (la classica resta: menu cartella → Interfaccia classica, o `?ui1`).
  Nel menu cartella due pulsanti di prova (A, B) per capire se iOS vibra con un interruttore
  trasparente sotto il dito (lo switch vero vibra, il tick da script no).
- **v4.24**: **luci sature più morbide** (LED, palchi): i colori appena fuori dal gamut vengono riportati dentro gradualmente
  mantenendo la tinta, invece di essere tagliati (i raggi blu del concerto sfumano verso il bianco-azzurro). Soglia alta: le
  foto normali del check non cambiano. Pulizia: tolto dal motore il vecchio Hyper Tone a densità (non più usato da 4.9). Nuova interfaccia: annulla / ripeti
  anche per le rotazioni di 90°.
- **v4.23**: nuova interfaccia: i tempi di render tornano visibili (in alto a sinistra sulla foto; un tocco apre il log).
  Vibrazione: iOS la permette solo dentro un tocco, non durante il trascinamento: lo slider fa un tick al rilascio; nel menu
  cartella c'è una prova (interruttore di iOS e tick dell'app) per capire se il telefono la blocca.
- **v4.22**: **luci LED blu**: un blu fuori gamut (rosso e verde negativi dopo la matrice colore) usciva come un buco nero
  (concerto IDG_20261028_204614_966, il palco). I negativi oltre il rumore del sensore ora sono tagliati come prima della
  4.15; quelli del rumore vicino al nero restano (niente velo blu). Le altre foto del check non cambiano.
- **v4.21**: nuova interfaccia: lo scorrimento segue la direzione, sia tra i gruppi sia tra gli strumenti (verso destra il
  contenuto scorre da sinistra a destra, e viceversa), più ampio e visibile; per gli strumenti si spostano titolo e slider.
- **v4.20**: nuova interfaccia: in Scanner, Magenta e Giallo in fondo alla fila.
- **v4.19**: nuova interfaccia: in Ritaglia i formati si vedono di nuovo per intero; dall'app sulla Home la pagina occupa
  tutto lo schermo (iOS la faceva più corta: restava una fascia vuota sotto le schede).
- **v4.18**: nuova interfaccia (in prova), dopo la prima prova sull'iPhone: Densità / Luminosità e Magenta / Giallo passano in
  Scanner (sono chiavi dello scanner; la scelta Nessuno / Frontier / Noritsu è il primo strumento del gruppo), Base tiene
  camera e pellicola (Esposizione, Luce, Vividezza, Grana, Halation); cambiando strumento si muove solo lo slider, la fila
  resta ferma; pannello più compatto, la riga di stato in basso diventa un avviso sulla foto.
- **v4.17**: **nuova interfaccia, in prova** (File → "Prova la nuova interfaccia", oppure `?ui2`; si torna indietro dal menu
  cartella): uno slider grande alla volta con nome, valore e Azzera; gli strumenti in fila (un punto arancio su quelli
  modificati); quattro gruppi, Base / Scanner / Trasforma / Effetti; annulla / ripeti; Esporta apre un pannello con qualità,
  bordo (slider: 0 = niente bordo) e colore del bordo, poi Foto intera o Instagram, con l'avanzamento. Cambio di gruppo e di
  strumento con un breve scorrimento sfumato; piccola vibrazione agli scatti degli slider (Android; su iPhone da verificare).
  L'interfaccia classica non cambia.
- **v4.16**: **Frontier più fedele al laboratorio vero** (chart reali Color Precision): la curva era rimasta quella di prima del
  cambio di sensore verde della 4.6; rifatta, i bianchi non sono più spenti (a 0 EV −1.3 → −0.1 L*, grigi rms ~2.3 → ~1.8),
  colori invariati in media, anche −3 / +3 / +4 EV migliorano; foto un filo più contrastate e 1-2 L* più scure, come il lab.
  **Noritsu**: pelle meno gialla (+7.6° → +2.7° a 0 EV) e livello di stampa più giusto sulle 20 foto vere (errore 4.6 → 4.2 L*,
  i paesaggi non sono più troppo chiari). Verificato anche Nessuno contro dati veri: la pellicola corrisponde al datasheet
  Kodak E-7022 e sul dataset Gold 200 non c'è più nessuna dominante da correggere.
- **v4.15**: **Hyper Tone ombre senza puntinismo** (foto notturna del concerto, Ombre 5): il pubblico al buio non è più un
  tappeto di puntini blu ma si vede, con le luci nette. Tre cause, tutte corrette: il decoder DNG tagliava a zero il rumore
  sotto il nero e ne faceva un velo blu (ora tiene il segno e media prima di tagliare); la mappa di Hyper Tone partiva da una
  miniatura a punti e prendeva il rumore del sensore per dettaglio (ora è la media dell'area, e il log tiene conto del rumore
  del sensore, letto dal profilo di rumore che l'iPhone scrive nel DNG); dove la mappa schiarisce, il rumore del sensore non
  viene più alzato con l'area (solo l'area e i dettagli veri, le luci restano nette) e i colori che il sensore non distingue
  vanno al neutro invece che a macchie. Zona scura del concerto: rumore 28.7 → 9.1 livelli, colore 15.5 → 5.1. Le altre
  foto del check non cambiano (solo le ombre più profonde di un tramonto, un filo più neutre).
- **v4.14**: Frontier, **gialli-arancio caldi** (foglie d'autunno, ambra) non più marroni: la rotazione verso il rosso che serve
  alla pelle non tocca più i colori vividi. Sul chart Frontier vero: ambra ΔE00 4.7 → 2.9 (tinta −7° → 0°), errore medio
  3.8-4.2 → 3.7-3.8, pelle invariata o meglio.
  **Foto sottoesposte**: misurato anche a −3 / +3 / +4 EV (nuove scansioni vere dei chart, Frontier e Noritsu). Sotto di 3 stop
  i neri del laboratorio sono grigio-blu lattiginosi, i nostri erano caldi: ora tengono il freddo della Gold (Frontier −3 EV
  ΔE00 8.6 → 7.2, anche −1 / +1 / +2 / +3 migliorano; 0 EV 3.8 → 4.0).
- **v4.13**: **Densità** (Frontier / Noritsu) al contrario: + schiarisce la stampa, − la scurisce (come Luminosità di Nessuno).
  Prestazioni: con Hyper Tone attivo Raddrizza e ritaglio non ricalcolano più la mappa (~80 ms per scatto su desktop → ~6 ms:
  la mappa si fa una volta e poi si gira / ritaglia); l'istogramma durante il ritaglio si aggiorna una volta per fotogramma.
- **v4.12**: **formati di ritaglio** in Trasforma, in una striscia a scorrimento con i lati sfumati come il righello:
  Libero, Originale, 1:1, 4:5, 3:4, 2:3, 9:16, ognuno disegnato con la sua forma (orizzontali o verticali, il tasto "gira" li
  ruota). La riga Ritaglia come Raddrizza: nome, formato scelto al centro, tre icone (gira, lucchetto, foto intera; doppio tocco
  sul nome = foto intera).
- **v4.11**: Hyper Tone ombre senza **puntini blu**: dove dà più luce alle zone scure il filtro anti-rumore colore si allarga
  in proporzione (il rumore del sensore, alzato con l'ombra, faceva macchie blu / magenta sui vestiti scuri).
  Niente più evidenziazione / selezione del testo, lente o menu iOS tenendo premuto sull'interfaccia (il log resta copiabile).
- **v4.10**: Hyper Tone ombre di nuovo **freddo / ciano** come sul Frontier, ma uniforme per zona: il rosso riceve il 18 %
  in meno del recupero (quanto lo strato rosso della Gold registra in meno nel piede), niente più macchie di pixel.
  **Bordo bianco** e tela IG ora bianco puro 255 (prima era il bianco carta dello scanner, grigio-azzurro sul Frontier).
- **v4.9**: **Ritaglia** (scheda Trasforma): con la scheda aperta la foto si vede intera con il riquadro del ritaglio sopra
  (griglia dei terzi, la parte tagliata scurita, non tolta); si trascinano gli angoli o il riquadro, il lucchetto tiene le
  proporzioni, "Intera" lo azzera. Fuori da Trasforma la foto È il ritaglio: vignettatura, aberrazione, grana, polvere,
  Hyper Tone, istogramma ed export seguono quello (l'export ha la risoluzione piena del pezzo ritagliato). AutoSetup ed
  esposizione restano misurati sul negativo intero, come in laboratorio. **Hyper Tone rifatto**: dà più luce alle zone
  scure (e meno a quelle chiare) prima della pellicola, invece di schiarire la scansione: niente più ombre grigio-verdi a
  macchie, le ombre hanno il loro dettaglio e colore. Raddrizza e Hyper Tone ora sono allineati (la mappa segue la rotazione).
- **v4.8**: **offline più robusto**: con una rete che non risponde (una tacca, Wi-Fi senza internet) la pagina non resta
  più appesa: dopo 3 s si apre quella salvata (la rete, se risponde dopo, aggiorna la copia). L'app chiede al browser di
  non cancellare la copia offline (`storage.persist`). Su iPhone: usarla dalla schermata Home.
- **v4.7**: **export ritrovabili**: ogni foto esportata porta la parola `finallycoolfilm` (e "Kodak Gold 200", lo scanner)
  nella descrizione EXIF, nel campo Software e nei metadati XMP (descrizione + parole chiave), anche se l'originale non
  aveva EXIF. Quale campo usi la ricerca di Foto su iPhone non è documentato: scritti tutti e tre. I tag dell'originale
  sono ricostruiti per JPEG come già per HEIC / raw (la MakerNote del produttore non è più copiata).
- **v4.6**: **Frontier, rosso e arancio separati**: il sensore verde dello scanner (540 → 555 nm) e i colori per tinta ritarati
  sulle carte Gold del Frontier vero: rosso → arancio 14–19° → 18–28° (vero 27–34°), pelle meno gialla (+8…+14° → +2…+11°),
  errore colore ΔE00 4.10 → 3.93 a tutte le esposizioni. I fiori arancio non si confondono più col rosso. Prezzo: livello un
  po' più incerto sulle foto sovraesposte (errore 2.6 → 3.2 L*). Noritsu e Nessuno invariati.
  **Funziona offline**: alla prima apertura online l'app si salva sul telefono (service worker, `web/sw.js`); senza rete si
  riapre dalla copia salvata, online prende sempre la versione nuova.
- **v4.5**: spiegazioni dei controlli riscritte in parole semplici. Immagini identiche alla 4.4.
- **v4.4**: **Esposizione** in v4 (scheda Pellicola, con Auto): quanta luce riceve la pellicola. Lo scanner rilegge il negativo,
  quindi la stampa resta alla stessa luminosità e cambiano i colori: in una scena interna scura la Gold sottoesposta lavora
  nel piede dello strato verde e un arancio si spacca in rosso e giallo (interno di una zucca, IDG_20261024_153100_228); con 1-2 EV in più
  resta un arancio, come si fa con la pellicola vera. **Frontier**: l'AutoSetup legge le luci sul canale più denso, non solo sul
  verde: un soggetto chiaro e saturo (arancio, cielo al tramonto) non si slava più verso il giallo; i 20 fotogrammi veri 2.8 →
  2.6 L*. Noritsu invariato.
- **v4.3**: **controlli dello scanner più veloci**, stesse immagini: la pellicola sviluppata resta sulla GPU fra un render e
  l'altro, quindi Densità, Gradazione, Tono, Saturazione, Bright, Hyper Tone / Sharpness, i filtri colore e la Luminosità di
  Nessuno rifanno solo la scansione (input, Halation, DIR e grana saltati finché foto, luce e pellicola non cambiano). In headless
  un tasto del laboratorio 0.7 s contro 12.5 s di un cambio di pellicola (CPU che simula la GPU; su telefono il rapporto è minore).
- **v4.2**: **spiegazioni sui controlli**: tieni premuta l'etichetta (sul telefono) o passaci sopra col mouse: cosa fa e dove
  agisce (scena, pellicola, scanner). Un tap e il doppio tap (= 0) restano come prima. Immagini identiche alla 4.1. Numeri della
  4.1 corretti con una misura che rispetta l'esposizione del negativo: errore di luminosità sui 20 fotogrammi veri 8.2 → 2.8 L*.
- **v4.1**: **AutoSetup del Frontier** tarato su tutti i fotogrammi Gold del Frontier vero di Color Precision (5 scene × 4
  esposizioni): il livello si legge per il 60 % dalle grandi zone chiare, non solo dalla media; errore di luminosità 8.2 → 2.8 L*
  (porto −12.4 → +2.0, notte +8.6 → +0.5; il ritratto all'aperto resta ~4 L* più chiaro del vero). **Nessuno: Luminosità**
  (scheda Scanner, ¼ EV a passo): sposta il grigio medio, nero e bianco restano. Più leggera sul telefono, stesse immagini: la
  LUT di Nessuno non si ricostruisce più a ogni foto / passo di Halation (0.75 → 0.08 s), quella del Frontier una volta sola
  al cambio scanner, le conversioni dell'anteprima RAW nel worker (~0.45 s di blocco in meno all'apertura), la memoria GPU
  riusata (export: ~1.7 GB allocati per export → 0; ogni slider 48 MB → 0). Verificati e lasciati come sono: ciano del Frontier
  (solo il ciano-verde D9 è fuori, ed è la nostra catena spettrale, non lo scanner) e magenta del Noritsu (tratto vero della
  macchina).

## Fino alla 4.0

Appunti di allora (dal vecchio README): descrivono anche parti tolte dopo (v3, Luce, Interno, Luci auto).

- **v4.0: la v4 è l'app ufficiale** (decisione dell'utente, senza il test alla cieca previsto): si apre `index.html`;
  v3 e v2 sono state tolte nella 5.2.
  Nessun cambio di immagine: la v4 è identica alla 3.48 `?v4`, la v3 identica alla 3.48 senza parametri.

- Scegli foto → **input**: JPEG → decode EOTF → un'unica inversa generica display→scena (`web/lib/color.js`), nessuna
  misura della pipeline. DNG → luce lineare Rec.2020 con ColorMatrix + ForwardMatrix quando presente.
  ORF Olympus (`web/lib/orf.js`, v3.13): compressione Olympus a 12 bit (algoritmo di dcraw), nero / bilanciamento / ritaglio
  dal MakerNote, matrice colore Adobe del modello (tabella LibRaw); poi lo stesso sviluppo del DNG. Provato su XZ-1; l'ORF a 14 bit
  (OM-1 e successive) non è supportato.
  NEF Nikon (`web/lib/nef.js`): compressione Nikon senza perdita e con perdita a 12 / 14 bit (algoritmo di dcraw / LibRaw) e
  non compresso; nero / bilanciamento / ritaglio dal MakerNote, matrice Adobe del modello (tabella LibRaw: serie D, Z, Df,
  Coolpix A, Nikon 1). Valori grezzi identici a LibRaw su 31 file di raw.pixls.us (D40…D850, D3300, Z 6, Z 7, Z 8…). Rifiutati
  con un messaggio: NEF High Efficiency (HE / HE*), sRAW, D1 / D1X, Coolpix diverse dalla A.
- **Gold 200 spettrale → scanner Frontier SP-3000** (motore, `scanner.frontier`): sensore LED RGB (proxy Status M), D-min
  per canale, bilanciamento per tipo di film, AutoSetup con guardia sulle alte luci, gradazione, saturazione. Il motore
  restituisce il positivo (`io.scan_film` + `scanner.model="frontier"`). Modello inferito: nessun dato misurato sullo
  SP-3000, vedi `eval/FRONTIER.md`.
- Luci automatiche (v3, `web/lib/dodge.js`, `eval/V3.md`): dodging digitale stile Frontier Hyper Tone, dosato sulla foto e sul
  contrasto; slider Contrasto luci = contrasto locale dentro le luci; Ombre = schiarisce le zone scure grandi senza toccare il cielo. `index.html?v2` = app precedente.
- Slider: esposizione (guadagno di scena 2^EV prima della pellicola), contrasto (`frontier.contrast`), alte luci
  (`frontier.highlight`), bianchi (`frontier.whites`), filtri colore dello scanner magenta↔verde e giallo↔blu (`frontier.cmy`, mezzo tasto Frontier per passo da v3.34), nero (`frontier.black_lift`,
  neutro), texture, chiarezza, grana, halation, aberrazione, vignettatura, falloff, polvere (quantità). Auto = esposizione
  automatica del motore + `frontier_auto_setup`. Doppio tap sul cerchio dello slider (o sull'etichetta) = 0 / off, non il
  default di apertura. Esposizione −3…+3 EV (v3.33; l'Auto resta nel suo −2…+2.5 di prima).
- **Vividezza** (Colore, v3.33): solo manuale, 0 = off (stadio saltato, output identico). Croma in OkLab sulla scena prima della
  pellicola: forte sui colori spenti, quasi nulla sui saturi, zero sui grigi, pelle −85 %; mai oltre il tetto di croma per tinta
  misurato sulle scansioni Gold (`scripts/eval/kg200_chroma_ceiling.py`, diviso per il guadagno di croma della pellicola).
- **Temperatura luce** (Colore, v3.35): colore della luce sulla scena, prima della pellicola (la Gold è da luce diurna).
  3500–7500 K (destra = luce più calda), guadagni = bianco di Planck a quella temperatura / a 5500 K, a luminanza costante.
  Diverso da Giallo ↔ Blu (filtro dello scanner, dopo): qui la pellicola reagisce alla luce. A 5500 K guadagni esattamente 1.
- **Interno più morbido (v3.39)**: piede della pellicola R/B 1.9/0.85 → 1.4/0.92, tasti scanner M −0.02 → −0.03 e Y 0.04 → 0:
  ombre profonde ancora teal-verdi ma circa un terzo in meno (gatto a*/b* −9.8/+0.1 → −6.3/+0.1), chiari meno caldi
  (b* +25 → +21, a Contrasto +50 +37 → +32, pelo non rosa: a* +3.5 → +4.0), +1.3 L*. La grana non cambia più con Interno (era ×1.41).
- **v4** (default da v4.0; in prova come `index.html?v4` da v3.40): la Gold 200 "nuda": esposizione dell'iPhone, negativo dal motore e inversione
  neutra (nero / bianco / grigio medio presi dal fotogramma, in mezzo solo la curva della pellicola), niente scanner, niente
  scheda Luce. Dettagli in `eval/V4.md`. Fino alla 3.48 l'app normale era la v3. v3.41: solo la pellicola (niente Luci auto, Texture
  e obiettivo a 0), Grana 3.1× = la Gold misurata. v3.42: confrontata con Gold 200 vera (scansioni a LED R/G/B del dataset
  gold200, `eval/gold200`): il negativo ora è letto a bande strette (625 / 522 / 455 nm) invece che con le curve CIE, e
  l'inibizione DIR è tarata sulla pellicola vera (saturazione 0.84–0.88 → 0.91–0.97 di quella reale); uscita sempre sRGB;
  scheda **Scanner**: Nessuno (la Gold neutra) | Frontier, con Magenta ↔ Verde / Giallo ↔ Blu. Aperto: mezzitoni ancora più
  verdi / freddi della Gold vera (taratura in corso). v3.43: **Hyper Tone** (scheda Scanner, solo Frontier, slider manuale,
  0 = spento): come sul Frontier, schiarisce le grandi zone scure e scurisce le grandi zone chiare durante la scansione
  (spostando la densità lungo la scala dei grigi della pellicola), seguendo i bordi; dettaglio e colori restano.
  v3.44: **Hyper Sharpness** (Scanner, solo Frontier, 0 = spento): nitidezza dello scanner solo sulle strutture, sopra una
  soglia che lascia stare la grana (anche nelle ombre); **AutoSetup** del Frontier robusto alle foto di un colore solo
  (prato, mare, muro): legge il colore dalle zone quasi neutre, una dominante vera viene ancora corretta.
  v3.45: taratura sulla Gold vera, passo 2: strato rosso +0.75 EV (mezzitoni meno verdi / freddi; la curva dei toni coincide
  già a parità di esposizione); Hyper Tone come recupero: lascia stare ±1 EV attorno al grigio medio, solleva come lo
  scanner (uguale sui tre strati) e dove il negativo è vuoto (piede della pellicola) il sollevamento va verso il ciano.
  v3.46: Hyper Tone con **Luci** e **Ombre** separate, 5 livelli ciascuna (come sul SP-3000). **Frontier tarato su un
  Frontier vero** (chart Gold 200 di Color Precision, stessi negativi anche su Noritsu, `eval/frontier_cp`): contrasto più
  deciso con ombre e neri più profondi, colori meno saturi (il Frontier vero tiene l'80 % della croma della chart, noi
  eravamo al 112 %); errore sulle chart ΔE00 7.2 → 6.6, grigi 2.6 → 1.2 L*. Aperto: verdi / ciani saturi ancora più chiari.
  v3.47: Frontier v4, colore per tinta come la 3D LUT del Frontier (luce, saturazione e tinta per rosso / giallo / verde /
  ciano / blu / magenta): verdi e ciani saturi non più troppo chiari, rossi / magenta / blu non più troppo saturi; errore
  sulle chart ΔE00 6.6 → 4.4 (le altre esposizioni 6.0–6.5 → 3.9–4.1). AutoSetup: compensa del tutto l'esposizione e
  corregge di più le dominanti calde (come il Frontier vero sotto tungsteno); luminosità come prima.
  v3.48: scheda Scanner con **Noritsu** (tarato sulle scansioni Noritsu vere di Color Precision: bianchi più aperti, ombre
  calde, AutoSetup che non schiarisce le scene scure) e i **controlli del laboratorio** per Frontier e Noritsu (Densità D,
  Gradazione Soft3…Hard2, Tono luci / ombre, Saturazione, Bright, livelli dal manuale SP-3000). Hyper Tone lavora
  sull'immagine scansionata (prima non agiva sulle foto che l'AutoSetup schiarisce, es. controluce). **Nessuno**: la
  scansione è sull'asse dei grigi della Gold e l'inversione ha un solo nero / bianco: i tramonti non diventano più ciano
  (il cielo resta grigio-azzurro come nel DNG), rocce in ombra e pelo bianco tornano neutri. Crediti e licenze nella
  scheda File.
- **v3.42 (tutte le versioni)**: export raw meno pesante in memoria (strisce a mezza precisione dal worker, il file non è più
  copiato), una foto scelta sopra un'altra ancora in decodifica la annulla senza errori, l'export non si sovrappone più a un
  caricamento, gli export da JPEG non portano più la miniatura EXIF dell'originale, avvio / aggiornamento toccabili.
- **Drag & drop** (v3.35): trascina una foto in qualsiasi punto della pagina, come Scegli foto.
- **ORF (v3.37)**: livello di saturazione del sensore misurato dall'istogramma (XZ-1: 3971, non 4095): le alte luci bruciate
  tornano neutre invece che magenta; file troncato → errore chiaro; aggiunti E-M10 (I–IIIS), OM-5, TG-5/6/7, Stylus 1, SH-2.
- **Interno / luce scarsa** (interruttore nella scheda **Luce**): sottoesposizione fissa di 2 EV prima della pellicola (`INTERNO_EV` in `web/lib/interno.js`), senza dati EXIF. Disattivato a ogni caricamento di foto.
- **Lens** (portato da grain pro e migliorato, `web/lib/lens.js` + shader WebGPU `lens-gpu.js`): aberrazione cromatica laterale
  (calibrata in µm sul 35 mm, max 60 µm), vignettatura in luce lineare e falloff condiviso, applicati alla luce *prima* della pellicola.
- Zoom/pan: pizzica, trascina, doppio tap (adatta ↔ 100%). Tieni premuto **A/B** = originale.
- Layout: su telefono (e tablet in verticale) le impostazioni stanno sotto la foto, in un pannello ridimensionabile con la
  maniglia. Su PC / tablet in orizzontale (finestra orizzontale ≥ 900 × 500 px) foto a sinistra e impostazioni in una
  colonna a destra (schede in alto); su PC: rotella = zoom, trascina = sposta, doppio clic = adatta ↔ 100%.
- **Trasforma** (v3.14): rotazione di 90° a sinistra / destra, per JPEG, HEIC, DNG e ORF, in anteprima e in export. Applicata alla
  sorgente (canvas per le immagini, mappatura degli indici dopo l'orientamento EXIF per i raw): dodge, AutoSetup, grana ed export
  vedono un fotogramma già dritto; slider ed esposizione restano.
- **Raddrizza** (Trasforma): righello a scorrimento stile iPhone (tacca ogni 1°, numero ogni 5°, ±45° al decimo di grado; trascina,
  rotella, frecce; scatta su 0 vicino allo zero; doppio tocco = 0; griglia dei terzi sulla foto mentre trascini). La foto ruota
  attorno al centro e viene ingrandita quanto basta perché non resti nessun angolo vuoto (stesso formato e stessa dimensione in
  uscita). È una trasformazione del campionamento nel passo d'ingresso (lib/tilt.js, GPU e CPU): vignettatura / caduta / aberrazione,
  grana, polvere e bordo restano sul fotogramma d'uscita; anteprima ed export usano le coordinate del fotogramma intero. L'angolo
  resta con la rotazione di 90°, torna a 0 con una nuova foto o con Azzera impostazioni. Esposizione Auto / AutoSetup / mappa del
  dodge sono misurate sul fotogramma intero (raddrizzare non cambia i toni). A 0° nessuna trasformazione (identico a prima).
- **Esporta**: piena risoluzione (max 12.5 MP) a tile 1024 px, una striscia alla volta passata in streaming a jpegli
  (worker, distance 1.0, 4:4:4, baseline sopra 6 MP perché il progressive tiene tutti i coefficienti DCT in heap),
  EXIF dell'originale preservati (più il marcatore `finallycoolfilm`, v4.7), download diretto.
- **Look Gold 200 (v3.16)**: rivisto in 6 giri con un revisore "Kodak Gold 200" su 3 foto molto diverse (luce piena con pelle e cielo,
  interno a luce calda, rocce scure ad alto contrasto): cieli azzurri (saturazione selettiva dei blu chiari nello scanner,
  `saturation_blue`, solo sopra luminanza ~0.22, così pelle, verdi e i blu scuri della carta non si muovono), dodge del cielo meno
  forte, mezzitoni e luci un po' più caldi, ombre profonde senza dominante blu, vignettatura 0.12 e falloff 0.25 di default, grana
  con meno rumore di colore (accoppiamento tra layer 0.45 → 0.72, colore/luminanza ~2.1 → ~1.1 nei mezzitoni). Override in
  `web/app.js` renderParams (`model`); per l'harness: `sf-eval chart --params eval/calib/look_v3.22.json`.
- **Look Gold 200 (v3.17)**: altri 8 giri con il revisore su 10 foto (incluse foto mai viste per verificare che il look
  generalizzi) e un consolidamento per ablazione (tolte le leve senza effetto misurabile). Nello scanner (LUT, costo zero):
  `saturation_blue` esteso ai cieli profondi, `green_hue_shift` solo sui verdi spenti, `saturation_warm` (ambra/pesca, pelle esclusa),
  `cool_neutral_warm` (grigi freddi scuri → neutro-caldi), `highlight_neutral` (bianchi meno gialli, non i caldi saturi).
  **Recupero luci locale** (dodge.js): quando Esposizione / Contrasto spingono le zone chiare verso il bianco, parte della spinta
  viene ripresa dalla loro base locale, come le Luci di Lightroom: texture dell'intonaco al sole 0.29 → 0.67 a Esposizione +0.6 /
  Contrasto +15. Vignettatura / falloff di partenza 0.12 / 0.18 (in v3.16 l'HTML partiva ancora da 0.65 / 0.4). Grana più
  monocromatica dove i tre strati divergono (cieli). Limiti noti in `BUGS.md`.
- **Tramonti / giallo-arancio (v3.19)**: pellicola + scanner rendevano i giallo-arancio ~5° più gialli della scena e del target
  Gold (nuvole al tramonto gialle invece che arancio). La banda calda dello scanner ora si sceglie per tinta (giallo-arancio,
  pelle e rossi esclusi, non i quasi-neutri): `warm_hue_shift` 6° verso il rosso + `saturation_warm` 0.2. Nuvola al tramonto
  tinta 71°/80° → 65°/74° (camera 63°/67°); interni caldi anche loro più vicini alla camera. Harness:
  `sf-eval chart --params eval/calib/look_v3.22.json` (carta 95.5 → 96.4).
- **Alte luci / Bianchi in negativo (v3.20)**: abbassarli ora scurisce le zone chiare *prima della pellicola* (locale, dalla stessa base
  del recupero luci), come bruciare in camera oscura: il negativo ha il dettaglio, quindi muri e cieli restano con texture e colore
  invece di diventare grigi piatti (muro al sole, Alte luci −0.6: texture 0.30 → 0.44, croma 10 → 17). In positivo restano sulla
  curva dello scanner, più delicata. A 0 l'immagine è identica al pixel.
- **Ombre ciano / verde oliva con Interno (v3.21)**: in v3.16 il piede della pellicola era stato neutralizzato (ombre senza dominante,
  per le rocce), e così gli interni avevano perso le ombre fredde tipiche di un Gold sottoesposto. Con Interno acceso il piede torna
  quello della pellicola (R 1.5, B 0.85, zona neutralizzata 2 EV, mezzitoni caldi conservati): gatto, ombre profonde a*/b* +6.6/+6.3 →
  −0.6/0.0. Con Interno spento l'immagine è identica al pixel a prima.
- **Blu e Interno (v3.22)**: confronto con scansioni Gold reali di cielo e mare. I cieli chiari avevano circa il doppio della
  croma e quelli profondi erano più viola: `saturation_blue` 1.0 → 0.15, nuova `blue_hue_shift` 17° verso il ciano solo sui blu
  medi / profondi (cielo alto, mare verde-acqua), l'orizzonte chiaro resta com'è. Carta 96.4 → 96.7 (fail 18 → 13). Con Interno il
  piede della pellicola è più marcato (R 1.9) e `cool_neutral_warm` è spento (scaldava proprio quelle ombre): ombre profonde e
  mezzitoni scuri teal-verde, niente velo magenta, stanza calda.
- **v3.23**: Alte luci / Bianchi in negativo senza artefatti: la v3.20 usava rampe troppo ripide (pendenza > 1), che su texture
  forti nelle luci (pieghe, pelo) invertivano i toni (posterizzazione, bordi disegnati). Ora la spinta cresce con una rampa morbida
  a pendenza ≤ 0.95 in totale: comprime, non inverte mai. Interno: bilanciamento verso verde / giallo (M −0.02, Y +0.04), i chiari
  restano crema e la contaminazione va al verde invece del velo magenta (gatto, chiari a*/b* +2.7/+1.8 → −0.2/+5.5).
- **v3.24**: contrasto alto senza contorni / posterizzazione nelle luci. Il recupero luci (v3.17), con Esposizione + Contrasto
  forti, agiva come una curva per pixel di pendenza fino a 0.75 sulle zone chiare con texture (pieghe, pelo): ora la sua rampa è più
  morbida (pendenza ≤ ~0.4). Gatto a Esposizione +0.5 / Contrasto +83: bordi creati 0.41 → 0.05; il muro al sole tiene un po' meno
  recupero ai contrasti estremi. Interno: lo spostamento verde / giallo è diviso per il fattore del Contrasto (a +83 l'immagine
  diventava verde). Default identici al pixel.
- **v3.25**: tasto **Azzera impostazioni** (scheda File): tutti gli slider a 0 / off, anche quelli con default diverso (grana,
  halation, texture…); Qualità JPEG, interruttori e rotazione restano. **Ombre** va da −100 a +100: in negativo scurisce le zone
  d'ombra prima della pellicola, che scendono nel piede del Gold (il suo limite naturale) invece di tagliarsi al nero. **Nero** si
  chiama **Nostalgia** (è il nero sollevato, l'effetto sbiadito).
- **Chiarezza (v3.26)**: rifatta. Prima era un glow "sognante" (sfocatura larga che colava la luce sui bordi), anche al default 10.
  Ora è contrasto locale dei mezzitoni come in Lightroom, da −100 a +100, prima della pellicola, a ~0.5 mm del fotogramma, con
  base attenta ai bordi (niente aloni sul profilo roccia / cielo). In negativo ammorbidisce i toni locali senza velo né sfocatura.
  Default 0; il glow è tolto anche dal look di base (differenza al default: ΔE medio 0.2–0.45).
- **Export IG (v3.27)**: come "Ridimensiona + Nitidezza per schermo" di Lightroom. Tela 1080×1440 (3:4, il formato della griglia
  dal 2025) in sRGB (il P3 su Instagram spegne i rossi saturi); la foto intera ci sta dentro, il resto è colore carta, così IG non
  taglia: vale anche per le orizzontali. La pellicola viene renderizzata al doppio, poi ridotta con Lanczos-3 in luce lineare
  (`web/lib/igout.js`) e resa nitida per schermo (maschera di contrasto sulla luminanza, σ 0.7 px, soglia morbida che non spinge
  la grana, passi limitati a 14 livelli: niente aloni). Gatto: dettaglio +32 %, grana invariata (0.33 → 0.36).
- **Interno (v3.29)**: ombre profonde e mezzitoni scuri teal-verdi (piede della pellicola), chiari crema / gialli senza magenta.
  Il pelo bianco del gatto (IDG_20261008_160856_907) diventava rosa per due cause, tolte: la scala del bilanciamento col Contrasto
  della v3.24 (ora è il contrario: col Contrasto il tasto magenta va più verso il verde) e la rotazione dei caldi della v3.19 (nata
  per un tramonto particolare, tolta per tutte le foto). Pelo (L* 60–80) a*/b* a Contrasto 0 / +50 / +83: +3.2/+25 · +6.2/+36 ·
  +4.0/+39 (prima +12/+35, riferimento preferito +1.6/+33); ombre profonde a* −7…−10.
- **Nitidezza (v3.30)**: un solo slider (−100…+100) al posto di Quantità / Raggio / Dettaglio / Maschera. Agisce sulla luce della
  scena *prima della pellicola*, quindi la grana (che nasce dopo, nel negativo) non viene mai resa più nitida; raggio fisso sul
  fotogramma (25 µm: uguale in anteprima ed export); soglia automatica sul rumore del sensore (più alta nelle ombre e sui pixel più
  fini dell'export); risultato tenuto dentro min / max dei vicini (niente aloni). In negativo ammorbidisce (obiettivo morbido).
  A +100: acutanza dei bordi +12 % muro, +30 % roccia, +12 % gatto; rumore nelle zone piatte +2 %; nessun bordo creato in più.
  Solo GPU (come Texture e Chiarezza). Default 0: immagine identica al pixel.
- **Grana (v3.31)**: tarata su 20 scansioni Gold 200 vere (`samples/kg200`, misure con `scripts/eval/grainstats.py` sulle zone
  piatte). La nostra era 3–4× più debole e, in proporzione, 3–4× più colorata (puntinato digitale, "strato appiccicato").
  Ora la grana è quasi tutta di luminanza (accoppiamento tra strati 0.72 → 0.97: colore/luma ~1.0 → ~0.45, Gold ~0.5) e il
  default è Grana 2.5× (~60–70 % della Gold misurata; 4× ≈ Gold). Interno: grana ×1.41 invece di ×2. Con la grana a 0
  l'immagine è identica al pixel a prima.
- **Grana più fine (v3.32)**: lo spettro della grana delle 10 scansioni Gold a frame intero ha ~12 % di potenza sotto i 40 µm
  di lunghezza d'onda e grumi (r50) di ~13.5 µm; la nostra 3 % / 18.6 µm (troppo morbida, non "a celle" mancanti). Nuvola di
  colorante 0.65 → 0.45 px di riferimento: 12 % / 14.8 µm. Il motore ora sceglie il kernel discreto che dà la stessa varianza
  della sfocatura integrata sul pixel (sotto ~1 px il kernel campionato sfocava troppo poco): l'anteprima non è più più granulosa
  dell'export visto alla stessa misura (prima +33 % con blur 0.45, +7 % con 0.65). Default 2.5× ≈ 80 % della Gold. Grana 0 invariata.
- **Qualità JPEG** (scheda File, v3.15): 10–100%, scala di jpegli; default 90% = l'export di prima (distance 1.0, identico al byte),
  100% = distance 0.1 (file ~3–4× più grandi). Doppio tap sull'etichetta = 90%. Vale anche per IG.
- **Bordo bianco** (scheda File, attivo di default): nell'export normale mantiene le proporzioni della foto (v3.36): 1 % del lato
  lungo sui lati lunghi, proporzionalmente più spesso sugli altri due (3:4 2736 × 3648 → 36 / 48 px → 2808 × 3744, 3:4 esatto).
- **IG** (qualsiasi orientamento, v3.27): tela fissa 1080 × 1440 (3:4), foto intera dentro senza ritaglio; col bordo almeno
  14 px per lato, il resto della tela va sopra / sotto (o ai lati). L'intera pipeline gira a quella dimensione, così la grana nasce alla risoluzione finale: resa a
  12 MP e poi ridotta si media via; a 1080 sopravvive alla ricompressione di Instagram (test interni, compressione simulata).
- **Pipeline GPU**: la foto va sulla GPU una volta, come texture 8-bit; lens + ingresso (inversa JPEG o matrice DNG) + matrice colore
  girano come primo pass della catena del motore (shader in `lens-gpu.js`, `Engine.process_frame`) e l'uscita torna già RGBA 8-bit
  tramite la LUT di uscita (scanner). Nessun frame float attraversa JS↔wasm: ~4 ms di CPU per frame invece di ~100.
- **Texture** (−1..+1): microcontrasto in luminanza log a ~60 µm (adiacenza della pellicola), edge-aware (niente aloni),
  solo sui mezzitoni, tap prefiltrati (niente aliasing all'export). Negativa = micro-toni più piatti.
- **Chiarezza** (0..1): bagliore dreamy in luce lineare (stile Orton, ~220 µm): la luce delle forme chiare si spande
  sui vicini più scuri, più un velo leggero; i dettagli restano. Sempre attivi: morbidezza ottica di lente + scanner
  (0.6 px) e compressione del crunch da ISP (15–60 µm).
- **Nitidezza della pellicola** (v3.11–3.12): lo scatter della luce nell'emulsione (core 2.2 / coda 9.3 µm) è a metà scala (`SCATTER_SCALE` in `web/app.js`):
  a scala piena toglieva ~35 % del dettaglio fine, visibile nelle luci dove la spalla non lascia contrasto (muri al sole). Il blur
  dye-cloud della grana agisce solo sulla grana, non sull'immagine (prima la Grana accesa ammorbidiva tutta la foto). Muro al sole,
  Grana 1.5 + Texture +100: dettaglio 0.035 → 0.060 (originale 0.068); toni invariati sui 10 DNG di prova; carta colori identica.
- **Pulizia del colore** (sempre attiva, stadio d'ingresso): il rumore di colore del sensore del telefono, invisibile
  nella foto, la saturazione della pellicola lo amplificava ~5× in puntini colorati digitali. Come in laboratorio,
  si media solo la crominanza (RGB / luminanza) su due anelli, rispettando i bordi di luminanza: dettaglio e grana
  restano. Misurato: σC 2.4 → 0.8, colore/luminanza del rumore 0.64 → 0.17 (Gold di riferimento 0.18).
- **Polvere e graffi** (`web/lib/dust.js`): procedurali, niente texture. Granelli irregolari (alcuni sfocati), fibre a curvatura
  casuale, rari graffi lungo lo scorrimento della pellicola, in µm sul fotogramma 36 mm, quindi identici in anteprima ed export.
  Stanno sul negativo e, dopo l'inversione, appaiono bianchi. Layer separato: slider e **Rimescola** non ri-renderizzano nulla.
  Tarati su scansioni reali: quasi solo granelli minuscoli (1–3 px a 12 MP, max ~0.2 mm), fibre rare, sottili, corte e
  arricciate, graffi rari e interrotti (tratti e pause, leggermente ondulati). I segni più vistosi compaiono solo alzando
  la quantità: al 27 % pochi granelli piccoli e quasi mai una fibra; a 1 un fotogramma maneggiato senza cura.
  Default 0 (off, v3.33); Rimescola a polvere spenta la accende al 27 %.
- **Nero** (0..1, default 0, mostrato come 0): neri sollevati dallo scanner, neutri nello spazio scanner.
- Tocca la riga di stato per il **log**; se la scheda muore durante un export, al riavvio il log si apre da solo.
