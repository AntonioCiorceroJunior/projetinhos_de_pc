import type { BingoPatternId, GameMode, IssuedCardBatch } from '../types';
import { generateBingoCard } from './cardGenerator';
import { checkMultiPatternWin, normalizeActivePatterns } from './patterns';

export interface NearWinCardSummary {
  cardId: number;
  code: string;
  comboNumber?: number;
  missingNumbers: number[];
  patternLabel: string;
}

export interface HotNumberStat {
  number: number;
  cardsWaiting: number;
}

export interface PeFrioCardSummary {
  cardId: number;
  code: string;
  comboNumber?: number;
  hitsCount: number;
  status: 'survivor' | 'just_eliminated';
}

export interface PeFrioStats {
  survivorsCount: number;
  survivorCards: PeFrioCardSummary[];
  justEliminatedCount: number;
  justEliminatedCards: PeFrioCardSummary[];
  winnerStatus: 'ongoing' | 'single_survivor' | 'tie_last_eliminated' | 'none';
  winners: PeFrioCardSummary[];
}

export interface PorUmaBolaStats {
  totalCards: number;
  winnersCount: number;
  winnerCards: NearWinCardSummary[];
  oneAwayCount: number;
  oneAwayCards: NearWinCardSummary[];
  twoAwayCount: number;
  hotNumbers: HotNumberStat[];
  suspensePhrase: string;
  peFrio?: PeFrioStats;
}

export const SUSPENSE_PHRASES_ONE_AWAY: readonly string[] = [
  '🔥 Atenção total! Tem cartela armada por apenas UMA bola!',
  '⚡ Coração acelerado no salão — só falta UMA pedra para alguém gritar BINGO!',
  '🎯 Na boca do gol! Cartela(s) esperando a última bola da sorte!',
  '🔔 Olho vivo na tela — a qualquer momento pode sair o grande BINGO!',
];

export const SUSPENSE_PHRASES_WINNER: readonly string[] = [
  '🏆 ALERTA DE BINGO! Já existe cartela batida no lote — confira sua cartela!',
  '🎉 ATENÇÃO! Pelo menos uma cartela completou o padrão da rodada!',
];

export function computePorUmaBolaStats(
  batch: IssuedCardBatch,
  drawnNumbers: number[],
  activePatterns: BingoPatternId[],
  customPattern: boolean[][],
  gameMode: GameMode = 'normal',
  naLoucaTarget = 5
): PorUmaBolaStats {
  if (!batch.enabled || batch.count <= 0) {
    return {
      totalCards: 0,
      winnersCount: 0,
      winnerCards: [],
      oneAwayCount: 0,
      oneAwayCards: [],
      twoAwayCount: 0,
      hotNumbers: [],
      suspensePhrase: '',
    };
  }

  const totalCards = Math.max(0, Math.min(1000, Math.floor(batch.count)));
  const startId = Math.max(1, Math.min(999999, Math.floor(batch.startId)));
  const cardsPerCombo = Math.max(1, Math.min(12, Math.floor(batch.cardsPerCombo || 1)));
  const drawnSet = new Set(drawnNumbers);

  if (gameMode === 'pe_frio') {
    const lastDrawn = drawnNumbers.length > 0 ? drawnNumbers[drawnNumbers.length - 1] : null;
    const survivorCards: PeFrioCardSummary[] = [];
    const justEliminatedCards: PeFrioCardSummary[] = [];
    let survivorsCount = 0;
    let justEliminatedCount = 0;

    for (let i = 0; i < totalCards; i += 1) {
      const cardId = startId + i;
      const card = generateBingoCard(cardId, batch.seed);
      const comboNumber = cardsPerCombo > 1 ? Math.floor(i / cardsPerCombo) + 1 : undefined;

      let hitsCount = 0;
      let hitByLast = false;
      for (let r = 0; r < 5; r += 1) {
        for (let c = 0; c < 5; c += 1) {
          const val = card.grid[r][c];
          if (val > 0 && drawnSet.has(val)) {
            hitsCount += 1;
            if (lastDrawn !== null && val === lastDrawn) {
              hitByLast = true;
            }
          }
        }
      }

      if (hitsCount === 0) {
        survivorsCount += 1;
        if (survivorCards.length < 30) {
          survivorCards.push({
            cardId,
            code: card.code,
            ...(comboNumber !== undefined ? { comboNumber } : {}),
            hitsCount: 0,
            status: 'survivor',
          });
        }
      } else if (hitsCount === 1 && hitByLast) {
        justEliminatedCount += 1;
        if (justEliminatedCards.length < 30) {
          justEliminatedCards.push({
            cardId,
            code: card.code,
            ...(comboNumber !== undefined ? { comboNumber } : {}),
            hitsCount: 1,
            status: 'just_eliminated',
          });
        }
      }
    }

    let winnerStatus: PeFrioStats['winnerStatus'] = 'ongoing';
    let winners: PeFrioCardSummary[] = [];
    let suspensePhrase = '';

    if (drawnNumbers.length === 0) {
      winnerStatus = 'ongoing';
    } else if (survivorsCount === 1) {
      winnerStatus = 'single_survivor';
      winners = survivorCards.slice(0, 1);
      suspensePhrase = `❄️ PÉ FRIO INVICTO! Cartela ${winners[0].code} é a última zerada!`;
    } else if (survivorsCount === 0 && justEliminatedCount > 0) {
      winnerStatus = 'tie_last_eliminated';
      winners = justEliminatedCards;
      suspensePhrase =
        justEliminatedCount === 1
          ? `❄️ PÉ FRIO! ${winners[0].code} foi a última cartela a marcar!`
          : `❄️ EMPATE NO PÉ FRIO! ${justEliminatedCount} cartelas resistiram até esta bola!`;
    } else if (survivorsCount === 0) {
      winnerStatus = 'none';
    } else {
      suspensePhrase = `❄️ Modo Pé Frio: ${survivorsCount} cartelas seguem invictas com ZERO marcações!`;
    }

    return {
      totalCards,
      winnersCount: winners.length,
      winnerCards: winners.map((w) => ({
        cardId: w.cardId,
        code: w.code,
        ...(w.comboNumber !== undefined ? { comboNumber: w.comboNumber } : {}),
        missingNumbers: [],
        patternLabel:
          w.status === 'survivor' ? 'Pé Frio (Invicta • 0 acertos)' : 'Pé Frio (Última a marcar)',
      })),
      oneAwayCount: 0,
      oneAwayCards: [],
      twoAwayCount: 0,
      hotNumbers: [],
      suspensePhrase,
      peFrio: {
        survivorsCount,
        survivorCards,
        justEliminatedCount,
        justEliminatedCards,
        winnerStatus,
        winners,
      },
    };
  }

  const normalizedPatterns = normalizeActivePatterns(activePatterns);

  if (gameMode === 'na_louca') {
    const target = Math.max(1, Math.min(24, Math.round(Number.isFinite(naLoucaTarget) ? naLoucaTarget : 5)));
    let winnersCount = 0;
    let oneAwayCount = 0;
    let twoAwayCount = 0;
    const winnerCards: NearWinCardSummary[] = [];
    const oneAwayCards: NearWinCardSummary[] = [];

    for (let i = 0; i < totalCards; i += 1) {
      const cardId = startId + i;
      const card = generateBingoCard(cardId, batch.seed);
      const comboNumber = cardsPerCombo > 1 ? Math.floor(i / cardsPerCombo) + 1 : undefined;

      let hitsCount = 0;
      for (let r = 0; r < 5; r += 1) {
        for (let c = 0; c < 5; c += 1) {
          const val = card.grid[r][c];
          if (val > 0 && drawnSet.has(val)) {
            hitsCount += 1;
          }
        }
      }

      if (hitsCount >= target) {
        winnersCount += 1;
        if (winnerCards.length < 25) {
          winnerCards.push({
            cardId,
            code: card.code,
            ...(comboNumber !== undefined ? { comboNumber } : {}),
            missingNumbers: [],
            patternLabel: `${target} na Louca (${hitsCount}/${target})`,
          });
        }
      } else if (hitsCount === target - 1) {
        oneAwayCount += 1;
        if (oneAwayCards.length < 30) {
          oneAwayCards.push({
            cardId,
            code: card.code,
            ...(comboNumber !== undefined ? { comboNumber } : {}),
            missingNumbers: [],
            patternLabel: `${target} na Louca (${hitsCount}/${target} • falta 1 número qualquer!)`,
          });
        }
      } else if (hitsCount === target - 2) {
        twoAwayCount += 1;
      }
    }

    let suspensePhrase = '';
    if (winnersCount > 0) {
      suspensePhrase = `🏆 ${target} NA LOUCA! Já existe cartela com ${target}+ números marcados no lote!`;
    } else if (oneAwayCount > 0) {
      suspensePhrase = `🔥 ${target} NA LOUCA! ${oneAwayCount} ${
        oneAwayCount === 1 ? 'cartela com' : 'cartelas com'
      } ${target - 1}/${target} — falta 1 número qualquer!`;
    }

    return {
      totalCards,
      winnersCount,
      winnerCards,
      oneAwayCount,
      oneAwayCards,
      twoAwayCount,
      hotNumbers: [],
      suspensePhrase,
    };
  }

  let winnersCount = 0;
  let oneAwayCount = 0;
  let twoAwayCount = 0;
  const winnerCards: NearWinCardSummary[] = [];
  const oneAwayCards: NearWinCardSummary[] = [];
  const hotNumberCounts = new Map<number, number>();

  for (let i = 0; i < totalCards; i += 1) {
    const cardId = startId + i;
    const card = generateBingoCard(cardId, batch.seed);
    const comboNumber = cardsPerCombo > 1 ? Math.floor(i / cardsPerCombo) + 1 : undefined;

    const matchedCells: boolean[][] = Array.from({ length: 5 }, (_, r) =>
      Array.from({ length: 5 }, (_, c) => {
        if (r === 2 && c === 2) return true;
        return drawnSet.has(card.grid[r][c]);
      })
    );

    const check = checkMultiPatternWin(matchedCells, normalizedPatterns, customPattern, true);

    if (check.isWinner) {
      winnersCount += 1;
      if (winnerCards.length < 25) {
        winnerCards.push({
          cardId,
          code: card.code,
          ...(comboNumber !== undefined ? { comboNumber } : {}),
          missingNumbers: [],
          patternLabel: check.primaryDescription || 'BINGO!',
        });
      }
      continue;
    }

    const missingNumbers = check.bestMissingCells
      .map(([r, c]) => card.grid[r][c])
      .filter((n) => n > 0)
      .sort((a, b) => a - b);

    if (missingNumbers.length === 1) {
      oneAwayCount += 1;
      const missingNum = missingNumbers[0];
      hotNumberCounts.set(missingNum, (hotNumberCounts.get(missingNum) ?? 0) + 1);
      if (oneAwayCards.length < 30) {
        oneAwayCards.push({
          cardId,
          code: card.code,
          ...(comboNumber !== undefined ? { comboNumber } : {}),
          missingNumbers,
          patternLabel:
            check.nearMisses[0]?.patternName ||
            check.closestPatterns[0]?.patternName ||
            'Armada',
        });
      }
    } else if (missingNumbers.length === 2) {
      twoAwayCount += 1;
    }
  }

  const hotNumbers: HotNumberStat[] = Array.from(hotNumberCounts.entries())
    .map(([number, cardsWaiting]) => ({ number, cardsWaiting }))
    .sort((a, b) => b.cardsWaiting - a.cardsWaiting || a.number - b.number)
    .slice(0, 5);

  let suspensePhrase = '';
  if (winnersCount > 0) {
    const base = SUSPENSE_PHRASES_WINNER[drawnNumbers.length % SUSPENSE_PHRASES_WINNER.length];
    suspensePhrase =
      winnersCount === 1
        ? base
        : `🏆 ${winnersCount} cartelas já completaram o padrão nesta rodada!`;
  } else if (oneAwayCount > 0) {
    const base = SUSPENSE_PHRASES_ONE_AWAY[drawnNumbers.length % SUSPENSE_PHRASES_ONE_AWAY.length];
    suspensePhrase =
      oneAwayCount === 1
        ? `🔥 1 cartela está POR UMA BOLA! ${base.replace(/^[^\s]+\s/, '')}`
        : `🔥 ${oneAwayCount} cartelas estão POR UMA BOLA! ${base.replace(/^[^\s]+\s/, '')}`;
  }

  return {
    totalCards,
    winnersCount,
    winnerCards,
    oneAwayCount,
    oneAwayCards,
    twoAwayCount,
    hotNumbers,
    suspensePhrase,
  };
}
