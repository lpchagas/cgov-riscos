/**
 * ============================================================================
 * TESTES DA PÁGINA DO RITO DA DAR (CTGRIC e CIG) — P-05, LAC-08
 * (`tests/unit/ritoPagina.spec.ts`)
 * ============================================================================
 *
 * EXPLICAÇÃO DIDÁTICA:
 * O CTGRIC e o CIG decidem FORA do RADAR. Esta página é onde a CGOV, como
 * Secretaria-Executiva, REGISTRA o que eles decidiram. Ela nunca muda o apetite
 * vigente: só a portaria do Presidente (P-10) muda.
 *
 * Conferimos: a carta de cada etapa e quando ela fica travada; o diálogo de
 * confirmação com o que vem depois; o duplo clique (grava uma vez só); as
 * recusas do banco (data futura, etapa que mudou); a reprovação do CIG (aviso e
 * histórico); e o modo só leitura dos perfis que não são a CGOV.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { definirFonteParaTeste, useRiscosStore } from '../../src/stores/riscosStore';
import { useAuthStore, PERFIS_DEMO_ICMBIO } from '../../src/stores/authStore';
import { useDarStore } from '../../src/stores/darStore';
import { useToast } from '../../src/composables/useToast';
import { criarFonteDemonstracao } from '../../src/services/dados/fonteDemonstracao';
import type { EtapaDar, FonteDados } from '../../src/services/dados/tipos';
import type { PapelGovernanca } from '../../src/types/radar.types';
import { hojeEmBrasilia } from '../../src/utils/diasUteis';
import RitoDarView from '../../src/views/RitoDarView.vue';

/** O id do último passo do rito que "a pessoa viu" (o maior da minuta mostrada). */
const ult = async (f: FonteDados) => Math.max(0, ...((await f.lerSituacaoDar())?.eventos ?? []).map((e) => e.id));

describe('Página Rito da DAR (CTGRIC e CIG) — P-05', () => {
  let fonte: FonteDados;

  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = '';
    useToast().toasts.value = [];
  });
  afterEach(() => definirFonteParaTeste(null));

  /** Monta a página como `papel`, com a minuta nº 2 da demonstração na etapa pedida. */
  async function montar(papel: PapelGovernanca = 'cgov', etapa: Exclude<EtapaDar, 'publicada'> = 'no_ctgric') {
    useAuthStore().alternarPerfilDemo(papel);
    fonte = criarFonteDemonstracao('normal', { quemSou: () => PERFIS_DEMO_ICMBIO[papel], etapaMinutaDemo: etapa });
    definirFonteParaTeste(fonte);
    await useRiscosStore().carregar();
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/plano/rito', name: 'rito-dar', component: RitoDarView },
        { path: '/plano/publicacao', name: 'publicacao-dar-plano', component: { template: '<div />' } },
        { path: '/dar', name: 'dar-apetite', component: { template: '<div />' } },
      ],
    });
    router.push('/plano/rito');
    await router.isReady();
    const w = mount(RitoDarView, { global: { plugins: [router] }, attachTo: document.body });
    await flushPromises();
    return w;
  }
  type Pagina = Awaited<ReturnType<typeof montar>>;

  const botao = (w: Pagina, texto: string) => w.findAll('button').find((b) => b.text().includes(texto));
  const dialogo = () => document.body.querySelector('[role="dialog"], [role="alertdialog"]');
  const botaoDoDialogo = (texto: string) =>
    [...dialogo()!.querySelectorAll('button')].find((b) => b.textContent?.includes(texto)) as HTMLButtonElement;
  const mensagens = () => useToast().toasts.value.map((t) => t.mensagem).join(' | ');
  /** Digita num campo pelo rótulo visível. */
  async function digitar(w: Pagina, rotulo: string, valor: string) {
    const campo = w.findAll('label').find((l) => l.text().includes(rotulo));
    expect(campo, `campo "${rotulo}"`).toBeDefined();
    await w.find(`#${campo!.attributes('for')}`).setValue(valor);
  }
  /** Escolhe uma opção do controle segmentado pelo texto. */
  async function escolher(w: Pagina, texto: string) {
    const op = w.findAll('[role="radio"]').find((b) => b.text().includes(texto));
    expect(op, `opção "${texto}"`).toBeDefined();
    await op!.trigger('click');
  }

  it('no CTGRIC: a CGOV vê "Aguardando o registro" e o botão; a carta do CIG fica travada', async () => {
    const w = await montar('cgov', 'no_ctgric');
    expect(w.text()).toContain('Esta tela só registra o que foi decidido');
    expect(w.text()).toContain('Aguardando o registro');
    expect(botao(w, 'Registrar manifestação')).toBeDefined();
    expect(botao(w, 'Registrar deliberação')).toBeUndefined();
    expect(w.text()).toContain('Aguardando o CTGRIC');
  });

  it('"Com ressalvas": o diálogo diz o que vem depois e, ao confirmar, abre "Encaminhar ao CIG"', async () => {
    const w = await montar('cgov', 'no_ctgric');
    await escolher(w, 'Com ressalvas');
    await digitar(w, 'Data da manifestação', hojeEmBrasilia());
    await botao(w, 'Registrar manifestação')!.trigger('click');
    await flushPromises();
    expect(dialogo()!.textContent).toContain('Confirmar a manifestação do CTGRIC');
    expect(dialogo()!.textContent).toContain('A minuta volta à CGOV, que tem 10 dias úteis para incorporar as ressalvas.');
    botaoDoDialogo('Confirmar').click();
    await flushPromises();
    expect(w.text()).toContain('Com ressalvas · dia 0 de 10 dias úteis');
    expect(botao(w, 'Encaminhar ao CIG')).toBeDefined();
    expect(useDarStore().situacao?.etapa).toBe('ressalvas');
  });

  it('duplo clique no botão do diálogo grava uma vez só', async () => {
    const w = await montar('cgov', 'no_ctgric');
    const espia = vi.spyOn(fonte, 'registrarManifestacaoCtgricDar');
    await digitar(w, 'Data da manifestação', hojeEmBrasilia());
    await botao(w, 'Registrar manifestação')!.trigger('click');
    await flushPromises();
    const confirmar = botaoDoDialogo('Confirmar');
    confirmar.click();
    confirmar.click();
    await flushPromises();
    expect(espia).toHaveBeenCalledTimes(1);
  });

  it('data futura: o banco recusa, o toast diz o motivo e a etapa não muda', async () => {
    const w = await montar('cgov', 'no_ctgric');
    // O campo tem max = hoje, mas o teste força o valor para conferir a recusa do banco.
    const amanha = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    await digitar(w, 'Data da manifestação', amanha);
    await botao(w, 'Registrar manifestação')!.trigger('click');
    await flushPromises();
    // A própria tela já barra a data futura antes do diálogo; se passou, o banco barra.
    if (dialogo()) { botaoDoDialogo('Confirmar').click(); await flushPromises(); }
    expect(`${w.text()} ${mensagens()}`).toContain('não pode ser futura');
    expect(useDarStore().situacao?.etapa).toBe('no_ctgric');
  });

  it('data anterior ao encaminhamento: só o banco recusa, e a frase dele chega à pessoa pelo aviso', async () => {
    const w = await montar('cgov', 'no_ctgric');
    // A minuta foi encaminhada há 20 dias; 30 dias atrás não é futura (a tela deixa passar), mas o banco recusa.
    const antes = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    await digitar(w, 'Data da manifestação', antes);
    await botao(w, 'Registrar manifestação')!.trigger('click');
    await flushPromises();
    botaoDoDialogo('Confirmar').click();
    await flushPromises();
    expect(mensagens()).toContain('não pode ser anterior');
    expect(useDarStore().situacao?.etapa).toBe('no_ctgric');
  });

  it('erro de gravação fecha o diálogo na hora, sem esperar a releitura (não dá para confirmar de novo)', async () => {
    const w = await montar('cgov', 'no_ctgric');
    const antes = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    await digitar(w, 'Data da manifestação', antes);
    await botao(w, 'Registrar manifestação')!.trigger('click');
    await flushPromises();
    // A releitura que vem depois do erro fica pendurada: o diálogo já tem de ter fechado.
    vi.spyOn(fonte, 'lerSituacaoDar').mockImplementation(() => new Promise(() => {}));
    botaoDoDialogo('Confirmar').click();
    await flushPromises();
    expect(dialogo()).toBeNull();
  });

  it('sem minuta nenhuma: estado vazio com link para /dar e sem formulário', async () => {
    const w = await montar('cgov', 'no_ctgric');
    vi.spyOn(fonte, 'lerSituacaoDar').mockResolvedValue(null);
    await useDarStore().carregar();
    await flushPromises();
    expect(w.text()).toContain('Não há minuta em andamento');
    expect(w.findAll('a').some((a) => a.attributes('href') === '/dar')).toBe(true);
    expect(w.find('input[type="date"]').exists()).toBe(false);
  });

  it('etapa mudou por baixo: o toast diz em que etapa a minuta está e a página relê', async () => {
    const w = await montar('cgov', 'no_ctgric');
    await digitar(w, 'Data da manifestação', hojeEmBrasilia());
    await botao(w, 'Registrar manifestação')!.trigger('click');
    await flushPromises();
    // Outra pessoa registra a mesma manifestação antes da confirmação.
    await fonte.registrarManifestacaoCtgricDar({ resultado: 'favoravel', data: hojeEmBrasilia(), ultimoEvento: await ult(fonte) });
    botaoDoDialogo('Confirmar').click();
    await flushPromises();
    expect(mensagens()).toContain('a minuta está na etapa');
    expect(w.text()).toContain('Registrada: favorável');
  });

  it('outra rodada inteira passa com o diálogo aberto: a confirmação velha é recusada', async () => {
    const w = await montar('cgov', 'no_cig');
    await digitar(w, 'Data da deliberação', hojeEmBrasilia());
    await botao(w, 'Registrar deliberação')!.trigger('click');
    await flushPromises();
    // Outra pessoa da CGOV reprova, reencaminha e registra o CTGRIC: a etapa volta a "no CIG".
    const hoje = hojeEmBrasilia();
    await fonte.registrarDeliberacaoCigDar({ resultado: 'reprovada', data: hoje, ultimoEvento: await ult(fonte) });
    await fonte.encaminharMinutaDarCtgric(hoje);
    await fonte.registrarManifestacaoCtgricDar({ resultado: 'favoravel', data: hoje, ultimoEvento: await ult(fonte) });
    botaoDoDialogo('Confirmar').click();
    await flushPromises();
    expect(mensagens()).toContain('mudou desde que a tela foi aberta');
    expect(useDarStore().situacao?.etapa).toBe('no_cig');
  });

  it('depois de gravar, o foco vai para o título da carta do próximo passo (não se perde)', async () => {
    const w = await montar('cgov', 'no_ctgric');
    await digitar(w, 'Data da manifestação', hojeEmBrasilia());
    await botao(w, 'Registrar manifestação')!.trigger('click');
    await flushPromises();
    botaoDoDialogo('Confirmar').click();
    await flushPromises();
    expect(document.activeElement?.id).toBe('titulo-cig');
  });

  it('depois de uma recusa do banco, o foco volta para a carta em que a pessoa estava', async () => {
    const w = await montar('cgov', 'no_ctgric');
    const antes = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    await digitar(w, 'Data da manifestação', antes);
    await botao(w, 'Registrar manifestação')!.trigger('click');
    await flushPromises();
    botaoDoDialogo('Confirmar').click();
    await flushPromises();
    expect(document.activeElement?.id).toBe('titulo-ctgric');
  });

  it('sem carta para receber o foco (a releitura não traz minuta), ele fica na própria tela', async () => {
    const w = await montar('cgov', 'no_ctgric');
    await digitar(w, 'Data da manifestação', hojeEmBrasilia());
    await botao(w, 'Registrar manifestação')!.trigger('click');
    await flushPromises();
    vi.spyOn(fonte, 'lerSituacaoDar').mockResolvedValue(null);
    botaoDoDialogo('Confirmar').click();
    await flushPromises();
    expect(document.activeElement?.classList.contains('rito')).toBe(true);
  });

  it('CIG reprova com observação em branco: a minuta volta, o aviso aparece e o histórico mostra "Reprovada"', async () => {
    const w = await montar('cgov', 'no_cig');
    await escolher(w, 'Reprovada');
    await digitar(w, 'Data da deliberação', hojeEmBrasilia());
    await digitar(w, 'Observação', '  ');
    await botao(w, 'Registrar deliberação')!.trigger('click');
    await flushPromises();
    expect(dialogo()!.textContent).toContain('Confirmar a reprovação do CIG');
    expect(dialogo()!.textContent).toContain('A minuta volta à etapa 1, para ajuste em 30 dias (F3.13).');
    expect(dialogo()!.getAttribute('role')).toBe('alertdialog');
    botaoDoDialogo('Confirmar').click();
    await flushPromises();
    expect(useDarStore().situacao?.etapa).toBe('minuta');
    expect(w.text()).toContain('O CIG reprovou a minuta nº');
    const linhas = w.findAll('table tbody tr').map((l) => l.text());
    const linha = linhas.find((t) => t.includes('Deliberação do CIG'));
    expect(linha).toContain('Reprovada');
    expect(useDarStore().situacao?.observacaoReprovacaoCig).toBeUndefined();
  });

  it('CIG aprova: aparece o link "Registrar portaria" para a publicação', async () => {
    const w = await montar('cgov', 'no_cig');
    await digitar(w, 'Data da deliberação', hojeEmBrasilia());
    await botao(w, 'Registrar deliberação')!.trigger('click');
    await flushPromises();
    expect(dialogo()!.textContent).toContain('Confirmar a deliberação do CIG');
    botaoDoDialogo('Confirmar').click();
    await flushPromises();
    const link = w.findAll('a').find((a) => a.text().includes('Registrar portaria'));
    expect(link?.attributes('href')).toBe('/plano/publicacao');
  });

  it.each(['gestor', 'auditoria'] as PapelGovernanca[])('perfil %s só lê: sem botão de registro nem campo de data', async (papel) => {
    const w = await montar(papel, 'no_ctgric');
    expect(botao(w, 'Registrar manifestação')).toBeUndefined();
    expect(botao(w, 'Registrar deliberação')).toBeUndefined();
    expect(w.find('input[type="date"]').exists()).toBe(false);
    expect(w.text()).toContain('Só a CGOV registra');
  });

  it('aprovada pelo CIG: carta 2 registrada, sem formulário; sem minuta em andamento: estado vazio', async () => {
    const w = await montar('cgov', 'aprovada_cig');
    expect(w.text()).toContain('Aprovada');
    expect(w.find('input[type="date"]').exists()).toBe(false);
    // Depois da portaria, a minuta vira vigente e não há nada em andamento.
    await useDarStore().registrarPortaria({ numero: '1/2026 (teste)', data: hojeEmBrasilia() });
    await flushPromises();
    expect(w.text()).toContain('Não há minuta em andamento');
    expect(w.find('input[type="date"]').exists()).toBe(false);
  });

  it('o texto da página nunca usa "PGR" nem chama o nível 18 a 25 de "Crítico"', async () => {
    for (const etapa of ['no_ctgric', 'ressalvas', 'no_cig', 'aprovada_cig'] as const) {
      const w = await montar('cgov', etapa);
      expect(w.text()).not.toMatch(/\bPGR\b/);
      expect(w.text()).not.toMatch(/Cr[ií]tico/);
      w.unmount();
    }
  });
});
