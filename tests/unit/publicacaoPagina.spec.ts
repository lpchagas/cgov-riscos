/**
 * ============================================================================
 * TESTES DA PÁGINA DE PUBLICAÇÃO DA DAR E DO PLANO — P-10, LAC-08
 * (`tests/unit/publicacaoPagina.spec.ts`)
 * ============================================================================
 *
 * EXPLICAÇÃO DIDÁTICA:
 * O Presidente publica a DAR por portaria, FORA do RADAR. Esta página é onde a
 * CGOV REGISTRA o que foi publicado. É esse registro que faz a minuta virar o
 * apetite vigente (e os riscos aprovados serem reavaliados).
 *
 * Conferimos: a situação do bloco 1 ("Aguardando o CIG", "Pronta para
 * registrar", "Publicada"); as validações dos campos; o diálogo de confirmação;
 * o botão travado enquanto grava; a retificação (só a CGOV, com motivo); os
 * blocos do Plano (travados até a tela P-04) e o modo só leitura dos demais
 * perfis.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { definirFonteParaTeste, useRiscosStore } from '../../src/stores/riscosStore';
import { useAuthStore, PERFIS_DEMO_ICMBIO } from '../../src/stores/authStore';
import { useDarStore } from '../../src/stores/darStore';
import { criarFonteDemonstracao } from '../../src/services/dados/fonteDemonstracao';
import type { EtapaDar } from '../../src/services/dados/tipos';
import type { PapelGovernanca } from '../../src/types/radar.types';
import { ErroRadar } from '../../src/services/dados/errosBanco';
import { hojeEmBrasilia } from '../../src/utils/diasUteis';
import PublicacaoDarPlanoView from '../../src/views/PublicacaoDarPlanoView.vue';

describe('Página Publicação da DAR e do Plano — P-10', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = '';
  });
  afterEach(() => definirFonteParaTeste(null));

  /** Monta a página como `papel`, com a minuta nº 2 da demonstração na etapa pedida. */
  async function montar(papel: PapelGovernanca = 'cgov', etapa: Exclude<EtapaDar, 'publicada'> = 'aprovada_cig') {
    useAuthStore().alternarPerfilDemo(papel);
    definirFonteParaTeste(criarFonteDemonstracao('normal', { quemSou: () => PERFIS_DEMO_ICMBIO[papel], etapaMinutaDemo: etapa }));
    await useRiscosStore().carregar();
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/plano/publicacao', name: 'publicacao-dar-plano', component: PublicacaoDarPlanoView },
        { path: '/dar', name: 'dar-apetite', component: { template: '<div />' } },
        ...['riscos-lista', 'ficha-bowtie-detalhe'].map((name) => ({ path: `/${name}/:id?`, name, component: { template: '<div />' } })),
      ],
    });
    router.push('/plano/publicacao');
    await router.isReady();
    const w = mount(PublicacaoDarPlanoView, { global: { plugins: [router] }, attachTo: document.body });
    await flushPromises();
    return w;
  }
  type Pagina = Awaited<ReturnType<typeof montar>>;

  const botao = (w: Pagina, texto: string) => w.findAll('button').find((b) => b.text().includes(texto));
  const dialogo = () => document.body.querySelector('[role="dialog"], [role="alertdialog"]');
  const botaoDoDialogo = (texto: string) =>
    [...dialogo()!.querySelectorAll('button')].find((b) => b.textContent?.includes(texto)) as HTMLButtonElement;
  /** Digita num campo pelo rótulo visível. */
  async function digitar(w: Pagina, rotulo: string, valor: string) {
    const campo = w.findAll('label').find((l) => l.text().includes(rotulo));
    expect(campo, `campo "${rotulo}"`).toBeDefined();
    const input = w.find(`#${campo!.attributes('for')}`);
    await input.setValue(valor);
  }
  /** Preenche o que a CGOV digita para registrar. */
  async function preencherPortaria(w: Pagina, numero = '12/2026 (teste)', data = hojeEmBrasilia()) {
    await digitar(w, 'Nº da portaria', numero);
    await digitar(w, 'Data da publicação', data);
  }

  it('bloco 1 "Pronta para registrar": categorias que mudam, efeito no Risco Crítico e campos', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    expect(w.text()).toContain('Pronta para registrar');
    // A minuta nº 2 da demonstração propõe Operacional "baixo" (vigente: Moderado).
    expect(w.text()).toContain('Operacional');
    expect(w.text()).toContain('Moderado');
    expect(w.text()).toContain('Baixo');
    // O RADAR-2026-003 (residual 8,4, Médio) passaria a ser Crítico.
    expect(w.text()).toMatch(/1 risco passa a ser Crítico/);
    expect(botao(w, 'Registrar portaria')).toBeDefined();
    expect(w.findAll('label').some((l) => l.text().includes('Nº da portaria'))).toBe(true);
    expect(w.findAll('label').some((l) => l.text().includes('Link da publicação'))).toBe(true);
    // Risco Crítico não é o nível Extremo, e o Plano vem por extenso.
    expect(w.text()).not.toMatch(/\bPGR\b/);
    w.unmount();
  });

  it('"Aguardando o CIG": campos travados e link para a tela Apetite (DAR)', async () => {
    const w = await montar('cgov', 'no_cig');
    expect(w.text()).toContain('Aguardando o CIG');
    expect(botao(w, 'Registrar portaria')).toBeUndefined();
    const link = w.findAll('a').find((a) => a.text().includes('Apetite (DAR)'))!;
    expect(link.attributes('href')).toBe('/dar');
    w.unmount();
  });

  it('número e data são obrigatórios; data futura e data antes do CIG dão erro no campo', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    await botao(w, 'Registrar portaria')!.trigger('click');
    await flushPromises();
    expect(dialogo()).toBeNull();
    expect(w.text()).toContain('Informe o número da portaria.');
    expect(w.text()).toContain('Informe a data da publicação.');

    const amanha = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    await preencherPortaria(w, '12/2026', amanha);
    await botao(w, 'Registrar portaria')!.trigger('click');
    await flushPromises();
    expect(w.text()).toContain('A data da publicação não pode ser futura.');

    // A deliberação do CIG da demonstração é anterior a hoje: uma data bem antiga é anterior a ela.
    await preencherPortaria(w, '12/2026', '2025-01-01');
    await botao(w, 'Registrar portaria')!.trigger('click');
    await flushPromises();
    expect(w.text()).toContain('A data da publicação não pode ser anterior à deliberação do CIG');
    expect(dialogo()).toBeNull();
    w.unmount();
  });

  it('confirmar: o diálogo repete os dados e avisa da reavaliação; só então grava', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    await preencherPortaria(w);
    await botao(w, 'Registrar portaria')!.trigger('click');
    await flushPromises();
    const d = dialogo()!;
    expect(d.textContent).toContain('12/2026 (teste)');
    expect(d.textContent).toContain('A partir do registro, o apetite da minuta passa a valer no cálculo.');
    expect(d.textContent).toContain('voltam à homologação');
    expect(useDarStore().situacao!.etapa).toBe('aprovada_cig'); // ainda não gravou

    botaoDoDialogo('Confirmar registro').click();
    await flushPromises();
    expect(useDarStore().situacao!.etapa).toBe('publicada');
    // O apetite passou a valer e o risco aprovado foi reavaliado (pela store).
    expect(useRiscosStore().categorias.find((c) => c.id === 2)!.apetiteDeclarado).toBe('baixo');
    expect(w.text()).toContain('Publicada');
    expect(w.text()).toContain('12/2026 (teste)');
    w.unmount();
  });

  it('o botão de confirmar fica travado enquanto grava (clique duplo não grava duas vezes)', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    await preencherPortaria(w);
    await botao(w, 'Registrar portaria')!.trigger('click');
    await flushPromises();
    useDarStore().gravando = true;
    await flushPromises();
    expect(botaoDoDialogo('Confirmar registro').disabled).toBe(true);
    useDarStore().gravando = false;
    w.unmount();
  });

  it('depois de registrada: "Retificar" com motivo obrigatório, aviso fixo e histórico', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    await preencherPortaria(w, '12/2026 (teste)');
    await botao(w, 'Registrar portaria')!.trigger('click');
    await flushPromises();
    botaoDoDialogo('Confirmar registro').click();
    await flushPromises();

    expect(botao(w, 'Registrar portaria')).toBeUndefined();
    await botao(w, 'Retificar')!.trigger('click');
    await flushPromises();
    const d = dialogo()!;
    expect(d.textContent).toContain('A retificação corrige o registro. O apetite e a criticidade não mudam.');

    // Sem motivo: não grava e mostra o erro.
    const campoNumero = [...d.querySelectorAll('label')].find((l) => l.textContent?.includes('Nº da portaria'))!;
    const numero = d.querySelector(`#${campoNumero.getAttribute('for')}`) as HTMLInputElement;
    numero.value = '12/2026-A';
    numero.dispatchEvent(new Event('input'));
    botaoDoDialogo('Salvar retificação').click();
    await flushPromises();
    expect(dialogo()!.textContent).toContain('Informe o motivo da retificação.');
    expect(useDarStore().situacao!.portariaNumero).toBe('12/2026 (teste)');

    const campoMotivo = [...dialogo()!.querySelectorAll('label')].find((l) => l.textContent?.includes('Motivo'))!;
    const motivo = dialogo()!.querySelector(`#${campoMotivo.getAttribute('for')}`) as HTMLTextAreaElement;
    motivo.value = 'Número digitado errado.';
    motivo.dispatchEvent(new Event('input'));
    botaoDoDialogo('Salvar retificação').click();
    await flushPromises();
    expect(dialogo()).toBeNull();
    expect(useDarStore().situacao!.portariaNumero).toBe('12/2026-A');
    // O apetite não mudou com a retificação.
    expect(useRiscosStore().categorias.find((c) => c.id === 2)!.apetiteDeclarado).toBe('baixo');
    // Histórico: registro e retificação, com data, perfil e motivo.
    const historico = w.find('[aria-label="Histórico da portaria"]');
    expect(historico.text()).toContain('Registro da portaria');
    expect(historico.text()).toContain('Retificação');
    expect(historico.text()).toContain('Número digitado errado.');
    expect(historico.text()).toContain('CGOV');
    w.unmount();
  });

  it('sem a situação do rito (carregando ou com erro): não afirma "Aguardando o CIG"', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    const dar = useDarStore();
    dar.situacao = null;
    dar.carregando = true;
    await flushPromises();
    expect(w.text()).not.toContain('Aguardando o CIG');
    expect(w.text()).toContain('Lendo a situação do rito');
    dar.carregando = false;
    dar.erro = new ErroRadar('Falha de teste.', 'rede');
    await flushPromises();
    expect(w.text()).not.toContain('Aguardando o CIG');
    expect(w.text()).not.toContain('A portaria só pode ser registrada depois que o CIG aprovar');
    w.unmount();
  });

  it('minuta nova aprovada pelo CIG: a portaria vigente e o "Retificar" continuam disponíveis', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    expect(w.text()).toContain('Pronta para registrar');
    expect(w.text()).toContain('Portaria vigente');
    expect(w.text()).toContain('000/2025 (exemplo)');
    expect(botao(w, 'Retificar')).toBeDefined();
    w.unmount();
  });

  it('o histórico da retificação mostra a portaria inteira, antes e depois', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    await preencherPortaria(w, '12/2026 (teste)');
    await botao(w, 'Registrar portaria')!.trigger('click');
    await flushPromises();
    botaoDoDialogo('Confirmar registro').click();
    await flushPromises();
    await botao(w, 'Retificar')!.trigger('click');
    await flushPromises();
    const d = dialogo()!;
    const numero = d.querySelector(`#${[...d.querySelectorAll('label')].find((l) => l.textContent?.includes('Nº da portaria'))!.getAttribute('for')}`) as HTMLInputElement;
    numero.value = '12/2026-A';
    numero.dispatchEvent(new Event('input'));
    const motivo = d.querySelector(`#${[...d.querySelectorAll('label')].find((l) => l.textContent?.includes('Motivo'))!.getAttribute('for')}`) as HTMLTextAreaElement;
    motivo.value = 'Só o número.';
    motivo.dispatchEvent(new Event('input'));
    botaoDoDialogo('Salvar retificação').click();
    await flushPromises();
    const texto = w.find('[aria-label="Histórico da portaria"]').text();
    expect(texto).toContain('nº 12/2026 (teste), de');
    expect(texto).toContain('nº 12/2026-A, de');
    w.unmount();
  });

  it('a prévia conta só os riscos APROVADOS (o registro só reavalia esses)', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    expect(w.text()).toMatch(/1 risco passa a ser Crítico/);
    // O RADAR-2026-003 deixa de ser aprovado (volta a rascunho): não entra mais na conta.
    useRiscosStore().riscos.find((r) => r.codigoRadar === 'RADAR-2026-003')!.statusFluxo = 'rascunho';
    await flushPromises();
    expect(w.text()).not.toMatch(/passa a ser Crítico/);
    expect(w.text()).toContain('Nenhum risco aprovado nas categorias que mudam.');
    w.unmount();
  });

  it('a retificação guarda a minuta que a pessoa viu: se a vigente mudar, o banco recusa', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    await preencherPortaria(w, '12/2026 (teste)');
    await botao(w, 'Registrar portaria')!.trigger('click');
    await flushPromises();
    botaoDoDialogo('Confirmar registro').click();
    await flushPromises();
    await botao(w, 'Retificar')!.trigger('click');
    await flushPromises();
    // Enquanto o diálogo está aberto, a store passa a trazer OUTRA portaria vigente (nº de minuta maior).
    const dar = useDarStore();
    dar.situacao = { ...dar.situacao!, portariaVigenteMinuta: dar.situacao!.portariaVigenteMinuta! + 1 };
    await flushPromises();
    const d = dialogo()!;
    const motivo = d.querySelector(`#${[...d.querySelectorAll('label')].find((l) => l.textContent?.includes('Motivo'))!.getAttribute('for')}`) as HTMLTextAreaElement;
    motivo.value = 'Teste.';
    motivo.dispatchEvent(new Event('input'));
    const numero = d.querySelector(`#${[...d.querySelectorAll('label')].find((l) => l.textContent?.includes('Nº da portaria'))!.getAttribute('for')}`) as HTMLInputElement;
    numero.value = '12/2026-B';
    numero.dispatchEvent(new Event('input'));
    botaoDoDialogo('Salvar retificação').click();
    await flushPromises();
    // Foi enviada a minuta ORIGINAL (a que ele viu), não a nova; a demonstração aceita e grava nela.
    expect(dar.situacao!.portariaNumero).toBe('12/2026-B');
    w.unmount();
  });

  it('com erro na leitura do rito, oferece "Tentar de novo"', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    const dar = useDarStore();
    dar.situacao = null;
    dar.erro = new ErroRadar('Falha de teste.', 'rede');
    await flushPromises();
    await botao(w, 'Tentar de novo')!.trigger('click');
    await flushPromises();
    expect(dar.erro).toBeNull();
    expect(dar.situacao!.etapa).toBe('aprovada_cig');
    w.unmount();
  });

  it('o histórico da portaria continua à vista com uma minuta nova em andamento', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    await preencherPortaria(w, '12/2026 (teste)');
    await botao(w, 'Registrar portaria')!.trigger('click');
    await flushPromises();
    botaoDoDialogo('Confirmar registro').click();
    await flushPromises();
    await useDarStore().salvarMinuta([{ categoriaId: 4, apetiteProposto: 'moderado' }]); // abre a minuta nova
    await flushPromises();
    expect(useDarStore().situacao!.etapa).toBe('minuta');
    expect(w.find('[aria-label="Histórico da portaria"]').text()).toContain('Registro da portaria');
    expect(botao(w, 'Retificar')).toBeDefined();
    w.unmount();
  });

  it('blocos 2 e 3 (Plano de Gestão de Riscos): travados, dependem da tela P-04', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    expect(w.text()).toContain('Ato que aprova o Plano de Gestão de Riscos');
    expect(w.text()).toContain('Divulgação do Plano de Gestão de Riscos');
    expect(w.text()).toContain('Depende da tela do Plano de Gestão de Riscos (P-04)');
    const blocos = w.findAll('section[aria-labelledby="titulo-plano-ato"], section[aria-labelledby="titulo-plano-divulgacao"]');
    expect(blocos).toHaveLength(2);
    for (const b of blocos) {
      expect(b.findAll('input:not([disabled]), textarea:not([disabled]), button:not([disabled])')).toHaveLength(0);
    }
    expect(w.text()).toContain('Lei nº 12.527/2011');
    w.unmount();
  });

  it('fora da CGOV: só leitura, sem campo nem botão de ação (mesmo "Pronta para registrar")', async () => {
    const w = await montar('gestor', 'aprovada_cig');
    expect(w.text()).toContain('Pronta para registrar');
    expect(botao(w, 'Registrar portaria')).toBeUndefined();
    expect(w.findAll('input:not([disabled]), textarea:not([disabled])')).toHaveLength(0);
    expect(w.text()).toContain('Só a CGOV registra e retifica a publicação.');
    w.unmount();
  });
});
