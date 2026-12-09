# Fiorivalle

Una piccola valle arida, da giocare col dito. Scavi un ruscello dalla sorgente: l’acqua segue il solco, si divide e si ferma nei laghetti. Lungo le rive crescono erba, fiori e alberi. Poi arrivano le persone, si fanno una casa dal tetto caldo, un orto e un sentiero.

Non c’è niente da combattere. Si guarda il mondo che si sveglia.

## Come giocare

Sul telefono, in verticale:

- **Scava** trascinando il dito, partendo dalla sorgente. Il solco deve scendere: l’acqua non risale le colline.
- Se il ruscello si ferma, allarga una conca: diventa un laghetto.
- **Riempi** richiude la terra. **Gomma** toglie un oggetto. **Annulla** torna indietro di un gesto.
- **Oggetti**: alberi, fiori, ponte, mulino, pozzo, barca, galline, pecore, lanterna, panchina, arnia. Si posano toccando la valle.
- Il **ponte** unisce le rive quando il fiume taglia la valle da cima a fondo. Il **mulino**, se la corrente lo tocca, attira più famiglie. Il **pozzo** fa crescere un’oasi anche lontano dall’acqua.
- Tocca una persona o una casa per sapere come si chiama e cosa sta facendo.
- Un dito scava. Due dita: pizzica per ingrandire, trascina per spostare, ruota per girare intorno all’isola. Sul computer la rotella ingrandisce, il tasto destro o il centrale ruotano, Maiusc+trascina sposta.
- I **traguardi** sono leggeri: il ruscello, il verde, i vicini, le quattro stagioni.
- Il tempo passa da solo: alba, giorno, tramonto, notte, poi primavera, estate, autunno, inverno.
- I **suoni** sono generati nel browser, spenti all’inizio. Si accendono dal pulsante in alto.
- La valle si **salva da sola** in questo browser. **Nuova valle** ne genera un’altra e dimentica la precedente.

## Avvio

```bash
npm install
npm run dev
```

Poi apri l’indirizzo che stampa Vite. Sul computer puoi usare la modalità dispositivo del browser (circa 390×844, verticale).

```bash
npm test
npm run build
npm run preview
```

## GitHub Pages

La base è relativa (`./`), quindi la build funziona anche in un sottopercorso. Per un percorso assoluto:

```bash
VITE_BASE=/nome-repo/ npm run build
```

Pubblica il contenuto di `dist/`. Il sito è statico: niente server, niente chiavi, funziona offline dopo il primo caricamento (è una PWA, si può aggiungere alla schermata Home).

## Cosa c’è dentro

Vite, un canvas e JavaScript. La valle, l’acqua, le piante e il villaggio stanno in `src/sim.js` e si possono provare senza browser (`npm test`). Il disegno sta in `src/render.js`. Il salvataggio sta in `localStorage`.
