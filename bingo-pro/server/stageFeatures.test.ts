import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSimplePixPayload,
  getCurrentPrizeInfo,
  MAX_EVENT_LOGO_CHARS,
  MAX_SPONSORS,
  normalizeEventLogo,
  normalizeIntermission,
  normalizePrizes,
  normalizeSponsors,
  validateRemoteCommand,
} from '../src/utils/stageState.ts';

test('normalizePrizes handles legacy empty arrays, clamps 1..20, and truncates strings', () => {
  const legacy = normalizePrizes(undefined, 3);
  assert.equal(legacy.length, 3);
  assert.deepEqual(legacy[0], { id: 'p1', title: '' });
  assert.deepEqual(legacy[2], { id: 'p3', title: '' });

  const longTitle = 'A'.repeat(120);
  const custom = normalizePrizes([{ id: 'custom1', title: `  ${longTitle}  `, value: ' R$ 500 ' }], 2);
  assert.equal(custom.length, 2);
  assert.equal(custom[0].id, 'custom1');
  assert.equal(custom[0].title.length, 80);
  assert.equal(custom[0].value, 'R$ 500');
  assert.equal(custom[1].id, 'p2');

  assert.equal(normalizePrizes([], 99).length, 20);
  assert.equal(normalizePrizes([], 0).length, 1);
});

test('normalizeEventLogo and normalizeSponsors validate data URLs and caps', () => {
  assert.equal(normalizeEventLogo('https://evil.example/logo.png'), '');
  assert.equal(normalizeEventLogo('javascript:alert(1)'), '');

  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  assert.equal(normalizeEventLogo(validPng), validPng);

  const oversized = `data:image/png;base64,${'A'.repeat(MAX_EVENT_LOGO_CHARS + 10)}`;
  assert.equal(normalizeEventLogo(oversized), '');

  const rawSponsors = Array.from({ length: MAX_SPONSORS + 5 }, (_, i) => ({
    name: i === 0 ? '   ' : `Patrocinador ${i}`,
    tagline: 'Apoio oficial',
    logoDataUrl: i === 1 ? validPng : 'http://invalid.example/x.png',
  }));
  const normalized = normalizeSponsors(rawSponsors);
  assert.equal(normalized.length, MAX_SPONSORS);
  assert.equal(normalized[0].name, 'Patrocinador 1');
  assert.equal(normalized[0].logoDataUrl, validPng);
  assert.equal(normalized[1].logoDataUrl, undefined);
});

test('normalizeIntermission applies defaults and preserves valid fields', () => {
  const def = normalizeIntermission(null);
  assert.equal(def.active, false);
  assert.ok(def.title.length > 0);
  assert.equal(def.endsAt, null);

  const custom = normalizeIntermission({
    active: true,
    title: '  Intervalo Especial  ',
    message: '  Voltamos em 5 min  ',
    pixKey: '11999999999',
    endsAt: 1790000000000,
  });
  assert.equal(custom.active, true);
  assert.equal(custom.title, 'Intervalo Especial');
  assert.equal(custom.message, 'Voltamos em 5 min');
  assert.equal(custom.pixKey, '11999999999');
  assert.equal(custom.endsAt, 1790000000000);
});

test('getCurrentPrizeInfo formats single and multi-prize labels cleanly', () => {
  const single = getCurrentPrizeInfo({
    prizes: [{ id: 'p1', title: 'Air Fryer 5L', value: 'R$ 450' }],
    total_prizes: 1,
    current_prize_index: 1,
  });
  assert.equal(single.label, 'Prêmio Único');
  assert.equal(single.formatted, 'Prêmio Único: Air Fryer 5L (R$ 450)');

  const multiUntitled = getCurrentPrizeInfo({
    prizes: [{ id: 'p1', title: '' }, { id: 'p2', title: '' }],
    total_prizes: 3,
    current_prize_index: 2,
  });
  assert.equal(multiUntitled.label, 'Prêmio 2 de 3');
  assert.equal(multiUntitled.formatted, 'Prêmio 2 de 3');
});

test('validateRemoteCommand enforces action, contextual payloads, and soundboard allowlists', () => {
  assert.deepEqual(validateRemoteCommand({ action: 'draw' }), { action: 'draw' });
  assert.deepEqual(validateRemoteCommand({ action: 'sfx', effect: 'drumroll' }), {
    action: 'sfx',
    effect: 'drumroll',
  });
  assert.equal(validateRemoteCommand({ action: 'sfx', effect: 'invalid' }), null);
  assert.equal(validateRemoteCommand({ action: 'sfx' }), null);
  assert.equal(validateRemoteCommand({ action: 'reset_all' }), null);
  assert.equal(validateRemoteCommand('draw'), null);

  // Contextual remote commands
  assert.deepEqual(validateRemoteCommand({ action: 'bingo_confirm_card' }), { action: 'bingo_confirm_card' });
  assert.deepEqual(validateRemoteCommand({ action: 'bingo_start_pedra', value: 4 }), {
    action: 'bingo_start_pedra',
    value: 4,
  });
  assert.deepEqual(validateRemoteCommand({ action: 'bingo_start_pedra', value: 99 }), {
    action: 'bingo_start_pedra',
    value: 30,
  });
  assert.deepEqual(
    validateRemoteCommand({ action: 'bingo_record_winner', text: '  Maria Silva ', secondaryText: ' #0042 ' }),
    { action: 'bingo_record_winner', text: 'Maria Silva', secondaryText: '#0042' }
  );
  assert.equal(validateRemoteCommand({ action: 'bingo_record_winner', text: '   ' }), null);

  assert.deepEqual(validateRemoteCommand({ action: 'pedra_set_count', value: 3 }), {
    action: 'pedra_set_count',
    value: 3,
  });
  assert.deepEqual(validateRemoteCommand({ action: 'pedra_set_count', value: 25 }), {
    action: 'pedra_set_count',
    value: 25,
  });
  assert.deepEqual(validateRemoteCommand({ action: 'pedra_add_participant' }), {
    action: 'pedra_add_participant',
  });
  assert.deepEqual(validateRemoteCommand({ action: 'pedra_add_participant', text: '  Carlos ' }), {
    action: 'pedra_add_participant',
    text: 'Carlos',
  });
  assert.deepEqual(validateRemoteCommand({ action: 'pedra_remove_participant', value: 2 }), {
    action: 'pedra_remove_participant',
    value: 2,
  });
  assert.equal(validateRemoteCommand({ action: 'pedra_remove_participant', value: 'bad' }), null);
  assert.deepEqual(validateRemoteCommand({ action: 'pedra_set_name', value: 1, text: 'João' }), {
    action: 'pedra_set_name',
    value: 1,
    text: 'João',
  });
  assert.equal(validateRemoteCommand({ action: 'pedra_set_name', value: 'bad', text: 'João' }), null);

  assert.deepEqual(validateRemoteCommand({ action: 'review_mode', mode: 'order' }), {
    action: 'review_mode',
    mode: 'order',
  });
  assert.equal(validateRemoteCommand({ action: 'review_mode', mode: 'invalid' }), null);

  assert.deepEqual(validateRemoteCommand({ action: 'intermission_preset', mode: 'pix' }), {
    action: 'intermission_preset',
    mode: 'pix',
  });
  assert.equal(validateRemoteCommand({ action: 'intermission_preset', mode: 'unknown' }), null);

  assert.deepEqual(validateRemoteCommand({ action: 'intermission_timer', value: 5 }), {
    action: 'intermission_timer',
    value: 5,
  });
  assert.deepEqual(validateRemoteCommand({ action: 'intermission_timer', value: 0 }), {
    action: 'intermission_timer',
    value: 0,
  });

  assert.deepEqual(validateRemoteCommand({ action: 'minigame_tab', mode: 'bicho' }), {
    action: 'minigame_tab',
    mode: 'bicho',
  });
  assert.deepEqual(validateRemoteCommand({ action: 'audio_set_volume', value: 1.5 }), {
    action: 'audio_set_volume',
    value: 1,
  });
  assert.deepEqual(validateRemoteCommand({ action: 'set_auto_interval', value: 4.5 }), {
    action: 'set_auto_interval',
    value: 4.5,
  });
  assert.deepEqual(validateRemoteCommand({ action: 'round_quick_start' }), { action: 'round_quick_start' });
});

test('buildSimplePixPayload produces valid EMV BR Code with CRC16 and passes through existing BR Codes', () => {
  assert.equal(buildSimplePixPayload('   '), '');

  const existing = '00020126360014br.gov.bcb.pix0114+55119999999995204000053039865802BR5905BINGO6006BRASIL62070503***6304ABCD';
  assert.equal(buildSimplePixPayload(existing), existing);

  const generated = buildSimplePixPayload('contato@bingopro.com.br', 'Bingo São João', 'São Paulo');
  assert.ok(generated.startsWith('000201'));
  assert.ok(generated.includes('br.gov.bcb.pix'));
  assert.ok(generated.includes('contato@bingopro.com.br'));
  assert.match(generated, /6304[0-9A-F]{4}$/);
});
