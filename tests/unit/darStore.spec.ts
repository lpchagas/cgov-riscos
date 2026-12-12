/**
 * darStore (LAC-08): a tela da DAR (P-01) e a de publicação (P-10) leem a
 * situação do rito por aqui. A store trava `gravando` durante cada ação (o
 * botão fica desabilitado: clique duplo não grava duas vezes), relê a situação
 * depois de gravar e, depois da portaria, relê também os riscos (o apetite
 * mudou e a criticidade foi recalculada).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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

/** O id do último passo do rito que a tela mostra. */
const ultimo = (s: { situacao: { eventos: { id: number }[] } | null }) => Math.max(0, ...(s.situacao?.eventos ?? []).map((e) => e.id));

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

  it('`gravando` só desliga DEPOIS das releituras (clique duplo durante uma leitura lenta não reenvia)', async () => {
    usar('cgov', 'aprovada_cig');
    const s = useDarStore();
    await s.carregar();
    // Deixa a releitura da situação lenta: o `gravando` precisa continuar ligado até ela terminar.
    const fonte = useRiscosStore().fonteDeDados();
    const original = fonte.lerSituacaoDar.bind(fonte);
    let solta!: () => void;
    const trava = new Promise<void>((r) => (solta = r));
    fonte.lerSituacaoDar = async () => {
      await trava;
      return original();
    };
    const p = s.registrarPortaria({ numero: '1/2026', data: hojeEmBrasilia() });
    // Dá tempo de a gravação terminar e a releitura começar.
    await new Promise((r) => setTimeout(r, 0));
    expect(s.gravando).toBe(true);
    solta();
    await p;
    expect(s.gravando).toBe(false);
  });

  it('guarda o histórico de TODAS as portarias, mesmo com uma minuta nova em andamento', async () => {
    usar('cgov', 'aprovada_cig');
    const s = useDarStore();
    await s.registrarPortaria({ numero: '1/2026', data: hojeEmBrasilia() });
    await s.retificarPortaria({
      minutaNumero: s.situacao!.portariaVigenteMinuta!,
      numero: '1/2026-A',
      data: hojeEmBrasilia(),
      motivo: 'Número errado.',
    });
    // Uma minuta nova é aberta: a situação passa a ser a dela, mas o histórico da portaria fica.
    await s.salvarMinuta([{ categoriaId: 4, apetiteProposto: 'moderado' }]);
    expect(s.situacao!.etapa).toBe('minuta');
    // A DAR de exemplo da demonstração já traz o seu registro; depois vêm o desta portaria e a retificação.
    expect(s.historicoPortaria.map((e) => e.tipo)).toEqual(['portaria_registrada', 'portaria_registrada', 'portaria_retificada']);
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

  // P-05: CTGRIC e CIG
  it('manifestação do CTGRIC: trava `gravando`, relê a situação e NÃO relê os riscos', async () => {
    usar('cgov', 'no_ctgric');
    const s = useDarStore();
    await s.carregar();
    const riscos = useRiscosStore();
    const relerRiscos = vi.spyOn(riscos, 'carregar');
    const p = s.registrarManifestacaoCtgric({ resultado: 'favoravel', data: hojeEmBrasilia(), ultimoEvento: ultimo(s) });
    expect(s.gravando).toBe(true);
    await p;
    expect(s.gravando).toBe(false);
    expect(s.situacao!.etapa).toBe('no_cig');
    expect(relerRiscos).not.toHaveBeenCalled();
  });

  it('com ressalvas → encaminhar ao CIG → reprovada: volta a "minuta" com o motivo, sem reler os riscos', async () => {
    usar('cgov', 'no_ctgric');
    const s = useDarStore();
    await s.carregar();
    const relerRiscos = vi.spyOn(useRiscosStore(), 'carregar');
    const hoje = hojeEmBrasilia();
    await s.registrarManifestacaoCtgric({ resultado: 'com_ressalvas', data: hoje, observacao: 'Ressalva.', ultimoEvento: ultimo(s) });
    expect(s.situacao!.etapa).toBe('ressalvas');
    await s.encaminharCig(hoje, ultimo(s));
    expect(s.situacao!.etapa).toBe('no_cig');
    await s.registrarDeliberacaoCig({ resultado: 'reprovada', data: hoje, observacao: 'Rever.', ultimoEvento: ultimo(s) });
    expect(s.situacao!.etapa).toBe('minuta');
    expect(s.situacao!.observacaoReprovacaoCig).toBe('Rever.');
    expect(relerRiscos).not.toHaveBeenCalled();
  });

  it('recusa do banco relança ErroRadar e destrava `gravando`', async () => {
    usar('cgov', 'minuta');
    const s = useDarStore();
    await s.carregar();
    const e = await s.registrarManifestacaoCtgric({ resultado: 'favoravel', data: hojeEmBrasilia(), ultimoEvento: ultimo(s) }).then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(ErroRadar);
    expect(s.gravando).toBe(false);
    expect(s.situacao!.etapa).toBe('minuta');
  });
});
