import type { AISettings, EventThemeId, ShowmanPersonality } from '../types';

export interface EventThemePreset {
  id: EventThemeId;
  name: string;
  emoji: string;
  defaultTitle: string;
  defaultSubtitle: string;
  accentHex: string;
  headerHex: string;
  tickerFlavor: string[];
}

export const EVENT_THEMES: EventThemePreset[] = [
  {
    id: 'classico',
    name: 'Show de Bingo Clássico',
    emoji: '🎱',
    defaultTitle: 'BINGO PRO SHOW',
    defaultSubtitle: 'Sorteio Oficial ao Vivo',
    accentHex: '#D97706',
    headerHex: '#0F172A',
    tickerFlavor: [
      '✨ Atenção total às cartelas — o globo está girando a todo vapor!',
      '🎙️ Conferência em tempo real no telão oficial do Bingo Pro!',
      '🍀 Boa sorte a todos os participantes nesta rodada especial!',
    ],
  },
  {
    id: 'aniversario',
    name: 'Festa de Aniversário',
    emoji: '🎂',
    defaultTitle: 'BINGO DE ANIVERSÁRIO',
    defaultSubtitle: 'Comemorando com Alegria e Muita Sorte!',
    accentHex: '#EC4899',
    headerHex: '#4A044E',
    tickerFlavor: [
      '🎂 Parabéns, alegria e cartela cheia nessa festa inesquecível!',
      '🎈 Cada pedra sorteada é um brinde a mais nessa comemoração!',
      '🎉 Quem será o grande vencedor da rodada de aniversário?',
    ],
  },
  {
    id: 'festa_junina',
    name: 'Arraiá & Festa Junina',
    emoji: '🌽',
    defaultTitle: 'ARRAIÁ DO BINGO',
    defaultSubtitle: 'Quermesse, Forró e Muita Sorte, Sô!',
    accentHex: '#EA580C',
    headerHex: '#431407',
    tickerFlavor: [
      '🌽 Olha a cobra... é mentira! Mas o bingo aqui é de verdade, sô!',
      '🔥 Fogueira acesa, quentão na mão e olho vivo na cartela!',
      '🪗 No ritmo do forró, vamos ver quem grita Bingo primeiro no arraiá!',
    ],
  },
  {
    id: 'natal',
    name: 'Natal em Família',
    emoji: '🎄',
    defaultTitle: 'BINGO DE NATAL',
    defaultSubtitle: 'Noite Feliz de União, Carinho e Prêmios',
    accentHex: '#DC2626',
    headerHex: '#064E3B',
    tickerFlavor: [
      '🎄 Clima de Natal no ar: família reunida e presentes em jogo!',
      '⭐ Ho, ho, ho! O Papai Noel caprichou nos prêmios desta rodada!',
      '🎁 Que a magia natalina traga sorte para a sua cartela!',
    ],
  },
  {
    id: 'corporativo',
    name: 'Confraternização Corporativa',
    emoji: '💼',
    defaultTitle: 'BINGO CORPORATIVO',
    defaultSubtitle: 'Integração, Equipe e Premiação Especial',
    accentHex: '#2563EB',
    headerHex: '#0F172A',
    tickerFlavor: [
      '💼 Hora de celebrar as conquistas do time com muita diversão!',
      '🤝 Espirito de equipe, descontração e prêmios incríveis em disputa!',
      '🏆 Qual setor vai levar o grande troféu desta rodada?',
    ],
  },
  {
    id: 'cha_bebe',
    name: 'Chá de Bebê',
    emoji: '🍼',
    defaultTitle: 'CHÁ BINGO DO BEBÊ',
    defaultSubtitle: 'Celebrando a Chegada Mais Esperada',
    accentHex: '#06B6D4',
    headerHex: '#164E63',
    tickerFlavor: [
      '🍼 Muita fofura e emoção celebrando a chegada do nosso bebê!',
      '🧸 Carinho, sorrisos e sorte grande para todos os convidados!',
      '💛 Uma lembrança especial em cada pedra sorteada hoje!',
    ],
  },
  {
    id: 'beneficente',
    name: 'Bingo Beneficente',
    emoji: '💛',
    defaultTitle: 'BINGO BENEFICENTE',
    defaultSubtitle: 'Solidariedade que Transforma Vidas',
    accentHex: '#16A34A',
    headerHex: '#14532D',
    tickerFlavor: [
      '💛 Cada cartela marcada ajuda a construir um futuro mais solidário!',
      '🤝 Obrigado pela presença e generosidade de todos vocês!',
      '🌟 Aqui todo mundo já ganhou fazendo o bem — agora é hora da sorte!',
    ],
  },
];

export function getEventTheme(id: EventThemeId): EventThemePreset {
  return EVENT_THEMES.find((theme) => theme.id === id) ?? EVENT_THEMES[0];
}

const OPENING_INTROS: Record<ShowmanPersonality, (title: string) => string> = {
  tv_classico: (title) =>
    `Senhoras e senhores, sejam muito bem-vindos ao ${title}!`,
  quermesse: (title) =>
    `Alô, alô meu povo querido! Começou o grande ${title}!`,
  cassino: (title) =>
    `Boa noite, distintos convidados. Sejam bem-vindos ao exclusivo ${title}.`,
  divertido: (title) =>
    `Eba! Chegou a hora mais animada do dia: bem-vindos ao ${title}!`,
};

const THEME_OPENING_BRIDGES: Record<EventThemeId, string> = {
  classico: 'O globo está pronto e a sorte já entrou em cena.',
  aniversario: 'Hoje é dia de celebrar a vida, dar boas risadas e torcer muito!',
  festa_junina: 'A fogueira tá acesa, a bandeirinha tá balançando e o sorteio vai esquentar o arraiá!',
  natal: 'Nesta noite especial de Natal, união e alegria tomam conta da nossa mesa.',
  corporativo: 'É hora de relaxar, integrar o time e comemorar grandes resultados juntos!',
  cha_bebe: 'Estamos reunidos com muito carinho celebrando a chegada mais esperada do ano!',
  beneficente: 'Muito obrigado a cada um de vocês por transformar diversão em solidariedade!',
};

const OPENING_CLOSINGS: Record<ShowmanPersonality, string> = {
  tv_classico: 'Preparem suas cartelas, atenção total ao telão... que comece o sorteio!',
  quermesse: 'Ajeita a cartela, separa o marcador e bora girar esse globo com alegria!',
  cassino: 'Organizem suas cartelas. Desejamos uma excelente sorte a toda a mesa.',
  divertido: 'Todo mundo de olho nas cartelas e dedos cruzados... vamos jogar!',
};

export function generateEventOpeningScript(ai: AISettings, eventTitle: string): string {
  const theme = getEventTheme(ai.event_theme);
  const title = eventTitle.trim() || theme.defaultTitle;
  const honoree = ai.event_honoree.trim();
  const prize = ai.current_prize.trim();
  const personality: ShowmanPersonality = ai.personality;

  const parts: string[] = [
    OPENING_INTROS[personality](title),
    THEME_OPENING_BRIDGES[theme.id],
  ];

  if (honoree) {
    if (theme.id === 'aniversario') {
      parts.push(`Uma salva de palmas bem forte para a estrela de hoje: ${honoree}!`);
    } else if (theme.id === 'cha_bebe') {
      parts.push(`Todo o nosso carinho hoje vai para ${honoree}!`);
    } else if (theme.id === 'beneficente') {
      parts.push(`Nosso agradecimento especial em prol de ${honoree}!`);
    } else {
      parts.push(`Uma homenagem especial para ${honoree}!`);
    }
  }

  if (prize) {
    parts.push(`E atenção ao prêmio desta rodada: ${prize}!`);
  }

  parts.push(OPENING_CLOSINGS[personality]);

  return parts.join(' ');
}
