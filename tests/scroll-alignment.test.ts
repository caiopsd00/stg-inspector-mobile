import { describe, expect, it } from 'vitest';
import { FORM_SCROLL_TOP_GAP, scrollAlignment, shouldReplaceScrollTarget } from '../src/shared/components/scroll-alignment';

describe('alinhamento de seções e campos', () => {
  it('usa a posição nova depois do fechamento do irmão, não o scroll antigo', () => {
    expect(scrollAlignment(160, 600, 1500)).toEqual({ top: 148, extraBottom: 0 });
    expect(scrollAlignment(960, 600, 1500)).toEqual({ top: 948, extraBottom: 48 });
  });
  it('mantém uma margem pequena abaixo do cabeçalho sem scroll negativo', () => {
    expect(FORM_SCROLL_TOP_GAP).toBe(12);
    expect(scrollAlignment(5, 600, 1500)).toEqual({ top: 0, extraBottom: 0 });
  });
  it('permite alinhar o último campo sem deslocar o rodapé fixo', () => {
    const result = scrollAlignment(940, 500, 1040);
    expect(result).toEqual({ top: 928, extraBottom: 388 });
    expect(1040 + result.extraBottom - 500).toBe(result.top);
  });
  it('recalcula o espaço com o teclado aberto e remove a sobra quando não precisa', () => {
    expect(scrollAlignment(940, 300, 1040)).toEqual({ top: 928, extraBottom: 188 });
    expect(scrollAlignment(200, 300, 1040)).toEqual({ top: 188, extraBottom: 0 });
  });
  it('ao revelar uma ramificação, prioriza o filho mais específico e depois o campo focado', () => {
    expect(shouldReplaceScrollTarget(undefined, 1)).toBe(true);
    expect(shouldReplaceScrollTarget(4, 1)).toBe(false);
    expect(shouldReplaceScrollTarget(1, 4)).toBe(true);
    expect(shouldReplaceScrollTarget(4, 1000)).toBe(true);
    expect(shouldReplaceScrollTarget(1000, 1000)).toBe(true);
  });
});
