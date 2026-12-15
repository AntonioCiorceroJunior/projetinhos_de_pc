import type { BingoPatternId, MiniGameEntry, MiniGameState } from '../types';
import { BUILTIN_PATTERN_IDS } from './patterns';

export const BICHO_ANIMALS: readonly { number: number; name: string; emoji: string }[] = [
  { number: 1, name: 'Avestruz', emoji: '🦩' },
  { number: 2, name: 'Águia', emoji: '🦅' },
  { number: 3, name: 'Burro', emoji: '🫏' },
  { number: 4, name: 'Borboleta', emoji: '🦋' },
  { number: 5, name: 'Cachorro', emoji: '🐶' },
  { number: 6, name: 'Cabra', emoji: '🐐' },
  { number: 7, name: 'Carneiro', emoji: '🐏' },
  { number: 8, name: 'Camelo', emoji: '🐪' },
  { number: 9, name: 'Cobra', emoji: '🐍' },
  { number: 10, name: 'Coelho', emoji: '🐰' },
  { number: 11, name: 'Cavalo', emoji: '🐴' },
  { number: 12, name: 'Elefante', emoji: '🐘' },
  { number: 13, name: 'Galo', emoji: '🐓' },
  { number: 14, name: 'Gato', emoji: '🐱' },
  { number: 15, name: 'Jacaré', emoji: '🐊' },
  { number: 16, name: 'Leão', emoji: '🦁' },
  { number: 17, name: 'Macaco', emoji: '🐒' },
  { number: 18, name: 'Porco', emoji: '🐷' },
  { number: 19, name: 'Pavão', emoji: '🦚' },
  { number: 20, name: 'Peru', emoji: '🦃' },
  { number: 21, name: 'Touro', emoji: '🐂' },
  { number: 22, name: 'Tigre', emoji: '🐯' },
  { number: 23, name: 'Urso', emoji: '🐻' },
  { number: 24, name: 'Veado', emoji: '🦌' },
  { number: 25, name: 'Vaca', emoji: '🐮' },
  { number: 26, name: 'Formiga', emoji: '🐜' },
  { number: 27, name: 'Abelha', emoji: '🐝' },
  { number: 28, name: 'Baleia', emoji: '🐋' },
  { number: 29, name: 'Besouro', emoji: '🪲' },
  { number: 30, name: 'Búfalo', emoji: '🐃' },
  { number: 31, name: 'Canguru', emoji: '🦘' },
  { number: 32, name: 'Castor', emoji: '🦫' },
  { number: 33, name: 'Cisne', emoji: '🦢' },
  { number: 34, name: 'Coruja', emoji: '🦉' },
  { number: 35, name: 'Golfinho', emoji: '🐬' },
  { number: 36, name: 'Esquilo', emoji: '🐿️' },
  { number: 37, name: 'Falcão', emoji: '🦅' },
  { number: 38, name: 'Foca', emoji: '🦭' },
  { number: 39, name: 'Girafa', emoji: '🦒' },
  { number: 40, name: 'Gorila', emoji: '🦍' },
  { number: 41, name: 'Hipopótamo', emoji: '🦛' },
  { number: 42, name: 'Caranguejo', emoji: '🦀' },
  { number: 43, name: 'Flamingo', emoji: '🦩' },
  { number: 44, name: 'Javali', emoji: '🐗' },
  { number: 45, name: 'Lagosta', emoji: '🦞' },
  { number: 46, name: 'Leopardo', emoji: '🐆' },
  { number: 47, name: 'Lobo', emoji: '🐺' },
  { number: 48, name: 'Lontra', emoji: '🦦' },
  { number: 49, name: 'Lula', emoji: '🦑' },
  { number: 50, name: 'Pinguim', emoji: '🐧' },
];

export const DEFAULT_NAMES_POOL: readonly string[] = [
  'Ana', 'Bruno', 'Carlos', 'Daniela', 'Eduardo', 'Fernanda', 'Gabriel', 'Helena', 'Igor', 'Júlia',
  'Karla', 'Lucas', 'Mariana', 'Nicolas', 'Olívia', 'Pedro', 'Rafael', 'Sofia', 'Thiago', 'Vinícius',
  'Wagner', 'Yasmin', 'Alice', 'Bernardo', 'Caio', 'Diana', 'Elisa', 'Felipe', 'Gustavo', 'Heitor',
  'Isabela', 'João', 'Larissa', 'Miguel', 'Natália', 'Otávio', 'Paula', 'Ricardo', 'Sara', 'Tatiana',
  'Vitória', 'Amanda', 'Beatriz', 'Camila', 'Diego', 'Fábio', 'Gisele', 'Hugo', 'Lorena', 'Marcelo',
];

export const DEFAULT_MINI_GAME_STATE: MiniGameState = {
  active: false,
  tab: 'bicho',
  title: 'Sorteio Especial do Intervalo',
  entries: [],
  drawing: false,
  highlightIndex: null,
  winnerIndex: null,
  history: [],
};

export function createBichoEntries(
  count: number,
  previousEntries: readonly MiniGameEntry[] = []
): MiniGameEntry[] {
  const safeCount = Math.max(2, Math.min(50, Math.round(Number.isFinite(count) ? count : 25)));
  const prevById = new Map(previousEntries.map((e) => [e.id, e]));

  return BICHO_ANIMALS.slice(0, safeCount).map((animal) => {
    const id = `bicho-${animal.number}`;
    const prev = prevById.get(id);
    return {
      id,
      label: `${String(animal.number).padStart(2, '0')} - ${animal.name}`,
      emoji: animal.emoji,
      buyer: prev?.buyer ?? '',
      eliminated: prev?.eliminated ?? false,
    };
  });
}

export function createNamesEntries(
  namesOrCount: number | readonly string[],
  previousEntries: readonly MiniGameEntry[] = []
): MiniGameEntry[] {
  const prevById = new Map(previousEntries.map((e) => [e.id, e]));
  let labels: string[];

  if (typeof namesOrCount === 'number') {
    const safeCount = Math.max(2, Math.min(50, Math.round(Number.isFinite(namesOrCount) ? namesOrCount : 20)));
    labels = DEFAULT_NAMES_POOL.slice(0, safeCount);
  } else {
    labels = namesOrCount
      .map((s) => s.trim().slice(0, 48))
      .filter(Boolean)
      .slice(0, 60);
  }

  return labels.map((name, idx) => {
    const id = `nome-${idx + 1}`;
    const prev = prevById.get(id);
    return {
      id,
      label: name,
      emoji: '🎟️',
      buyer: prev && prev.label === name ? prev.buyer : '',
      eliminated: prev && prev.label === name ? Boolean(prev.eliminated) : false,
    };
  });
}

export function pickRandomEligibleIndex(
  entries: readonly MiniGameEntry[],
  rng: () => number = Math.random
): number | null {
  const eligible: number[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    if (!entries[i]?.eliminated) {
      eligible.push(i);
    }
  }
  if (eligible.length === 0) return null;
  const pick = Math.floor(rng() * eligible.length);
  return eligible[Math.min(eligible.length - 1, Math.max(0, pick))];
}

const NA_LOUCA_POOL: readonly BingoPatternId[] = BUILTIN_PATTERN_IDS.filter(
  (id) => id !== 'full_card'
);

export function pickNextNaLoucaPattern(
  currentPatternId: BingoPatternId,
  rng: () => number = Math.random
): BingoPatternId {
  const candidates = NA_LOUCA_POOL.filter((id) => id !== currentPatternId);
  const pool = candidates.length > 0 ? candidates : BUILTIN_PATTERN_IDS;
  const idx = Math.floor(rng() * pool.length);
  return pool[Math.min(pool.length - 1, Math.max(0, idx))];
}
