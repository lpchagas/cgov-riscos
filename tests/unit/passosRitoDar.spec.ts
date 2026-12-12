/**
 * passosRitoDar (P-05): as 5 etapas do rito da DAR, com a data de cada passo já
 * cumprido. A `/dar` (P-01) e a `/plano/rito` (P-05) mostram o mesmo `BrStep`,
 * então o cálculo mora num lugar só.
 */
import { describe, it, expect } from 'vitest';
import { PASSO_DA_ETAPA, montarPassosRitoDar } from '../../src/utils/passosRitoDar';
import type { SituacaoDar } from '../../src/services/dados/tipos';

const base: SituacaoDar = { minutaId: 'm', minutaNumero: 3, etapa: 'minuta', ultimoEventoId: 0, categorias: [], eventos: [] };

describe('passosRitoDar', () => {
  it('sem situação: 5 passos, sem subtítulo de data', () => {
    const p = montarPassosRitoDar(null);
    expect(p.map((x) => x.numero)).toEqual([1, 2, 3, 4, 5]);
    expect(p.map((x) => x.titulo)).toEqual(['Minuta da CGOV', 'Manifestação do CTGRIC', 'Deliberação do CIG', 'Portaria do Presidente', 'Vigente']);
    expect(p[1].subtitulo).toBeUndefined();
    expect(p[0].subtitulo).toBe('nova minuta');
  });

  it('com ressalvas: o passo 2 diz "com ressalvas em dd/mm/aaaa"', () => {
    const p = montarPassosRitoDar({ ...base, etapa: 'ressalvas', resultadoCtgric: 'com_ressalvas', dataManifestacaoCtgric: '2026-12-15' });
    expect(p[0].subtitulo).toBe('minuta nº 3');
    expect(p[1].subtitulo).toBe('com ressalvas em 15/12/2026');
  });

  it('encaminhada ao CTGRIC e deliberada pelo CIG: datas nos passos 2 e 3', () => {
    const p = montarPassosRitoDar({ ...base, etapa: 'aprovada_cig', dataEncaminhadaCtgric: '2026-12-10', resultadoCig: 'aprovada', dataDeliberacaoCig: '2026-12-20' });
    expect(p[1].subtitulo).toBe('encaminhada em 10/12/2026');
    expect(p[2].subtitulo).toBe('aprovada em 20/12/2026');
  });

  it('minuta já publicada não conta como em andamento', () => {
    const p = montarPassosRitoDar({ ...base, etapa: 'publicada', dataManifestacaoCtgric: '2026-12-15' });
    expect(p[0].subtitulo).toBe('nova minuta');
    expect(p[1].subtitulo).toBeUndefined();
  });

  it('PASSO_DA_ETAPA: ressalvas ainda é o passo 2', () => {
    expect(PASSO_DA_ETAPA).toEqual({ minuta: 1, no_ctgric: 2, ressalvas: 2, no_cig: 3, aprovada_cig: 4, publicada: 5 });
  });
});
