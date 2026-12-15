import {
  BINGO_LETTERS,
  LETTER_SPEECH_PT,
  TOTAL_NUMBERS,
  numberToLetter,
  type AISettings,
  type BingoLetter,
  type BingoPersistedState,
  type ShowmanPersonality,
} from '../types';
import { getEventTheme } from './eventThemes';

export interface ShowmanCallout {
  shortLabel: string;
  spokenText: string;
  isMilestone: boolean;
}

export interface ShowmanPersonalityInfo {
  id: ShowmanPersonality;
  name: string;
  description: string;
  emoji: string;
}

export const SHOWMAN_PERSONALITIES: ShowmanPersonalityInfo[] = [
  {
    id: 'tv_classico',
    name: 'Show de TV Clássico',
    description: 'Estilo apresentador de auditório vibrante e tradicional.',
    emoji: '📺',
  },
  {
    id: 'quermesse',
    name: 'Quermesse & Festa',
    description: 'Caloroso, popular e animado como festa de praça.',
    emoji: '🎪',
  },
  {
    id: 'cassino',
    name: 'Cassino Elegante',
    description: 'Sofisticado, sereno e com ritmo de salão de gala.',
    emoji: '🎩',
  },
  {
    id: 'divertido',
    name: 'Animado em Família',
    description: 'Leve, carismático e divertido para todas as idades.',
    emoji: '🎉',
  },
];

/**
 * Complete culturally authentic, family-friendly Brazilian Portuguese
 * callout dictionary for all 75 balls (1 through 75).
 */
export const TRADITIONAL_CALLOUTS_PT: Record<number, string> = {
  // Coluna B (1 - 15)
  1: 'Começo de jogo!',
  2: 'O parzinho da sorte!',
  3: 'O trio da alegria!',
  4: 'Os quatro cantos da mesa!',
  5: 'Mão cheia na área!',
  6: 'Meia dúzia redondinha!',
  7: 'A conta do mentiroso!',
  8: 'O biscoito da sorte!',
  9: 'Pingo no pé!',
  10: 'A camisa do Pelé!',
  11: 'Um atrás do outro!',
  12: 'Uma dúzia certinha!',
  13: 'Número da sorte!',
  14: 'A dupla do sete!',
  15: 'Festa de debutante!',

  // Coluna I (16 - 30)
  16: 'O leão da galera!',
  17: 'A flecha certeira!',
  18: 'Maioridade chegou!',
  19: 'Quase na casa dos vinte!',
  20: 'O peru da ceia!',
  21: 'Vinte e um, jogo de craque!',
  22: 'Dois patinhos na lagoa!',
  23: 'O craque do meio-campo!',
  24: 'Vinte e quatro horas de festa!',
  25: 'Dia de Natal!',
  26: 'As letras do alfabeto!',
  27: 'Ritmo firme no sorteio!',
  28: 'Fevereiro inteirinho!',
  29: 'Dia de São Pedro!',
  30: 'Trintão de respeito!',

  // Coluna N (31 - 45)
  31: 'Último dia do mês!',
  32: 'Sorriso completo!',
  33: 'A idade de Cristo!',
  34: 'Acelera essa cartela!',
  35: 'No coração do tabuleiro!',
  36: 'Três dúzias na conta!',
  37: 'Temperatura subindo!',
  38: 'Exatamente no meio do jogo!',
  39: 'Bateu na porta dos quarenta!',
  40: 'A quarentena!',
  41: 'Boa fase no globo!',
  42: 'A resposta do universo!',
  43: 'Firme no centro da cartela!',
  44: 'Duas cadeirinhas!',
  45: 'Fim do primeiro tempo!',

  // Coluna G (46 - 60)
  46: 'Começou o segundo tempo!',
  47: 'Olha a sorte grande!',
  48: 'Quatro dúzias caprichadas!',
  49: 'Sete vezes sete!',
  50: 'Meio século!',
  51: 'Uma boa ideia!',
  52: 'As semanas do ano!',
  53: 'Cinquenta e três, olha a vez!',
  54: 'Na cola do cinquenta e cinco!',
  55: 'Dois anzóis na lagoa!',
  56: 'Capricha na marcação!',
  57: 'Confere o bilhete!',
  58: 'A primeira estrela do Brasil!',
  59: 'Quase fechando a hora!',
  60: 'Sessentão na área!',

  // Coluna O (61 - 75)
  61: 'Abrindo a coluna final!',
  62: 'O bicampeonato!',
  63: 'Firme e forte na disputa!',
  64: 'Casas do tabuleiro de xadrez!',
  65: 'Aposentadoria merecida!',
  66: 'Um tapa atrás da orelha!',
  67: 'Jogo pegando fogo!',
  68: 'Reta decisiva no globo!',
  69: 'De ponta cabeça!',
  70: 'Beirando o final!',
  71: 'Olho vivo na cartela!',
  72: 'Seis dúzias na mesa!',
  73: 'Quase no topo da tabela!',
  74: 'A penúltima pedra!',
  75: 'Fim da linha!',
};

export function getTraditionalCallout(num: number): string {
  const n = Math.trunc(num);
  return TRADITIONAL_CALLOUTS_PT[n] ?? `Pedra número ${n}!`;
}

export function getPersonalityLabel(p: ShowmanPersonality): {
  name: string;
  description: string;
  emoji: string;
} {
  const found =
    SHOWMAN_PERSONALITIES.find((item) => item.id === p) ?? SHOWMAN_PERSONALITIES[0];
  return {
    name: found.name,
    description: found.description,
    emoji: found.emoji,
  };
}

// ---------------------------------------------------------------------------
// Rotating non-repeating template picker
// ---------------------------------------------------------------------------

let lastTemplateId = '';
let rotationStep = 0;

function pickNonRepeating<T>(
  groupKey: string,
  items: readonly T[],
  seed: number
): T {
  if (items.length <= 1) {
    return items[0];
  }
  rotationStep = (rotationStep + 1) % 10000;
  let index = Math.abs(seed + rotationStep) % items.length;
  let candidateId = `${groupKey}:${index}`;
  if (candidateId === lastTemplateId) {
    index = (index + 1) % items.length;
    candidateId = `${groupKey}:${index}`;
  }
  lastTemplateId = candidateId;
  return items[index];
}

// ---------------------------------------------------------------------------
// Personality phrase templates (kept punchy: 1 short sentence, ~4-10 words)
// ---------------------------------------------------------------------------

type TemplateFn = (ctx: {
  callout: string;
  letter: BingoLetter;
  spokenLetter: string;
  num: number;
  streak: number;
  prize: string;
  pattern: string;
}) => string;

const PERSONALITY_BALL_TEMPLATES: Record<ShowmanPersonality, readonly TemplateFn[]> = {
  tv_classico: [
    ({ callout }) => `Olha ela aí: ${callout}`,
    ({ callout }) => `Atenção auditório: ${callout}`,
    ({ callout }) => `Marca na cartela: ${callout}`,
    ({ callout }) => `No palco da sorte: ${callout}`,
    ({ callout }) => `Confere comigo: ${callout}`,
    ({ callout }) => `Atenção total: ${callout}`,
  ],
  quermesse: [
    ({ callout }) => `Êta beleza: ${callout}`,
    ({ callout }) => `Segura o coração: ${callout}`,
    ({ callout }) => `Bora marcar, pessoal! ${callout}`,
    ({ callout }) => `Olha a sorte aí: ${callout}`,
    ({ callout }) => `Capricha na cartela: ${callout}`,
    ({ callout }) => `Anota essa, meu povo: ${callout}`,
  ],
  cassino: [
    ({ callout }) => `Bola elegante: ${callout}`,
    ({ callout }) => `Mesa atenta: ${callout}`,
    ({ callout }) => `Jogada de classe: ${callout}`,
    ({ callout }) => `Confira sua cartela: ${callout}`,
    ({ callout }) => `Lance refinado: ${callout}`,
    ({ callout }) => `Com distinção: ${callout}`,
  ],
  divertido: [
    ({ callout }) => `Oba! ${callout}`,
    ({ callout }) => `Quem tem essa aí? ${callout}`,
    ({ callout }) => `Olha que legal: ${callout}`,
    ({ callout }) => `Marca rapidinho: ${callout}`,
    ({ callout }) => `Essa é boa! ${callout}`,
    ({ callout }) => `Olho na cartela: ${callout}`,
  ],
};

const PERSONALITY_STREAK_TEMPLATES: Record<ShowmanPersonality, readonly TemplateFn[]> = {
  tv_classico: [
    ({ streak, spokenLetter }) =>
      `Incrível! ${streak} seguidas na coluna ${spokenLetter}!`,
    ({ streak, spokenLetter }) =>
      `Atenção: ${streak} bolas seguidas no ${spokenLetter}!`,
  ],
  quermesse: [
    ({ streak, spokenLetter }) =>
      `Eita sequência! ${streak} seguidas na coluna ${spokenLetter}!`,
    ({ streak, spokenLetter }) =>
      `Vixe! Já são ${streak} seguidas no ${spokenLetter}!`,
  ],
  cassino: [
    ({ streak, spokenLetter }) =>
      `Sequência rara: ${streak} seguidas na coluna ${spokenLetter}.`,
    ({ streak, spokenLetter }) =>
      `Impressionante: ${streak} lances seguidos no ${spokenLetter}.`,
  ],
  divertido: [
    ({ streak, spokenLetter }) =>
      `Uau! ${streak} seguidas na coluna ${spokenLetter}!`,
    ({ streak, spokenLetter }) =>
      `Não para mais! ${streak} vezes a coluna ${spokenLetter}!`,
  ],
};

const PERSONALITY_HOT_COLUMN_TEMPLATES: Record<ShowmanPersonality, readonly TemplateFn[]> = {
  tv_classico: [
    ({ spokenLetter, callout }) => `Coluna ${spokenLetter} fervendo! ${callout}`,
    ({ spokenLetter }) => `A coluna ${spokenLetter} está dominando o globo!`,
  ],
  quermesse: [
    ({ spokenLetter, callout }) => `Coluna ${spokenLetter} pegando fogo! ${callout}`,
    ({ spokenLetter }) => `O ${spokenLetter} tá que tá hoje, pessoal!`,
  ],
  cassino: [
    ({ spokenLetter, callout }) => `Coluna ${spokenLetter} em destaque: ${callout}`,
    ({ spokenLetter }) => `Forte tendência na coluna ${spokenLetter}.`,
  ],
  divertido: [
    ({ spokenLetter, callout }) => `Coluna ${spokenLetter} super quente! ${callout}`,
    ({ spokenLetter }) => `Todo mundo de olho na coluna ${spokenLetter}!`,
  ],
};

// ---------------------------------------------------------------------------
// Context helpers
// ---------------------------------------------------------------------------

function getColumnCounts(drawn: number[]): Record<BingoLetter, number> {
  const counts: Record<BingoLetter, number> = { B: 0, I: 0, N: 0, G: 0, O: 0 };
  for (const n of drawn) {
    if (n >= 1 && n <= TOTAL_NUMBERS) {
      counts[numberToLetter(n)] += 1;
    }
  }
  return counts;
}

function getTrailingColumnStreak(sequence: number[]): {
  letter: BingoLetter | null;
  count: number;
} {
  if (sequence.length === 0) {
    return { letter: null, count: 0 };
  }
  const lastLetter = numberToLetter(sequence[sequence.length - 1]);
  let count = 1;
  for (let i = sequence.length - 2; i >= 0; i -= 1) {
    if (numberToLetter(sequence[i]) === lastLetter) {
      count += 1;
    } else {
      break;
    }
  }
  return { letter: lastLetter, count };
}

function shortenPhrase(text: string, maxChars: number): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1).trimEnd()}…`;
}

// ---------------------------------------------------------------------------
// Main Showman generators
// ---------------------------------------------------------------------------

export function generateBallShowmanCallout(
  num: number,
  drawn: number[],
  ai: AISettings,
  patternOrNames?: string | string[]
): ShowmanCallout {
  const shortLabel = getTraditionalCallout(num);

  if (!ai.showman_enabled) {
    return {
      shortLabel,
      spokenText: shortLabel,
      isMilestone: false,
    };
  }

  const sequence =
    drawn.length > 0 && drawn[drawn.length - 1] === num ? drawn : [...drawn, num];
  const drawCount = sequence.length;
  const remainingCount = Math.max(0, TOTAL_NUMBERS - drawCount);
  const letter = numberToLetter(num);
  const spokenLetter = LETTER_SPEECH_PT[letter];
  const counts = getColumnCounts(sequence);
  const colCount = counts[letter];
  const streakInfo = getTrailingColumnStreak(sequence);
  const personality: ShowmanPersonality = ai.personality;
  const prize = ai.current_prize.trim();
  const pattern = Array.isArray(patternOrNames)
    ? patternOrNames.map((p) => p.trim()).filter(Boolean).slice(0, 3).join(', ')
    : (patternOrNames ?? '').trim();

  // 1. Key game milestones (highest priority)
  if (drawCount === 1) {
    const firstMsg = prize
      ? `Primeira pedra da rodada valendo ${shortenPhrase(prize, 28)}!`
      : `Primeira pedra na mesa! ${shortLabel}`;
    return { shortLabel, spokenText: firstMsg, isMilestone: true };
  }

  if (drawCount === TOTAL_NUMBERS || remainingCount === 0) {
    return {
      shortLabel,
      spokenText: 'Última pedra do globo! Fim da linha!',
      isMilestone: true,
    };
  }

  if (remainingCount === 5) {
    return {
      shortLabel,
      spokenText: 'Atenção máxima! Faltam só cinco pedras!',
      isMilestone: true,
    };
  }

  if (drawCount === 65) {
    return {
      shortLabel,
      spokenText: 'Sessenta e cinco pedras! Reta final eletrizante!',
      isMilestone: true,
    };
  }

  if (drawCount === 50) {
    return {
      shortLabel,
      spokenText: 'Cinquenta pedras sorteadas! Jogo pegando fogo!',
      isMilestone: true,
    };
  }

  if (drawCount === 25) {
    return {
      shortLabel,
      spokenText: 'Vinte e cinco pedras já saíram! Esquenta o jogo!',
      isMilestone: true,
    };
  }

  if (colCount === 15) {
    return {
      shortLabel,
      spokenText: `Coluna do ${spokenLetter} completa! Todas as quinze saíram!`,
      isMilestone: true,
    };
  }

  const ctx = {
    callout: shortLabel,
    letter,
    spokenLetter,
    num,
    streak: streakInfo.count,
    prize,
    pattern,
  };

  // 2. Consecutive same-column streak (3+ in a row!)
  if (streakInfo.count >= 3) {
    const tmpl = pickNonRepeating(
      `streak:${personality}`,
      PERSONALITY_STREAK_TEMPLATES[personality],
      drawCount + num
    );
    return {
      shortLabel,
      spokenText: tmpl(ctx),
      isMilestone: false,
    };
  }

  // 3. Column heating up (11+ balls drawn in this column, periodic highlight)
  if (colCount >= 11 && drawCount % 3 === 0) {
    const tmpl = pickNonRepeating(
      `hot:${personality}`,
      PERSONALITY_HOT_COLUMN_TEMPLATES[personality],
      drawCount + colCount
    );
    return {
      shortLabel,
      spokenText: tmpl(ctx),
      isMilestone: false,
    };
  }

  // 4. Periodic subtle prize / pattern / theme flavor (every 8th ball)
  if (drawCount > 5 && drawCount % 8 === 0) {
    if (prize && (drawCount % 16 === 0 || !pattern)) {
      return {
        shortLabel,
        spokenText: `De olho no prêmio: ${shortenPhrase(prize, 28)}!`,
        isMilestone: false,
      };
    }
    if (pattern) {
      return {
        shortLabel,
        spokenText: `Valendo ${shortenPhrase(pattern, 26)}! ${shortLabel}`,
        isMilestone: false,
      };
    }
  }

  // 5. Standard charismatic personality callout (never repeating template twice)
  const tmpl = pickNonRepeating(
    `ball:${personality}`,
    PERSONALITY_BALL_TEMPLATES[personality],
    num + drawCount
  );

  return {
    shortLabel,
    spokenText: tmpl(ctx),
    isMilestone: false,
  };
}

export function generatePedraWinnerShoutout(
  winnerName: string,
  winningNumber: number,
  ai: AISettings
): string {
  const cleanName = winnerName.trim() || 'o grande campeão';
  const letter = numberToLetter(winningNumber);
  const spokenLetter = LETTER_SPEECH_PT[letter];
  const prize = ai.current_prize.trim();
  const prizeTail = prize ? ` e leva ${prize}` : '';

  switch (ai.personality) {
    case 'tv_classico':
      return `E temos um vencedor! Com a pedra ${spokenLetter} ${winningNumber}, ${cleanName} vence a Pedra Maior${prizeTail}! Uma salva de palmas!`;
    case 'quermesse':
      return `Êta maravilha! ${cleanName} tirou a pedra ${spokenLetter} ${winningNumber} e brilhou na Pedra Maior${prizeTail}! Parabéns demais!`;
    case 'cassino':
      return `Excelente lance! Com a pedra ${spokenLetter} ${winningNumber}, ${cleanName} conquista a Pedra Maior${prizeTail}. Meus cumprimentos!`;
    case 'divertido':
    default:
      return `Oba, parabéns ${cleanName}! Com a pedra ${spokenLetter} ${winningNumber}, vitória garantida na Pedra Maior${prizeTail}!`;
  }
}

export function buildLiveTickerItems(
  state: BingoPersistedState,
  patternOrNames: string | string[]
): string[] {
  const items: string[] = [];
  const drawn = state.drawn;
  const drawnCount = drawn.length;
  const remainingCount = Math.max(0, TOTAL_NUMBERS - drawnCount);
  const ai = state.ai;
  const theme = getEventTheme(ai.event_theme);
  const prize = ai.current_prize.trim();
  const honoree = ai.event_honoree.trim();
  const cleanPattern = Array.isArray(patternOrNames)
    ? (patternOrNames.map((p) => p.trim()).filter(Boolean).join(' • ') || 'Cartela Cheia')
    : (patternOrNames.trim() || 'Cartela Cheia');

  // 1. Current ball callout (or warm-up)
  if (state.current !== null) {
    const letter = numberToLetter(state.current);
    const callout = getTraditionalCallout(state.current);
    items.push(`🎱 Última pedra: ${letter}-${state.current} — ${callout}`);
  } else {
    items.push(`${theme.emoji} Tudo pronto! Aguardando a primeira pedra do sorteio.`);
  }

  // 2. Progress count
  if (state.finished || remainingCount === 0) {
    items.push('🏁 Todas as 75 pedras foram sorteadas! Rodada concluída.');
  } else {
    items.push(
      `📊 Progresso: ${drawnCount} de ${TOTAL_NUMBERS} pedras sorteadas • Faltam ${remainingCount}`
    );
  }

  // 3. Active pattern
  items.push(`🏆 Modalidade em jogo: ${cleanPattern}`);

  // 4. Active streak (if 2+ in a row)
  const streak = getTrailingColumnStreak(drawn);
  if (streak.letter && streak.count >= 2) {
    items.push(
      `🔥 Sequência ativa: ${streak.count}x seguidas na coluna ${streak.letter}!`
    );
  }

  // 5. Hottest & coldest columns (when enough balls have been drawn)
  if (drawnCount >= 3) {
    const counts = getColumnCounts(drawn);
    let hotLetter: BingoLetter = BINGO_LETTERS[0];
    let coldLetter: BingoLetter = BINGO_LETTERS[0];
    for (const l of BINGO_LETTERS) {
      if (counts[l] > counts[hotLetter]) hotLetter = l;
      if (counts[l] < counts[coldLetter]) coldLetter = l;
    }
    items.push(
      `📈 Coluna mais quente: ${hotLetter} (${counts[hotLetter]}/15) • Mais tímida: ${coldLetter} (${counts[coldLetter]}/15)`
    );
  }

  // 6. Active prize
  if (prize) {
    items.push(`🎁 Prêmio da rodada: ${prize}`);
  }

  // 7. Active honoree
  if (honoree) {
    items.push(`🌟 Homenagem especial: ${honoree}`);
  }

  // 8. Theme flavor items to ensure a rich, lively 5–8 item broadcast ticker
  for (const flavor of theme.tickerFlavor) {
    if (items.length >= 8) break;
    items.push(flavor);
  }

  return items.slice(0, 8);
}
