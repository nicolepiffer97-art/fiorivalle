# Fiorivalle

Un piccolo diorama 3D da far rinascere con l’acqua. Otto isole, ciascuna con un obiettivo esplicito, conservano il proprio salvataggio nel browser.

## Giocare

- **Scava:** trascina dalla sorgente per aprire un canale. Tieni premuto per approfondire. Anche un gesto veloce lascia un solco continuo. L’acqua segue la pendenza, riempie le conche e trabocca dai bordi.
- Il **cerchio azzurro** indica la conca da riempire nelle isole 1 e 7: deve ricevere acqua collegata alla sorgente iniziale.
- Il verde e le nuove piante dipendono dalle rive irrigate fuori dall’oasi iniziale. Prima compaiono le canne, poi i cespugli e gli alberi. Il contatore indica le nuove piante richieste dall’obiettivo.
- **Alza, Leviga, Spiana:** modifica le sponde e prepara spazio asciutto e piano per le famiglie. Le case arrivano da sole vicino al nuovo fiume; non possono occupare la sorgente. Scavare sotto una casa o allagarla la rimuove.
- **Pioggia** aggiunge acqua; **Sole** la asciuga temporaneamente; **Sorgente** aggiunge una nuova fonte toccando il terreno.
- Un mulino compare accanto a una corrente abbastanza forte. La ruota si ferma se la corrente si ferma. Sentieri, piccoli ponti, abitanti e pecore accompagnano la crescita della valle.
- **Prossima isola** si attiva quando l’obiettivo è raggiunto. Non occorre guardare un replay. L’ultima isola mostra “Percorso completato”. È possibile continuare a giocare.
- **Rivedi** mostra le azioni registrate; toccalo di nuovo per tornare alla valle. **Annulla** recupera lo stato precedente all’ultimo gesto. **Ricomincia isola** rigenera l’isola corrente e può essere annullato subito.
- Il menu delle isole permette di visitare tutte e otto le mappe e riprendere i rispettivi salvataggi.

### Camera

Telefono: un dito usa lo strumento; due dita spostano, ruotano e ingrandiscono la vista. Quando resta un dito dopo un gesto con due dita, non comincia a scavare. Computer: rotella per lo zoom, trascinamento destro/centrale per ruotare, Maiusc + trascinamento per spostare. **Centra vista** ripristina l’inquadratura. I tasti 1–7 scelgono gli strumenti; Ctrl/Cmd+Z annulla.

### Le otto isole

| Isola | Obiettivo | Condizione |
| --- | --- | --- |
| 1 · La prima sorgente | Riempi il laghetto | Collega la sorgente al cerchio azzurro |
| 2 · Le rive fiorite | 20 nuove piante | Irriga nuove rive; non conta la vegetazione iniziale |
| 3 · Il villaggio | 5 famiglie | Spazio piano, asciutto, vicino al nuovo fiume |
| 4 · Il mulino | Fai comparire il mulino | Corrente con una riva asciutta libera |
| 5 · La cascata | Acqua dal bordo | Apri un canale fino al bordo della tavola |
| 6 · Il bosco | 8 nuovi alberi | Rive umide per circa 48 secondi, con spazio libero |
| 7 · La valle innevata | Riempi la conca | Collega la sorgente al prato cerchiato |
| 8 · La valle verde | 18% di nuova erba | Ramifica l’irrigazione fuori dall’oasi |

## Avvio e verifiche

Richiede Node 22 o successivo.

```sh
npm ci
npm run dev
npm test
npm run build
```

La simulazione usa passi fissi a 30 Hz: acqua e crescita non dipendono dalla frequenza dei fotogrammi. La suite Node verifica tutte le isole con più semi, crescita causale, continuità dello scavo, contenimento dell’acqua, salvataggi e occupazione delle case.

Per le verifiche nel browser (il comando avvia un server locale isolato sulla porta 5180):

```sh
npx playwright install chromium
npm run test:browser
```

I dettagli della revisione e le limitazioni sono in [docs/RIPARAZIONE-2026-12-09.md](docs/RIPARAZIONE-2026-12-09.md).

## Salvataggi

Il salvataggio è locale al browser e non si sincronizza tra dispositivi. Le versioni 2 e 3 restano leggibili. La prima scrittura conserva una copia del precedente salvataggio in `fiorivalle-save-before-repair`; la versione corrente usa ancora `fiorivalle-save-v2` e archivia le isole in `fiorivalle-islands-v1`. Non vengono cancellati i progressi al cambio di isola. Se lo spazio del browser non è disponibile, appare un avviso.

Il terreno di una vecchia partita viene conservato. Per vedere il nuovo rilievo iniziale di un’isola già visitata, usare **Ricomincia isola**; **Annulla** permette di tornare subito allo stato precedente.

## GitHub Pages

Le modifiche su `main` attivano il workflow di test, build e pubblicazione. Base relativa predefinita; per Pages il workflow imposta `VITE_BASE=/fiorivalle/`. Il sito è statico. Dopo il primo caricamento completo il service worker rende disponibili i file anche offline; rimuove solo le cache di Fiorivalle.

Codice e modelli procedurali originali, realizzati con Three.js. Le reference di Where Water Goes sono usate per il confronto e non sono distribuite nella repository.
