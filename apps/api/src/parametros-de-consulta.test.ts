import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { booleanoDeConsulta } from './parametros-de-consulta.js';

/**
 * O caso que deu o defeito é o PRIMEIRO daqui: a string "false".
 *
 * `z.coerce.boolean()` passava em qualquer teste escrito com booleano de verdade, porque
 * `Boolean(false)` é `false`. Só a string — que é o que a query string sempre entrega —
 * revela o problema. Um teste que usa o tipo certo prova o tipo, não o comportamento.
 */
describe('booleano de consulta', () => {
  const schema = z.object({ incluirResolvidas: booleanoDeConsulta(false) });

  it('"false" é falso, e não "string não vazia logo verdadeiro"', () => {
    expect(schema.parse({ incluirResolvidas: 'false' }).incluirResolvidas).toBe(false);
  });

  it('"true" é verdadeiro', () => {
    expect(schema.parse({ incluirResolvidas: 'true' }).incluirResolvidas).toBe(true);
  });

  it('ausente cai no padrão declarado', () => {
    expect(schema.parse({}).incluirResolvidas).toBe(false);
    expect(z.object({ a: booleanoDeConsulta(true) }).parse({}).a).toBe(true);
  });

  it('aceita as formas que um cliente realmente manda', () => {
    for (const verdadeiro of ['1', 'sim', true]) {
      expect(schema.parse({ incluirResolvidas: verdadeiro }).incluirResolvidas).toBe(true);
    }
    for (const falso of ['0', 'nao', 'não', false]) {
      expect(schema.parse({ incluirResolvidas: falso }).incluirResolvidas).toBe(false);
    }
  });

  /**
   * O outro sentido. Valor fora da lista não escolhe um comportamento sozinho: recusa.
   * `?incluirResolvidas=talvez` virando `true` silenciosamente é a mesma classe de
   * defeito que estamos consertando, só que com outra palavra.
   */
  it('valor desconhecido é recusado, não adivinhado', () => {
    expect(() => schema.parse({ incluirResolvidas: 'talvez' })).toThrow();
    expect(() => schema.parse({ incluirResolvidas: '' })).toThrow();
  });
});
