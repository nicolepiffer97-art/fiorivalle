import { mulberry32 } from './rng.js'

export const COLS = 22
export const ROWS = 34
export const DAY_LEN = 42

export const SEASONS = ['Primavera', 'Estate', 'Autunno', 'Inverno']

export const NAMES = [
  'Giulia', 'Marco', 'Lucia', 'Pietro', 'Chiara', 'Andrea', 'Sofia', 'Luca',
  'Marta', 'Elena', 'Giovanni', 'Nora', 'Matteo', 'Bianca', 'Rocco', 'Adele',
  'Nina', 'Elio', 'Pina', 'Saverio', 'Teresa', 'Leo', 'Emma', 'Davide',
  'Greta', 'Antonio', 'Irene', 'Paolo', 'Alice', 'Franco', 'Noemi', 'Silvia',
  'Giorgio', 'Anita', 'Tommaso', 'Lara', 'Enrico', 'Clara', 'Stefano', 'Rosa',
  'Viola', 'Bruno', 'Lidia', 'Cesare', 'Olga', 'Dario', 'Fiamma', 'Nico'
]

const VALLEY_A = ['Fonte', 'Rio', 'Poggio', 'Prato', 'Selva', 'Costa', 'Piano', 'Borgo']
const VALLEY_B = ['Chiara', 'Serena', 'Miele', 'Lenta', 'Fiorita', 'Dolce', 'Verde', 'Alta', 'Antica', 'Sole']

export function valleyName(seed) {
  const rng = mulberry32((seed ^ 0x51f15e) >>> 0)
  const a = VALLEY_A[Math.floor(rng() * VALLEY_A.length)]
  const b = VALLEY_B[Math.floor(rng() * VALLEY_B.length)]
  return `Valle di ${a} ${b}`
}

export const ITEMS = [
  { type: 'tree', name: 'Albero', desc: 'Ombra, uccelli e un po’ di frescura.', needs: 'Terra asciutta' },
  { type: 'flowers', name: 'Fiori', desc: 'Rallegrano chi passa di lì.', needs: 'Terra asciutta' },
  { type: 'bridge', name: 'Ponte', desc: 'Unisce le rive: il villaggio può andare oltre il fiume.', needs: 'Sull’acqua, tra due rive' },
  { type: 'mill', name: 'Mulino', desc: 'Se la corrente lo tocca, arrivano più famiglie.', needs: 'A riva, dove l’acqua scorre' },
  { type: 'well', name: 'Pozzo', desc: 'Fa crescere un’oasi anche lontano dal fiume.', needs: 'Terra asciutta' },
  { type: 'boat', name: 'Barca', desc: 'Qualcuno uscirà a pescare.', needs: 'Acqua abbastanza fonda' },
  { type: 'chickens', name: 'Galline', desc: 'Vita nel cortile, e un po’ di chiasso buono.', needs: 'Erba o terra umida' },
  { type: 'sheep', name: 'Pecore', desc: 'Pascolano e tengono compagnia.', needs: 'Un prato' },
  { type: 'lantern', name: 'Lanterna', desc: 'Di sera la gente resta fuori, nella luce calda.', needs: 'Terra asciutta' },
  { type: 'bench', name: 'Panchina', desc: 'Un posto per fermarsi a guardare.', needs: 'Vicino all’acqua, a un sentiero o a una casa' },
  { type: 'hive', name: 'Arnia', desc: 'Le api aiutano fiori e orti intorno.', needs: 'Tra l’erba' }
]

export const GOALS = [
  { id: 'ruscello', title: 'Il ruscello', detail: 'L’acqua segue un canale che hai scavato.' },
  { id: 'verde', title: 'Il primo verde', detail: 'Lungo l’acqua crescono otto alberi.' },
  { id: 'vicini', title: 'I vicini', detail: 'Qualcuno si costruisce una casa.' },
  { id: 'sentiero', title: 'Il sentiero', detail: 'Un sentiero unisce due case.' },
  { id: 'orto', title: 'L’orto', detail: 'Un orto dà i suoi frutti.' },
  { id: 'ponte', title: 'Due rive', detail: 'Qualcuno attraversa un ponte.' },
  { id: 'mulino', title: 'Il mulino', detail: 'La ruota gira nell’acqua corrente.' },
  { id: 'dieci', title: 'Dieci anime', detail: 'Il villaggio conta dieci abitanti.' },
  { id: 'oasi', title: 'L’oasi', detail: 'Un pozzo fa crescere piante lontano dal fiume.' },
  { id: 'sera', title: 'Luci della sera', detail: 'Una lanterna è accesa quando fa buio.' },
  { id: 'barca', title: 'In barca', detail: 'Qualcuno pesca in barca.' },
  { id: 'anno', title: 'L’anno intero', detail: 'La valle ha visto tutte e quattro le stagioni.' }
]

export function itemByType(type) {
  return ITEMS.find((item) => item.type === type)
}
