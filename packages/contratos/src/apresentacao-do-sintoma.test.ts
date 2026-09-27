import { describe, expect, it } from 'vitest';
import { EMOJIS_PROIBIDOS, EMOJI_PADRAO_DO_SINTOMA, validarEmojiDoSintoma } from './apresentacao-do-sintoma.js';
import { SINTOMAS } from './sintomas.js';

describe('validarEmojiDoSintoma', () => {
  it('aceita null como "sem emoji"', () => {
    expect(validarEmojiDoSintoma(null)).toEqual({ ok: true, emoji: null });
  });

  it('aceita string vazia (e só espaço) como "sem emoji"', () => {
    expect(validarEmojiDoSintoma('')).toEqual({ ok: true, emoji: null });
    expect(validarEmojiDoSintoma('   ')).toEqual({ ok: true, emoji: null });
  });

  it('aceita exatamente um emoji', () => {
    expect(validarEmojiDoSintoma('🤒')).toEqual({ ok: true, emoji: '🤒' });
  });

  it('aceita emoji com espaço ao redor, aparado antes de validar', () => {
    expect(validarEmojiDoSintoma('  🤕  ')).toEqual({ ok: true, emoji: '🤕' });
  });

  it('aceita emoji composto por sequência com ZWJ como um grafema só', () => {
    // 😮‍💨 é rosto expirando: U+1F62E + ZWJ + U+1F4A8. `.length` conta 5 unidades
    // UTF-16 aqui — é exatamente o motivo de usar Intl.Segmenter em vez de `.length`.
    expect(validarEmojiDoSintoma('😮‍💨')).toEqual({ ok: true, emoji: '😮‍💨' });
  });

  it('recusa dois emojis', () => {
    const resultado = validarEmojiDoSintoma('🤒🤕');
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.motivo).toMatch(/só um emoji/i);
    }
  });

  it('recusa texto comum', () => {
    const resultado = validarEmojiDoSintoma('febre');
    expect(resultado.ok).toBe(false);
  });

  it('recusa um único caractere que não é pictográfico', () => {
    const resultado = validarEmojiDoSintoma('A');
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.motivo).toMatch(/não parece um emoji/i);
    }
  });

  it('recusa todos os emojis da lista proibida, um por um', () => {
    for (const proibido of EMOJIS_PROIBIDOS) {
      const resultado = validarEmojiDoSintoma(proibido);
      expect(resultado.ok, proibido).toBe(false);
      if (!resultado.ok) {
        expect(resultado.motivo, proibido).toMatch(/gravidade ou cor de risco/i);
      }
    }
  });
});

describe('EMOJI_PADRAO_DO_SINTOMA', () => {
  it('tem um emoji padrão para cada sintoma da árvore, e nenhum é proibido', () => {
    for (const sintoma of SINTOMAS) {
      const emoji = EMOJI_PADRAO_DO_SINTOMA[sintoma];
      expect(typeof emoji).toBe('string');
      expect(validarEmojiDoSintoma(emoji)).toEqual({ ok: true, emoji });
    }
  });
});
