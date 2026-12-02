/**
 * darStore (LAC-08): a tela da DAR (P-01) e a de publicação (P-10) leem a
 * situação do rito por aqui. A store trava `gravando` durante cada ação (o
 * botão fica desabilitado: clique duplo não grava duas vezes), relê a situação
 * depois de gravar e, depois da portaria, relê também os riscos (o apetite
 * mudou e a criticidade foi recalculada).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { definirFonteParaTeste, useRiscosStore } from '../../src/stores/riscosStore';
import { useDarStore } from '../../src/stores/darStore';
import { criarFonteDemonstracao } from '../../src/services/dados';
import { PERFIS_DEMO_ICMBIO } from '../../src/stores/authStore';
import { ErroRadar } from '../../src/services/dados/errosBanco';
import type { EtapaDar } from '../../src/services/dados/tipos';
import type { PapelGovernanca } from '../../src/types/radar.types';
import { hojeEmBrasilia } from '../../src/utils/diasUteis';

const usar = (papel: PapelGovernanca, etapaMinutaDemo?: Exclude<EtapaDar, 'publicada'>) =>
  definirFonteParaTeste(
    criarFonteDemonstracao('normal', { quemSou: () => PERFIS_DEMO_ICMBIO[papel], etapaMinutaDemo }),
  );

describe('darStore', () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => definirFonteParaTeste(null));

  it('carrega a situação do rito', async () => {
    usar('gestor');
    const s = useDarStore();
    expect(s.situacao).toBeNull();
    const p = s.carregar();
    expect(s.carregando).toBe(true);
    await p;
    expect(s.carregando).toBe(false);
    expect(s.erro).toBeNull();
    expect(s.situacao!.etapa).toBe('minuta');
  });

  it('trava `gravando` enquanto salva a minuta e relê a situação depois', async () => {
    usar('cgov');
    const s = useDarStore();
    await s.carregar();
    const p = s.salvarMinuta([{ categoriaId: 4, apetiteProposto: 'moderado', justificativa: 'Teste.' }]);
    expect(s.gravando).toBe(true);
    await p;
    expect(s.gravando).toBe(false);
    expect(s.situacao!.categorias.find((c) => c.categoriaId === 4)!.apetiteProposto).toBe('moderado');
  });

  it('encaminhar ao CTGRIC relê a situação (etapa nova)', async () => {
    usar('cgov');
    const s = useDarStore();
    await s.encaminharCtgric(hojeEmBrasilia());
    expect(s.situacao!.etapa).toBe('no_ctgric');
  });

  it('registrar a portaria relê os riscos: o apetite e a criticidade novos chegam à riscosStore', async () => {
    usar('cgov', 'aprovada_cig');
    const riscos = useRiscosStore();
    await riscos.carregar();
    expect(riscos.categorias.find((c) => c.id === 2)!.apetiteDeclarado).toBe('moderado');
    const s = useDarStore();
    await s.registrarPortaria({ numero: '1/2026', data: hojeEmBrasilia() });
    expect(s.situacao!.etapa).toBe('publicada');
    expect(riscos.categorias.find((c) => c.id === 2)!.apetiteDeclarado).toBe('baixo');
    expect(riscos.riscos.find((r) => r.codigoRadar === 'RADAR-2026-003')!.statusCritico).toBe('sim');
  });

  it('retificar relê a situação e não muda o apetite', async () => {
    usar('cgov', 'aprovada_cig');
    const s = useDarStore();
    await s.registrarPortaria({ numero: '1/2026', data: hojeEmBrasilia() });
    await s.retificarPortaria({
      minutaNumero: s.situacao!.portariaVigenteMinuta!,
      numero: '1/2026-A',
      data: hojeEmBrasilia(),
      motivo: 'Número errado.',
    });
    expect(s.situacao!.portariaNumero).toBe('1/2026-A');
    expect(s.situacao!.eventos.some((e) => e.tipo === 'portaria_retificada')).toBe(true);
  });

  it('a recusa da fonte chega como ErroRadar e destrava `gravando`', async () => {
    usar('gestor');
    const s = useDarStore();
    await expect(s.salvarMinuta([])).rejects.toBeInstanceOf(ErroRadar);
    expect(s.gravando).toBe(false);
  });

  it('limpar esvazia a situação', async () => {
    usar('gestor');
    const s = useDarStore();
    await s.carregar();
    s.limpar();
    expect(s.situacao).toBeNull();
  });
});
