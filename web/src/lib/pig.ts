import { plain } from './question';

/** Humor do porquinho parado, conforme o que sobra no mês */
export type PigMood = 'cool' | 'happy' | 'worried' | 'broke' | 'sleeping';

/** O que acabou de acontecer: define o movimento e o que sai voando */
export type PigAction = 'spend' | 'faint' | 'earn' | 'relief' | 'poke' | 'dizzy';

export interface PigEvent {
  action: PigAction;
  text: string;
  /** Muda a cada reação, para a animação recomeçar */
  at: number;
}

/** Frases por nome de tag (sem acento). Brincam com a compra, nunca com a pessoa. */
const BY_TAG: [RegExp, string[]][] = [
  [/mercado|feira/, ['A geladeira agradece.', 'Foi com fome, né? Eu sei.', 'Só ia comprar pão…']],
  [/alimenta|restaurante|delivery|lanche/, ['Pelo menos estava gostoso?', 'Bacon não, por favor.', 'Barriga cheia, cofre nem tanto.']],
  [/transporte|carro|combust|estaciona/, ['Vrum, vrum!', 'E a pé, ninguém vai?', 'O posto mandou um abraço.']],
  [/saude|farmacia|academia/, ['Saúde em primeiro lugar!', 'Essa eu aprovo.', 'Oinc saudável!']],
  [/lazer|viagem|cinema/, ['Você merece. Eu acho.', 'Me leva junto na próxima!', 'Diversão também é investimento, né?']],
  [/casa|movel|moveis|manutencao/, ['Lar, caro lar.', 'Casa: a assinatura mais longa que existe.']],
  [/pet/, ['O pet aprovou essa.', 'E presente pra porco, tem?']],
  [/educa|livro|curso/, ['Cabeça cheia, cofre mais leve.', 'Essa volta com juros!']],
  [/streaming|assinatura/, ['Vai assistir mesmo, né?', 'Mais um para escolher por 40 minutos.']],
  [/presente|aniversario/, ['Que fofura!', 'Meu aniversário também está chegando…']],
  [/roupa|beleza/, ['Vai arrasar!', 'O armário ainda tinha espaço?']],
  [/imposto|seguro/, ['Essa ninguém gosta.', 'Respira… passou.']],
];

const PHRASES = {
  spend: ['Lá se vai uma moedinha…', 'Tchau, dinheirinho!', 'Ai! Senti essa.', 'Anotado. Doeu, mas anotado.', 'Voa, voa, dinheirinho…'],
  faint: ['Segura que eu vou desmaiar…', 'Me avisa quando acabar.', 'Essa eu senti no cofrinho.'],
  earn: ['Opa! Pode mandar mais.', 'Nham, nham, moedinhas!', 'Hoje tem festa no cofre!'],
  relief: ['Ufa! Voltou pro cofrinho.', 'Nunca nem vi esse gasto.', 'Gostei. Apaga mais um?'],
  cheaper: ['Gostei mais assim.', 'Já respirei melhor.'],
  pricier: ['Subiu, é?', 'Ih, cresceu.'],
  dizzy: ['Tá tudo rodando…', 'Para, para! Vou devolver as moedas!'],
};

const POKES: Record<PigMood, string[]> = {
  cool: ['Tô chique hoje.', 'Pode olhar, não cobro.', 'Vida de cofre cheio.'],
  happy: ['Oinc!', 'Ei, faz cócegas!', 'Tô de olho, hein?'],
  worried: ['Aqui dentro tem eco… eco…', 'Devagar com o cartão!', 'Uma moedinha, por favor?'],
  broke: ['Oi? Tem alguém aí?', 'Só achei uma teia de aranha.'],
  sleeping: ['Zzz… que horas são?', 'Só mais cinco minutinhos…'],
};

let last = '';
/** Sorteia uma frase, sem repetir a anterior */
const pick = (list: string[]) => {
  const options = list.length > 1 ? list.filter(p => p !== last) : list;
  last = options[Math.floor(Math.random() * options.length)];
  return last;
};

const event = (action: PigAction, text: string): PigEvent => ({ action, text, at: Date.now() });

export const spendEvent = (tagName: string | undefined, isBig: boolean) => {
  if (isBig) return event('faint', pick(PHRASES.faint));
  const name = plain(tagName ?? '');
  return event('spend', pick(BY_TAG.find(([pattern]) => name && pattern.test(name))?.[1] ?? PHRASES.spend));
};
export const earnEvent = () => event('earn', pick(PHRASES.earn));
export const reliefEvent = () => event('relief', pick(PHRASES.relief));
export const changeEvent = (difference: number) => difference > 0 ? event('spend', pick(PHRASES.pricier)) : event('relief', pick(PHRASES.cheaper));
export const pokeEvent = (mood: PigMood, isDizzy: boolean) => isDizzy ? event('dizzy', pick(PHRASES.dizzy)) : event('poke', pick(POKES[mood]));

export const moodOf = (level: 'alta' | 'media' | 'baixa', balance: number, hour: number): PigMood =>
  hour >= 23 || hour < 6 ? 'sleeping'
    : balance < 0 ? 'broke'
    : level === 'alta' ? 'cool' : level === 'media' ? 'happy' : 'worried';
