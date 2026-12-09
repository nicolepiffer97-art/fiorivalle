# Revisione Fiorivalle · 9 dicembre 2026

## Versione protetta

Punto di partenza: `bada2045b60fc8fc21215196d1e9b88f57323b20`. Il ramo remoto `safety/pre-repair-20261209` conserva integralmente la versione precedente. Il lavoro è isolato in `codex/fiorivalle-repair-20261209`.

## Reference recuperate

Consultati la pagina di lavoro del Second Brain e il riepilogo di analisi di Grok Bot. Recuperate anche due immagini di confronto già presenti nella cache locale degli allegati: panoramica della tavola e dettaglio del villaggio. Il pacchetto completo `wwg-ref` con 17 screenshot e 12 video è annotato su un altro computer e non era disponibile qui; non viene dichiarata una nuova visione integrale di quei video.

Fonti originali indicate nell’analisi: [Where Water Goes su DemoFest](https://demofest.net/game/where-water-goes), [profilo dello sviluppatore](https://x.com/wherewatergoes), [canale video](https://www.youtube.com/@wherewatergoesgames). Sono riferimenti visivi, non librerie di asset.

Direzione applicata: tavola sospesa sottile con fianco lilla, sabbia dorata, colline morbide, vegetazione più piccola e distribuita, fiori, acqua azzurra trasparente, tetti rossi, luce calda e notte leggibile. Si mantiene la rotazione della camera richiesta per Fiorivalle, anche se il primo brief della reference descriveva una camera fissa. Il sistema a otto obiettivi viene conservato e reso esplicito.

## Cause e correzioni

| Problema riprodotto | Causa | Correzione |
| --- | --- | --- |
| Laghetto poco distinguibile | Conca non marcata, inquadratura tagliata e acqua disegnata quasi sopra il terreno anziché alla superficie reale | Conca più leggibile, cerchio di destinazione, camera che contiene l’isola, acqua alla quota terreno + profondità |
| Scavo quasi inefficace | Un solo colpo al pointerdown, poi lavoro soltanto sui pointermove | Applicazione continua mentre si tiene premuto e interpolazione spaziale dei gesti rapidi |
| Livello 2 che cresce e si completa da solo | Umidità iniziale molto estesa, campionamento casuale e conteggio anche delle piante iniziali | Crescita a siti stabili sulle nuove rive irrigate; obiettivo sulle nuove piante |
| Passaggi poco chiari e controlli sospesi | Il pulsante “Complete” avviava sempre un replay bloccante, anche prima dell’obiettivo | Avanzamento diretto, pulsante disabilitato finché non pronto, replay separato e interrompibile |
| Alberi che non arrivano | Piante rapide occupavano il limite globale prima della maturazione degli alberi | Posti disponibili per ogni specie, tempi di umidità e spaziatura |
| Cascata assente | Soglia di profondità maggiore della quantità trattenuta dalle celle di scarico | Rilevamento della portata effettiva al bordo |
| Comportamento diverso su dispositivi diversi | Acqua aggiornata a ogni frame senza una frequenza fisica fissa | Passi fissi a 30 Hz e trasferimento limitato dalla differenza di superficie |
| Case sopra sorgenti o cespugli | Esclusione incompleta delle zone occupate | Rispetto della sorgente, impronta asciutta e sgombero dei cespugli nel sedime |
| Ponti disordinati e mulino ingombrante | Ponti duplicati e scala superiore alla campata; mulino quasi al centro del canale | Distanza tra ponti, scala coerente, aggiornamento della quota delle rive e mulino sul terreno asciutto |
| Ripresa incompleta | ID, orologi, animali, ponti e mulino non salvati | Formato v4 con compatibilità v2/v3, copia del precedente salvataggio e archivio per isola |
| Cache di altri siti a rischio | Attivazione del service worker cancellava ogni cache dell’origine | Pulizia limitata ai nomi `fiorivalle-*` |

## Verifiche

La suite Node copre gli otto obiettivi con i semi 1, 4 e 19, la mancata progressione senza azioni, scavo tenuto premuto e gesti rapidi, simulazione a 30/60 frame, salvataggi, ID e spazi delle case. I test nel browser usano gesti nel canvas, verificano l’avanzamento e conservano screenshot delle otto isole, della vista telefono, del villaggio e della notte. Esito locale: 32 test Node superati; otto isole completate nel browser con gesti nel canvas; controllati passaggi, salvataggi, annullamento, replay, camera e touch. Per le attese di crescita il tempo della simulazione è stato accelerato tramite l’API di prova; gesti e passaggi sono stati eseguiti nel canvas e nell’interfaccia. Nessun errore JavaScript raccolto. La build con base `/fiorivalle/` supera anche ricaricamento offline, conservazione delle cache estranee e avvio con salvataggi del browser disabilitati. Il workflow ripete automaticamente i test Node e browser prima di pubblicare.

## Limiti

- La grafica è una reinterpretazione procedurale delle reference, non una replica identica della loro qualità artistica. Non si usano modelli o texture scaricati dal gioco originale.
- Le prove a dimensione telefono emulano il dispositivo. Prestazioni e gesti vanno distinti da una prova su un telefono fisico.
- La simulazione dell’acqua resta una griglia di superfici; non è una simulazione volumetrica completa.
- Il replay è illustrativo: ripete le azioni registrate, con un massimo di 4.000 eventi. La valle originale e il suo salvataggio restano indipendenti dal replay.
- I vecchi salvataggi conservano il loro terreno; la nuova generazione del rilievo si vede iniziando o ricominciando un’isola.
- Il salvataggio resta locale e dipende dallo spazio disponibile nel browser.

## Ripristino

Per tornare alla versione protetta senza riscrivere la storia, creare un commit che ripristini i file dal ramo `safety/pre-repair-20261209`, poi pubblicarlo su `main`. I salvataggi v4 devono essere conservati prima di usare la vecchia versione: il precedente salvataggio è anche mantenuto nella chiave di backup del browser.
