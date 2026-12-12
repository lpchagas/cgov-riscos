/**
 * ============================================================================
 * TESTES DA PÁGINA APETITE (DAR) — P-01, LAC-08 (`tests/unit/darPagina.spec.ts`)
 * ============================================================================
 *
 * EXPLICAÇÃO DIDÁTICA:
 * Desde a LAC-08, o apetite só vale depois da PORTARIA (fim do rito:
 * minuta → CTGRIC → CIG → portaria). A tela tem duas abas:
 *  - "Vigente": só leitura para TODOS (inclusive a CGOV), com a portaria;
 *  - "Proposta e rito": a minuta da CGOV, as etapas do rito e a prévia
 *    "Efeito se a minuta for publicada" (nada muda no vigente).
 * 1. A prévia (`simularImpactoDar`) tem de concordar com o que a DAR faz de
 *    verdade quando o apetite muda (senão a tela "prometeria" outra coisa).
 * 2. A página: abas, etapas, quem edita e quando a minuta trava.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { definirFonteParaTeste, useRiscosStore } from '../../src/stores/riscosStore';
import { useAuthStore, PERFIS_DEMO_ICMBIO } from '../../src/stores/authStore';
import { useDarStore } from '../../src/stores/darStore';
import { criarFonteDemonstracao, publicarDarParaTeste } from '../../src/services/dados/fonteDemonstracao';
import type { EtapaDar, FonteDados } from '../../src/services/dados/tipos';
import { hojeEmBrasilia } from '../../src/utils/diasUteis';
import type { PapelGovernanca } from '../../src/types/radar.types';
import { simularImpactoDar, resumirImpactoDar } from '../../src/utils/darImpacto';
import DeclaracaoApetiteDarView from '../../src/views/DeclaracaoApetiteDarView.vue';

// Operacional (apetite Moderado): o RADAR-2026-003 tem residual 8,4 (Médio) e NÃO é Crítico.
// Baixar o apetite para Baixo é o que o faz passar a Crítico (a prévia deve avisar).
const OPERACIONAL = 2;

/** O id do último passo do rito que "a pessoa viu" (o maior da minuta mostrada). */
const ult = async (f: FonteDados) => Math.max(0, ...((await f.lerSituacaoDar())?.eventos ?? []).map((e) => e.id));

describe('simularImpactoDar', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    await useRiscosStore().carregar();
  });
  afterEach(() => definirFonteParaTeste(null));

  it('prevê que o RADAR-2026-003 passa a ser Crítico se o apetite de Operacional baixar para Baixo', () => {
    const store = useRiscosStore();
    const impacto = simularImpactoDar(store.riscos, OPERACIONAL, 'baixo');
    expect(impacto.passamACriticos.map((m) => m.risco.codigoRadar)).toEqual(['RADAR-2026-003']);
    expect(impacto.deixamDeSerCriticos).toHaveLength(0);
    expect(resumirImpactoDar(impacto)).toBe('1 risco passa a ser Crítico.');
  });

  it('a prévia bate com o que a DAR aplica quando o apetite muda (mesma regra oficial)', async () => {
    const fonte = criarFonteDemonstracao('normal');
    definirFonteParaTeste(fonte);
    const store = useRiscosStore();
    await store.carregar();
    for (const apetite of ['baixo', 'moderado', 'pendente_dar'] as const) {
      const previsto = simularImpactoDar(store.riscos, OPERACIONAL, apetite);
      const esperadoCriticos = store.riscos.filter((r) => r.categoriaId === OPERACIONAL && r.statusCritico === 'sim').length
        + previsto.passamACriticos.length - previsto.deixamDeSerCriticos.length;
      publicarDarParaTeste(fonte, OPERACIONAL, apetite);
      await store.carregar();
      const real = store.riscos.filter((r) => r.categoriaId === OPERACIONAL && r.statusCritico === 'sim').length;
      expect(real).toBe(esperadoCriticos);
    }
  });

  it('Extremo continua Crítico em qualquer apetite (nenhuma categoria aceita Alto/Extremo)', () => {
    const store = useRiscosStore();
    const integridade = store.riscos.find((r) => r.codigoRadar === 'RADAR-2026-002')!;
    const impacto = simularImpactoDar(store.riscos, integridade.categoriaId, 'moderado');
    expect(impacto.deixamDeSerCriticos.map((m) => m.risco.codigoRadar)).not.toContain('RADAR-2026-002');
  });
});

describe('Página Apetite (DAR) — P-01', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = '';
  });
  afterEach(() => definirFonteParaTeste(null));

  /** Monta a tela como `papel`, com a minuta nº 2 da demonstração na etapa pedida. */
  async function montar(
    papel: PapelGovernanca = 'cgov',
    etapa: Exclude<EtapaDar, 'publicada'> = 'minuta',
    preparar?: (fonte: FonteDados) => Promise<void>,
  ) {
    useAuthStore().alternarPerfilDemo(papel);
    // `preparar` roda como CGOV (só ela grava o rito) e depois a página abre com o perfil pedido.
    let papelAtual: PapelGovernanca = preparar ? 'cgov' : papel;
    const fonte = criarFonteDemonstracao('normal', { quemSou: () => PERFIS_DEMO_ICMBIO[papelAtual], etapaMinutaDemo: etapa });
    if (preparar) await preparar(fonte);
    papelAtual = papel;
    definirFonteParaTeste(fonte);
    await useRiscosStore().carregar();
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/dar', name: 'dar-apetite', component: DeclaracaoApetiteDarView },
        { path: '/plano/publicacao', name: 'publicacao-dar-plano', component: { template: '<div />' } },
        { path: '/plano/rito', name: 'rito-dar', component: { template: '<div />' } },
        ...['riscos-lista', 'ficha-bowtie-detalhe'].map((name) => ({ path: `/${name}/:id?`, name, component: { template: '<div />' } })),
      ],
    });
    router.push('/dar');
    await router.isReady();
    const w = mount(DeclaracaoApetiteDarView, { global: { plugins: [router] }, attachTo: document.body });
    await flushPromises();
    return w;
  }
  type Pagina = Awaited<ReturnType<typeof montar>>;
  const abrirAba = async (w: Pagina, nome: string) => {
    await w.findAll('[role="tab"]').find((b) => b.text().includes(nome))!.trigger('click');
    await flushPromises();
  };
  const grupo = (w: Pagina, nome: string) => w.find(`[role="radiogroup"][aria-label="Apetite proposto para ${nome}"]`);
  const botao = (w: Pagina, texto: string) => w.findAll('button').find((b) => b.text().includes(texto));
  const dialogo = () => document.body.querySelector('[role="dialog"], [role="alertdialog"]');

  it('aba Vigente: só leitura para todos (inclusive a CGOV), com a portaria e o texto fixo', async () => {
    const w = await montar('cgov');
    expect(w.findAll('[role="tab"]').map((t) => t.text())).toEqual(['Vigente', 'Proposta e rito']);
    expect(w.findAll('[role="radiogroup"]')).toHaveLength(0);
    expect(w.findAll('.categoria')).toHaveLength(8);
    expect(w.text()).toContain('Portaria nº 000/2025 (exemplo), de 15/04/2025');
    expect(w.text()).toContain('O apetite vigente só muda pela portaria da DAR. Para propor mudança, use a aba Proposta e rito.');
    expect(w.findAll('input:not([disabled]), textarea:not([disabled])')).toHaveLength(0);
    w.unmount();
  });

  it('aba Vigente sem portaria: mostra o selo "sem DAR publicada"', async () => {
    const w = await montar('gestor');
    useDarStore().situacao = { ...useDarStore().situacao!, portariaVigenteNumero: undefined, portariaVigenteData: undefined };
    await flushPromises();
    expect(w.text()).toContain('sem DAR publicada');
    w.unmount();
  });

  it('aba Proposta e rito: 5 etapas, a CGOV escolhe Baixo ou Moderado e vê a prévia; o vigente não muda', async () => {
    const w = await montar('cgov');
    await abrirAba(w, 'Proposta e rito');
    const etapas = w.find('nav[aria-label="Etapas do rito da DAR"]');
    expect(etapas.findAll('li')).toHaveLength(5);
    expect(etapas.find('[aria-current="step"]').text()).toContain('Minuta da CGOV');
    expect(etapas.findAll('button')).toHaveLength(0); // etapas só informam (não navegam)

    const legal = grupo(w, 'Legal');
    expect(legal.findAll('button').map((b) => b.text())).toEqual(['Baixo', 'Moderado']);
    await legal.findAll('button').find((b) => b.text() === 'Moderado')!.trigger('click');
    await flushPromises();
    expect(dialogo()!.textContent).toContain('Efeito se a minuta for publicada');
    expect(useRiscosStore().categorias.find((c) => c.nome === 'Legal')!.apetiteDeclarado).toBe('baixo');
    w.unmount();
  });

  it('a prévia avisa o risco que passaria a Crítico; "Salvar minuta" grava só a minuta', async () => {
    const w = await montar('cgov');
    await abrirAba(w, 'Proposta e rito');
    // A minuta nº 2 já propõe Operacional "baixo": a coluna de efeito mostra +1.
    expect(w.find('.efeito[data-categoria="2"]').text()).toContain('+1');
    await grupo(w, 'Legal').findAll('button').find((b) => b.text() === 'Moderado')!.trigger('click');
    await flushPromises();
    [...dialogo()!.querySelectorAll('button')].find((b) => b.textContent?.includes('Usar na minuta'))!.click();
    await flushPromises();
    await botao(w, 'Salvar minuta')!.trigger('click');
    await flushPromises();
    expect(useDarStore().situacao!.categorias.find((c) => c.categoriaId === 4)!.apetiteProposto).toBe('moderado');
    expect(useRiscosStore().categorias.find((c) => c.id === 4)!.apetiteDeclarado).toBe('baixo');
    w.unmount();
  });

  it('"Encaminhar ao CTGRIC" pede a data e avisa que o Plano segue por fora; depois a minuta trava', async () => {
    const w = await montar('cgov');
    await abrirAba(w, 'Proposta e rito');
    await botao(w, 'Encaminhar ao CTGRIC')!.trigger('click');
    await flushPromises();
    const d = dialogo()!;
    expect(d.textContent).toContain('O Plano de Gestão de Riscos segue por fora até a tela P-04');
    expect(d.querySelector('input[type="date"]')).not.toBeNull();
    [...d.querySelectorAll('button')].find((b) => b.textContent?.includes('Encaminhar'))!.click();
    await flushPromises();
    expect(useDarStore().situacao!.etapa).toBe('no_ctgric');
    expect(w.findAll('[role="radiogroup"]').every((g) => g.findAll('button').every((b) => b.attributes('disabled') !== undefined)))
      .toBe(true);
    w.unmount();
  });

  it('fora da CGOV, a aba Proposta e rito é só leitura', async () => {
    const w = await montar('gestor');
    await abrirAba(w, 'Proposta e rito');
    expect(w.findAll('[role="radiogroup"] button').every((b) => b.attributes('disabled') !== undefined)).toBe(true);
    expect(botao(w, 'Salvar minuta')).toBeUndefined();
    expect(botao(w, 'Encaminhar ao CTGRIC')).toBeUndefined();
    expect(w.text()).toContain('Só a CGOV monta, salva e encaminha a minuta.');
    w.unmount();
  });

  it('no CTGRIC: minuta travada, link para a tela do rito (P-05) e link para a P-10', async () => {
    const w = await montar('cgov', 'no_ctgric');
    await abrirAba(w, 'Proposta e rito');
    expect(w.find('nav[aria-label="Etapas do rito da DAR"] [aria-current="step"]').text()).toContain('Manifestação do CTGRIC');
    expect(botao(w, 'Salvar minuta')).toBeUndefined();
    const p05 = w.findAll('a').find((a) => a.text().includes('Registrar na tela do rito (P-05)'))!;
    expect(p05.attributes('href')).toBe('/plano/rito');
    expect(w.findAll('button').some((b) => b.text().includes('Registrar na tela do rito'))).toBe(false);
    const p10 = w.findAll('a').find((a) => a.text().includes('Registrar publicação (P-10)'))!;
    expect(p10.attributes('href')).toBe('/plano/publicacao');
    w.unmount();
  });

  it('nas ressalvas a minuta é editável: não diz "só para leitura" e aponta o rito', async () => {
    const w = await montar('cgov', 'ressalvas');
    await abrirAba(w, 'Proposta e rito');
    expect(w.text()).not.toContain('fica só para leitura');
    expect(w.text()).toContain('Incorpore as ressalvas');
    expect(w.findAll('a').some((a) => a.attributes('href') === '/plano/rito')).toBe(true);
  });

  it('nas ressalvas: "dia N de 10" e, passado o prazo, um aviso que não bloqueia', async () => {
    const w = await montar('cgov', 'ressalvas');
    await abrirAba(w, 'Proposta e rito');
    expect(w.text()).toMatch(/Dia 4 de 10 dias úteis/);
    expect(w.findAll('[role="radiogroup"] button').some((b) => b.attributes('disabled') === undefined)).toBe(true);
    const dar = useDarStore();
    dar.situacao = { ...dar.situacao!, diaPrazo: 12, dentroPrazo: false };
    await flushPromises();
    expect(w.text()).toMatch(/Dia 12 de 10 dias úteis/);
    expect(w.text()).toContain('O prazo de 10 dias úteis para incorporar as ressalvas passou.');
    expect(botao(w, 'Salvar minuta')!.attributes('disabled')).toBeUndefined();
    w.unmount();
  });

  // -------------------------------------------------------------------------
  // P-05: aviso de reprovação do CIG
  // -------------------------------------------------------------------------
  /** A minuta fica "no CIG" e o CIG a reprova (como a CGOV faria na tela do rito); a página abre como `papel`. */
  async function montarReprovada(papel: PapelGovernanca = 'cgov') {
    const w = await montar(papel, 'no_cig', async (f) =>
      f.registrarDeliberacaoCigDar({ resultado: 'reprovada', data: hojeEmBrasilia(), observacao: 'Rever Operacional.', ultimoEvento: await ult(f) }),
    );
    await abrirAba(w, 'Proposta e rito');
    return w;
  }

  it('depois da reprovação do CIG, a minuta volta à etapa 1 e a aba mostra o aviso com a data e o motivo', async () => {
    const w = await montarReprovada('cgov');
    expect(useDarStore().situacao!.etapa).toBe('minuta');
    expect(w.text()).toContain('O CIG reprovou a minuta nº 2 em');
    expect(w.text()).toContain('Rever Operacional.');
    expect(w.text()).toContain('Ajuste a minuta em 30 dias (F3.13)');
    expect(w.text()).toContain('O apetite vigente não mudou.');
    w.unmount();
  });

  it('sem reprovação, não há aviso', async () => {
    const w = await montar('cgov', 'minuta');
    await abrirAba(w, 'Proposta e rito');
    expect(w.text()).not.toContain('O CIG reprovou');
    w.unmount();
  });

  it('o aviso some quando a minuta é encaminhada de novo ao CTGRIC', async () => {
    const w = await montarReprovada('cgov');
    await useDarStore().encaminharCtgric(hojeEmBrasilia());
    await flushPromises();
    expect(useDarStore().situacao!.etapa).toBe('no_ctgric');
    expect(w.text()).not.toContain('O CIG reprovou');
    w.unmount();
  });

  it('todos os perfis leem o aviso (o gestor também)', async () => {
    const w = await montarReprovada('gestor');
    expect(w.text()).toContain('O CIG reprovou a minuta nº 2 em');
    w.unmount();
  });
});
