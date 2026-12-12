import { LETTER_SPEECH_PT, numberToLetter } from '../types';

const UNITS_PT = [
  '',
  'Um',
  'Dois',
  'Três',
  'Quatro',
  'Cinco',
  'Seis',
  'Sete',
  'Oito',
  'Nove',
];

const TEENS_PT = [
  'Dez',
  'Onze',
  'Doze',
  'Treze',
  'Quatorze',
  'Quinze',
  'Dezesseis',
  'Dezessete',
  'Dezoito',
  'Dezenove',
];

const TENS_PT = [
  '',
  'Dez',
  'Vinte',
  'Trinta',
  'Quarenta',
  'Cinquenta',
  'Sessenta',
  'Setenta',
];

/** Converts a Bingo number (1..75) to its written Portuguese name. */
export function numberToPortugueseWords(num: number): string {
  if (!Number.isInteger(num) || num < 1 || num > 75) return '';
  if (num < 10) return UNITS_PT[num];
  if (num < 20) return TEENS_PT[num - 10];
  const tens = Math.floor(num / 10);
  const unit = num % 10;
  if (unit === 0) return TENS_PT[tens];
  return `${TENS_PT[tens]} e ${UNITS_PT[unit].toLowerCase()}`;
}

/** Formats full callout label, e.g. "Bê • Doze". */
export function formatBallCalloutPt(num: number): string {
  const letter = numberToLetter(num);
  const letterWord = LETTER_SPEECH_PT[letter];
  const numberWord = numberToPortugueseWords(num);
  return `${letterWord} • ${numberWord}`;
}

/** Formats ball code like "B-12" or "B-05". */
export function formatBallCode(num: number): string {
  const letter = numberToLetter(num);
  return `${letter}-${String(num).padStart(2, '0')}`;
}
