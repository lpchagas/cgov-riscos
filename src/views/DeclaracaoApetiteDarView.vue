<script setup lang="ts">
/**
 * ============================================================================
 * APETITE A RISCOS — DAR (`DeclaracaoApetiteDarView.vue`) — P-01, LAC-08
 * ============================================================================
 *
 * EXPLICAÇÃO DIDÁTICA:
 * Pela Política e pela Metodologia, a CGOV ELABORA A MINUTA da Declaração de
 * Apetite a Riscos (DAR); o CTGRIC se manifesta, o CIG delibera e o apetite só
 * vale depois da PORTARIA do Presidente. Por isso a tela tem duas abas:
 *
 *   - "Vigente": o apetite que vale hoje para calcular o Risco Crítico. Só
 *     leitura para TODOS, inclusive a CGOV, com a portaria que o fixou.
 *   - "Proposta e rito": a minuta da CGOV ("Vigente → Proposto"), as etapas do
 *     rito e a prévia "Efeito se a minuta for publicada". Salvar a minuta NÃO
 *     muda o vigente: só a portaria muda (página Publicação, P-10).
 *
 * Regras: "Crítico" = residual fora do apetite da categoria (não é o nível
 * Extremo). A prévia usa a calculadora oficial (`utils/darImpacto.ts`).
 * Desenho aprovado pela CGOV: P-01 (seção `104:1846` da ✏️ Trabalho — Apetite (DAR)).
 */
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useRiscosStore } from '../stores/riscosStore';
import { useAuthStore } from '../stores/authStore';
import { useDarStore } from '../stores/darStore';
import { useToast } from '../composables/useToast';
import type { ApetiteDeclarado, FichaRisco } from '../types/radar.types';
import type { CategoriaMinutaDar, EtapaDar } from '../services/dados/tipos';
import { SUBCATEGORIAS_INTEGRIDADE_QUADRO_3 } from '../utils/calculadoraRiscoRadar';
import { ROTULOS_APETITE, resumirImpactoDar, simularImpactoDar, type ImpactoDar } from '../utils/darImpacto';
import { hojeEmBrasilia } from '../utils/diasUteis';
import StatCard from '../components/ui/StatCard.vue';
import SegmentedControl from '../components/ui/SegmentedControl.vue';
import type { ColunaTabela, OpcaoSegmento } from '../components/ui/tipos';
import FormField from '../components/ui/FormField.vue';
import EstadoCarregamento from '../components/ui/EstadoCarregamento.vue';
import Dialog from '../components/ui/Dialog.vue';
import DataTable from '../components/ui/DataTable.vue';
import RiskBadge from '../components/ui/RiskBadge.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import Chip from '../components/ui/Chip.vue';
import BrButton from '../components/govbr/BrButton.vue';
import BrMessage from '../components/govbr/BrMessage.vue';
import BrTabs from '../components/govbr/BrTabs.vue';
import BrStep, { type PassoStep } from '../components/govbr/BrStep.vue';

const riscosStore = useRiscosStore();
const authStore = useAuthStore();
const darStore = useDarStore();
const { mostrar } = useToast();

onMounted(() => void darStore.carregar());

/** 'aaaa-mm-dd' → 'dd/mm/aaaa'. Ex.: '2025-04-15' → '15/04/2025'. */
const dataBr = (d?: string) => (d ? d.split('-').reverse().join('/') : '');
const avisarErro = (e: unknown) => mostrar({ tom: 'perigo', mensagem: (e as Error).message });

// ---------------------------------------------------------------------------
// ABAS
// ---------------------------------------------------------------------------
const ABAS = [
  { id: 'vigente', rotulo: 'Vigente' },
  { id: 'proposta', rotulo: 'Proposta e rito' },
];
const aba = ref('vigente');

/** Estado do bloco principal: a store 'ociosa' ainda vai carregar, então mostra o esqueleto. */
const estadoBloco = computed(() =>
  riscosStore.estado === 'erro' ? 'erro' : riscosStore.estado === 'pronto' ? 'pronto' : 'carregando'
);

// ---------------------------------------------------------------------------
// ABA "VIGENTE" (só leitura)
// ---------------------------------------------------------------------------
const contarApetite = (a: ApetiteDeclarado) => riscosStore.categorias.filter((c) => c.apetiteDeclarado === a).length;

const contagemPorCategoria = computed(() => {
  const mapa = new Map<number, { total: number; criticos: number }>();
  for (const r of riscosStore.riscos) {
    const atual = mapa.get(r.categoriaId) ?? { total: 0, criticos: 0 };
    atual.total++;
    if (r.statusCritico === 'sim') atual.criticos++;
    mapa.set(r.categoriaId, atual);
  }
  return mapa;
});

/** A portaria que fixou o apetite vigente (ou null = "sem DAR publicada"). */
const portariaVigente = computed(() => {
  const s = darStore.situacao;
  return s?.portariaVigenteNumero ? { numero: s.portariaVigenteNumero, data: s.portariaVigenteData, link: s.portariaVigenteLink } : null;
});

const colunasCriticos: ColunaTabela<FichaRisco>[] = [
  { chave: 'codigoRadar', rotulo: 'Código', ordenavel: true },
  { chave: 'nomeObjetoCache', rotulo: 'Objeto de gestão' },
  { chave: 'categoriaNome', rotulo: 'Categoria', ordenavel: true, ocultarNoCelular: true },
  { chave: 'nivelResidual', rotulo: 'Residual', ordenavel: true, alinhamento: 'direita' },
];
const apetiteDaCategoria = (id: number) =>
  ROTULOS_APETITE[riscosStore.categorias.find((c) => c.id === id)?.apetiteDeclarado ?? 'pendente_dar'].rotulo;

// ---------------------------------------------------------------------------
// ABA "PROPOSTA E RITO"
// ---------------------------------------------------------------------------
const situacao = computed(() => darStore.situacao);
/** Há minuta em andamento (fora de "publicada")? */
const emAndamento = computed(() => !!situacao.value && situacao.value.etapa !== 'publicada');
const etapa = computed<EtapaDar | null>(() => (emAndamento.value ? situacao.value!.etapa : null));
/** A CGOV edita a minuta nas etapas "minuta" e "ressalvas", ou quando ainda não há minuta (abre a próxima). */
const podeEditar = computed(() => authStore.isCgov && (etapa.value === null || etapa.value === 'minuta' || etapa.value === 'ressalvas'));
/** Encaminhar ao CTGRIC: só na etapa "minuta" (ou abrindo a próxima). */
const podeEncaminhar = computed(() => authStore.isCgov && (etapa.value === null || etapa.value === 'minuta'));
/** Etapas 2 a 4: o rito anda fora daqui (P-05 e P-10). */
const foraDaCgov = computed(() => etapa.value !== null && etapa.value !== 'minuta');

const PASSO_DA_ETAPA: Record<EtapaDar, number> = {
  minuta: 1, no_ctgric: 2, ressalvas: 2, no_cig: 3, aprovada_cig: 4, publicada: 5,
};
const ROTULO_CTGRIC = { favoravel: 'favorável', com_ressalvas: 'com ressalvas', desfavoravel: 'desfavorável' } as const;
const ROTULO_CIG = { aprovada: 'aprovada', reprovada: 'reprovada' } as const;

/** As 5 etapas do rito, com a data de cada passo já cumprido. */
const passos = computed<PassoStep[]>(() => {
  const s = situacao.value;
  const em = (rotulo: string, d?: string) => (d ? `${rotulo} em ${dataBr(d)}` : undefined);
  const ctgric = s?.dataManifestacaoCtgric
    ? `${s.resultadoCtgric ? ROTULO_CTGRIC[s.resultadoCtgric] : 'manifestação'} em ${dataBr(s.dataManifestacaoCtgric)}`
    : em('encaminhada', s?.dataEncaminhadaCtgric);
  return [
    { numero: 1, titulo: 'Minuta da CGOV', subtitulo: emAndamento.value ? `minuta nº ${s!.minutaNumero}` : 'nova minuta' },
    { numero: 2, titulo: 'Manifestação do CTGRIC', subtitulo: emAndamento.value ? ctgric : undefined },
    {
      numero: 3,
      titulo: 'Deliberação do CIG',
      subtitulo: emAndamento.value && s?.dataDeliberacaoCig
        ? `${s.resultadoCig ? ROTULO_CIG[s.resultadoCig] : 'deliberação'} em ${dataBr(s.dataDeliberacaoCig)}`
        : undefined,
    },
    { numero: 4, titulo: 'Portaria do Presidente' },
    { numero: 5, titulo: 'Vigente' },
  ];
});
const passoAtivo = computed(() => (etapa.value ? PASSO_DA_ETAPA[etapa.value] : 1));

// Rascunho da minuta na tela (só vai ao banco em "Salvar minuta").
// Base: a minuta em andamento; sem ela, o vigente (a próxima minuta parte dele).
type Rascunho = Record<number, { apetiteProposto: ApetiteDeclarado; justificativa: string }>;
const rascunho = ref<Rascunho>({});
function base(): CategoriaMinutaDar[] {
  if (emAndamento.value) return situacao.value!.categorias;
  return riscosStore.categorias.map((c) => ({ categoriaId: c.id, apetiteProposto: c.apetiteDeclarado, justificativa: c.justificativaDar }));
}
function reiniciarRascunho(): void {
  const novo: Rascunho = {};
  for (const c of base()) novo[c.categoriaId] = { apetiteProposto: c.apetiteProposto, justificativa: c.justificativa ?? '' };
  rascunho.value = novo;
}
watch([() => darStore.situacao, () => riscosStore.categorias], reiniciarRascunho, { immediate: true });

/** O rascunho difere do que está gravado? */
const alterado = computed(() =>
  base().some((c) => {
    const r = rascunho.value[c.categoriaId];
    return r && (r.apetiteProposto !== c.apetiteProposto || r.justificativa !== (c.justificativa ?? ''));
  }),
);

const OPCOES_PROPOSTO: OpcaoSegmento<ApetiteDeclarado>[] = [
  { valor: 'baixo', rotulo: 'Baixo' },
  { valor: 'moderado', rotulo: 'Moderado' },
];

interface LinhaMinuta {
  categoriaId: number;
  nome: string;
  vigente: ApetiteDeclarado;
  proposto: ApetiteDeclarado;
  justificativa: string;
  impacto: ImpactoDar;
}
const linhasMinuta = computed<LinhaMinuta[]>(() =>
  riscosStore.categorias.map((c) => {
    const r = rascunho.value[c.id] ?? { apetiteProposto: c.apetiteDeclarado, justificativa: c.justificativaDar };
    return {
      categoriaId: c.id,
      nome: c.nome,
      vigente: c.apetiteDeclarado,
      proposto: r.apetiteProposto,
      justificativa: r.justificativa,
      impacto: simularImpactoDar(riscosStore.riscos, c.id, r.apetiteProposto),
    };
  }),
);
const colunasMinuta: ColunaTabela<LinhaMinuta>[] = [
  { chave: 'nome', rotulo: 'Categoria' },
  { chave: 'vigente', rotulo: 'Vigente' },
  { chave: 'proposto', rotulo: 'Proposto' },
  { chave: 'efeito', rotulo: 'Efeito na criticidade' },
  { chave: 'justificativa', rotulo: 'Texto da DAR', ocultarNoCelular: true },
];
/** Ex.: "+1 risco crítico"; "−2 riscos críticos"; "sem efeito". */
function textoEfeito(l: LinhaMinuta): string {
  const n = (q: number) => `${q} ${q === 1 ? 'risco crítico' : 'riscos críticos'}`;
  const partes: string[] = [];
  if (l.impacto.passamACriticos.length) partes.push(`+${n(l.impacto.passamACriticos.length)}`);
  if (l.impacto.deixamDeSerCriticos.length) partes.push(`−${n(l.impacto.deixamDeSerCriticos.length)}`);
  return partes.length ? partes.join(' · ') : 'sem efeito';
}

// Prévia ao trocar o proposto: "Efeito se a minuta for publicada" (nada muda no vigente).
const previa = ref<{ categoriaId: number; nome: string; vigente: ApetiteDeclarado; para: ApetiteDeclarado; impacto: ImpactoDar } | null>(null);
function pedirProposta(l: LinhaMinuta, para: ApetiteDeclarado): void {
  if (para === l.proposto) return;
  previa.value = { categoriaId: l.categoriaId, nome: l.nome, vigente: l.vigente, para, impacto: simularImpactoDar(riscosStore.riscos, l.categoriaId, para) };
}
function usarNaMinuta(): void {
  if (!previa.value) return;
  rascunho.value[previa.value.categoriaId].apetiteProposto = previa.value.para;
  previa.value = null;
}

// Texto da DAR de uma categoria (Dialog).
const edicaoTexto = ref<{ categoriaId: number; nome: string; texto: string } | null>(null);
function abrirTexto(l: LinhaMinuta): void {
  edicaoTexto.value = { categoriaId: l.categoriaId, nome: l.nome, texto: l.justificativa };
}
function guardarTexto(): void {
  if (!edicaoTexto.value) return;
  rascunho.value[edicaoTexto.value.categoriaId].justificativa = edicaoTexto.value.texto.trim();
  edicaoTexto.value = null;
}

/** O rascunho inteiro, no formato da fonte. */
const minutaParaGravar = (): CategoriaMinutaDar[] =>
  Object.entries(rascunho.value).map(([id, r]) => ({ categoriaId: Number(id), apetiteProposto: r.apetiteProposto, justificativa: r.justificativa }));

async function salvarMinuta(): Promise<void> {
  try {
    await darStore.salvarMinuta(minutaParaGravar());
  } catch (e) {
    avisarErro(e);
    return;
  }
  mostrar({ tom: 'sucesso', mensagem: 'Minuta salva. O apetite vigente não muda até a portaria.' });
}

// Encaminhar ao CTGRIC (RF-122): Dialog com a data e o aviso do Plano.
const encaminhamento = ref<{ data: string; erro: string } | null>(null);
function abrirEncaminhamento(): void {
  encaminhamento.value = { data: hojeEmBrasilia(), erro: '' };
}
async function confirmarEncaminhamento(): Promise<void> {
  if (!encaminhamento.value || darStore.gravando) return;
  const { data } = encaminhamento.value;
  try {
    // Sem minuta gravada (ou com mudanças na tela), grava antes de encaminhar.
    if (!emAndamento.value || alterado.value) await darStore.salvarMinuta(minutaParaGravar());
    await darStore.encaminharCtgric(data);
  } catch (e) {
    encaminhamento.value.erro = (e as Error).message;
    return;
  }
  encaminhamento.value = null;
  mostrar({ tom: 'sucesso', mensagem: 'Minuta encaminhada ao CTGRIC. Ela fica só para leitura até a manifestação.' });
}
</script>

<template>
  <div class="dar">
    <!-- Lembrete da regra mais confundida -->
    <aside class="lembrete" aria-label="Regra da DAR">
      <i class="fa-solid fa-circle-info" aria-hidden="true"></i>
      <p>
        <strong>Crítico não é o mesmo que Extremo.</strong> Um risco é <strong>Crítico</strong> quando o
        residual passa do apetite da sua categoria. Ex.: com apetite <strong>Baixo</strong>, um residual
        Médio (8,4) já é Crítico e sobe para homologação da Diretoria.
      </p>
    </aside>

    <EstadoCarregamento :estado="estadoBloco" :erro="riscosStore.erro" formato="tabela" @tentar-de-novo="riscosStore.tentarDeNovo()">
      <BrTabs v-model:aba-ativa="aba" :abas="ABAS" rotulo="Declaração de Apetite a Riscos">
        <template #default="{ aba: ativa }">
          <!-- ================================================================ -->
          <!-- ABA VIGENTE (só leitura)                                          -->
          <!-- ================================================================ -->
          <div v-if="ativa === 'vigente'" class="dar__aba">
            <BrMessage state="info">
              O apetite vigente só muda pela portaria da DAR. Para propor mudança, use a aba Proposta e rito.
            </BrMessage>

            <p class="portaria">
              <template v-if="portariaVigente">
                <i class="fa-solid fa-scroll" aria-hidden="true"></i>
                Apetite fixado pela
                <a v-if="portariaVigente.link" :href="portariaVigente.link" target="_blank" rel="noopener noreferrer">
                  Portaria nº {{ portariaVigente.numero }}, de {{ dataBr(portariaVigente.data) }}
                </a>
                <strong v-else>Portaria nº {{ portariaVigente.numero }}, de {{ dataBr(portariaVigente.data) }}</strong>.
              </template>
              <Chip v-else tom="aviso" icone="fa-solid fa-circle-exclamation">sem DAR publicada</Chip>
            </p>

            <section class="dar__kpis" aria-label="Resumo da DAR">
              <StatCard rotulo="Categorias" :valor="riscosStore.categorias.length" descricao="Quadro 2 (sem categoria mista)" />
              <StatCard rotulo="Apetite Baixo" :valor="contarApetite('baixo')" tom="sucesso" descricao="Aceitam residual até 5" />
              <StatCard rotulo="Apetite Moderado" :valor="contarApetite('moderado')" tom="aviso" descricao="Aceitam residual até 10" />
              <StatCard
                rotulo="Riscos Críticos"
                :valor="riscosStore.riscosCriticosCarteira.length"
                tom="perigo"
                descricao="Fora do apetite da DAR"
                :para="{ name: 'riscos-lista', query: { critico: 'sim' } }"
              />
            </section>

            <section class="cartao" aria-labelledby="titulo-vigente">
              <div class="cartao__cabecalho">
                <div>
                  <h2 id="titulo-vigente" class="cartao__titulo">Apetite por categoria</h2>
                  <p class="cartao__subtitulo">O que vale hoje para calcular o Risco Crítico.</p>
                </div>
              </div>
              <ul class="categorias">
                <li v-for="cat in riscosStore.categorias" :key="cat.id" class="categoria">
                  <div class="categoria__identificacao">
                    <h3 class="categoria__nome">
                      {{ cat.nome }}
                      <span v-if="cat.nome === 'Integridade'" class="categoria__selo">Integra+</span>
                    </h3>
                    <p class="categoria__descricao">{{ cat.descricaoNormativa }}</p>
                    <p class="categoria__contagem">
                      {{ contagemPorCategoria.get(cat.id)?.total ?? 0 }}
                      {{ (contagemPorCategoria.get(cat.id)?.total ?? 0) === 1 ? 'risco' : 'riscos' }} ·
                      <strong :class="{ 'categoria__criticos': (contagemPorCategoria.get(cat.id)?.criticos ?? 0) > 0 }">
                        {{ contagemPorCategoria.get(cat.id)?.criticos ?? 0 }}
                        {{ (contagemPorCategoria.get(cat.id)?.criticos ?? 0) === 1 ? 'Crítico' : 'Críticos' }}
                      </strong>
                    </p>
                  </div>
                  <div class="categoria__apetite">
                    <span class="categoria__rotulo">Apetite</span>
                    <strong class="categoria__valor">{{ ROTULOS_APETITE[cat.apetiteDeclarado].rotulo }}</strong>
                    <span class="categoria__limite">{{ ROTULOS_APETITE[cat.apetiteDeclarado].limite }}</span>
                  </div>
                  <p v-if="cat.justificativaDar" class="categoria__justificativa">{{ cat.justificativaDar }}</p>
                </li>
              </ul>
            </section>

            <!-- INTEGRA+ (recolhível) -->
            <details class="cartao integra">
              <summary class="integra__resumo">
                <span><strong>Programa Integra+</strong> — as 6 subcategorias de Integridade (Quadro 3)</span>
                <i class="fa-solid fa-chevron-down integra__seta" aria-hidden="true"></i>
              </summary>
              <p class="integra__texto">
                Se o processo decide sobre <strong>beneficiário, licença/autorização, fiscalização/sanção ou
                contratação/atestação</strong>, aplica-se o Teste de Integridade com uma destas subcategorias.
                A categoria mista "Operacional com interface de Integridade" é proibida.
              </p>
              <ol class="integra__lista">
                <li v-for="sub in SUBCATEGORIAS_INTEGRIDADE_QUADRO_3" :key="sub">{{ sub }}</li>
              </ol>
              <p class="integra__fonte">Portaria ICMBio nº 253/2026.</p>
            </details>

            <section class="cartao" aria-labelledby="titulo-criticos">
              <div class="cartao__cabecalho">
                <div>
                  <h2 id="titulo-criticos" class="cartao__titulo">Riscos Críticos agora</h2>
                  <p class="cartao__subtitulo">Residual acima do apetite da categoria.</p>
                </div>
                <RouterLink :to="{ name: 'riscos-lista', query: { critico: 'sim' } }" class="link-acao">
                  Abrir na lista de Riscos <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
                </RouterLink>
              </div>
              <DataTable
                :colunas="colunasCriticos"
                :linhas="riscosStore.riscosCriticosCarteira"
                chave-linha="id"
                legenda="Riscos Críticos frente à DAR"
                :ordenacao-inicial="{ chave: 'nivelResidual', direcao: 'desc' }"
              >
                <template #celula-codigoRadar="{ linha }">
                  <RouterLink :to="{ name: 'ficha-bowtie-detalhe', params: { id: linha.id } }" class="codigo">
                    {{ linha.codigoRadar }}
                  </RouterLink>
                </template>
                <template #celula-categoriaNome="{ linha }">
                  {{ linha.categoriaNome }} <span class="texto-apoio">· apetite {{ apetiteDaCategoria(linha.categoriaId) }}</span>
                </template>
                <template #celula-nivelResidual="{ linha }">
                  <RiskBadge :classe="linha.classificacaoResidual" :valor="linha.nivelResidual" tamanho="sm" />
                </template>
                <template #vazio>
                  <EmptyState
                    titulo="Nenhum risco Crítico"
                    descricao="Todos os riscos estão dentro do apetite declarado."
                    icone="fa-regular fa-circle-check"
                  />
                </template>
              </DataTable>
            </section>
          </div>

          <!-- ================================================================ -->
          <!-- ABA PROPOSTA E RITO                                               -->
          <!-- ================================================================ -->
          <div v-else class="dar__aba">
            <BrMessage v-if="darStore.erro" state="danger" titulo="Não foi possível ler o rito da DAR">
              {{ darStore.erro.message }}
            </BrMessage>

            <section class="cartao" aria-labelledby="titulo-rito">
              <div class="cartao__cabecalho">
                <div>
                  <h2 id="titulo-rito" class="cartao__titulo">Rito da DAR</h2>
                  <p class="cartao__subtitulo">
                    Minuta da CGOV → CTGRIC → CIG → portaria do Presidente. O apetite só vale depois da portaria.
                  </p>
                </div>
              </div>
              <BrStep :passos="passos" :passo-ativo="passoAtivo" rotulo="Etapas do rito da DAR" somente-leitura />

              <template v-if="etapa === 'ressalvas' && situacao?.diaPrazo !== undefined">
                <p class="prazo">
                  <i class="fa-regular fa-clock" aria-hidden="true"></i>
                  Dia {{ situacao.diaPrazo }} de 10 dias úteis para incorporar as ressalvas do CTGRIC
                  (desde {{ dataBr(situacao.dataManifestacaoCtgric) }}).
                </p>
                <BrMessage v-if="situacao.dentroPrazo === false" state="warning" titulo="Prazo passou">
                  O prazo de 10 dias úteis para incorporar as ressalvas passou. O RADAR só avisa: a minuta continua editável.
                </BrMessage>
              </template>

              <p v-if="!emAndamento && situacao" class="texto-apoio">
                A minuta nº {{ situacao.minutaNumero }} foi publicada. Ao salvar uma proposta nova, abre-se a minuta nº
                {{ situacao.minutaNumero + 1 }} (uma por vez).
              </p>

              <div v-if="foraDaCgov" class="rito-links">
                <BrMessage state="info">
                  A minuta nº {{ situacao!.minutaNumero }} está na etapa seguinte do rito e fica só para leitura.
                </BrMessage>
                <div class="acoes">
                  <BrButton variant="secondary" icon="fa-solid fa-gavel" disabled>Registrar na tela do rito (P-05)</BrButton>
                  <RouterLink to="/plano/publicacao" class="link-acao">
                    Registrar publicação (P-10) <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
                  </RouterLink>
                </div>
              </div>
            </section>

            <section class="cartao" aria-labelledby="titulo-minuta">
              <div class="cartao__cabecalho">
                <div>
                  <h2 id="titulo-minuta" class="cartao__titulo">Minuta: vigente → proposto</h2>
                  <p class="cartao__subtitulo">O efeito mostra quantos riscos entram ou saem do Risco Crítico se a minuta for publicada.</p>
                </div>
              </div>

              <p v-if="!authStore.isCgov" class="aviso-perfil" role="note">
                <i class="fa-solid fa-lock" aria-hidden="true"></i>
                Só a CGOV monta, salva e encaminha a minuta.
              </p>

              <DataTable :colunas="colunasMinuta" :linhas="linhasMinuta" chave-linha="categoriaId" legenda="Minuta da DAR por categoria">
                <template #celula-vigente="{ linha }">{{ ROTULOS_APETITE[linha.vigente].rotulo }}</template>
                <template #celula-proposto="{ linha }">
                  <SegmentedControl
                    :model-value="linha.proposto"
                    :opcoes="OPCOES_PROPOSTO"
                    :rotulo="`Apetite proposto para ${linha.nome}`"
                    :desabilitado="!podeEditar"
                    @update:model-value="pedirProposta(linha, $event)"
                  />
                  <span v-if="linha.proposto === 'pendente_dar'" class="texto-apoio">Pendente</span>
                </template>
                <template #celula-efeito="{ linha }">
                  <span class="efeito" :data-categoria="linha.categoriaId">{{ textoEfeito(linha) }}</span>
                </template>
                <template #celula-justificativa="{ linha }">
                  <span class="texto-apoio">{{ linha.justificativa || 'sem texto' }}</span>
                  <BrButton v-if="podeEditar" variant="secondary" icon="fa-solid fa-pen" @click="abrirTexto(linha)">
                    Editar<span class="radar-so-leitor"> o texto de {{ linha.nome }}</span>
                  </BrButton>
                </template>
              </DataTable>

              <div v-if="podeEditar" class="acoes acoes--rodape">
                <BrButton variant="secondary" :disabled="darStore.gravando" @click="salvarMinuta">Salvar minuta</BrButton>
                <BrButton v-if="podeEncaminhar" variant="primary" :disabled="darStore.gravando" @click="abrirEncaminhamento">
                  Encaminhar ao CTGRIC
                </BrButton>
              </div>
            </section>
          </div>
        </template>
      </BrTabs>
    </EstadoCarregamento>

    <!-- PRÉVIA: "Efeito se a minuta for publicada" -->
    <Dialog :aberto="previa !== null" titulo="Efeito se a minuta for publicada" @fechar="previa = null">
      <template v-if="previa">
        <p class="previa__de-para">
          {{ previa.nome }}: vigente <strong>{{ ROTULOS_APETITE[previa.vigente].rotulo }}</strong>
          <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
          <span class="radar-so-leitor">para</span>
          proposto <strong>{{ ROTULOS_APETITE[previa.para].rotulo }}</strong>
          <span class="texto-apoio">({{ ROTULOS_APETITE[previa.para].limite }})</span>
        </p>
        <p class="previa__resumo">{{ resumirImpactoDar(previa.impacto) }}</p>
        <ul v-if="previa.impacto.passamACriticos.length || previa.impacto.deixamDeSerCriticos.length" class="previa__lista">
          <li v-for="m in previa.impacto.passamACriticos" :key="m.risco.id">
            <i class="fa-solid fa-triangle-exclamation previa__sobe" aria-hidden="true"></i>
            <span class="codigo">{{ m.risco.codigoRadar }}</span> passaria a ser Crítico
            <span class="texto-apoio">(residual {{ m.risco.classificacaoResidual }})</span>
          </li>
          <li v-for="m in previa.impacto.deixamDeSerCriticos" :key="m.risco.id">
            <i class="fa-solid fa-circle-check previa__desce" aria-hidden="true"></i>
            <span class="codigo">{{ m.risco.codigoRadar }}</span> deixaria de ser Crítico
            <span class="texto-apoio">(residual {{ m.risco.classificacaoResidual }})</span>
          </li>
        </ul>
        <p class="texto-apoio">Nada muda no vigente: o apetite só vale depois da portaria.</p>
      </template>
      <template #acoes>
        <BrButton variant="secondary" @click="previa = null">Cancelar</BrButton>
        <BrButton variant="primary" @click="usarNaMinuta">Usar na minuta</BrButton>
      </template>
    </Dialog>

    <!-- TEXTO DA DAR DE UMA CATEGORIA -->
    <Dialog :aberto="edicaoTexto !== null" :titulo="edicaoTexto ? `Texto da DAR: ${edicaoTexto.nome}` : ''" @fechar="edicaoTexto = null">
      <FormField v-if="edicaoTexto" rotulo="Justificativa na minuta" v-slot="{ attrs }">
        <textarea v-bind="attrs" v-model="edicaoTexto.texto" rows="4"></textarea>
      </FormField>
      <template #acoes>
        <BrButton variant="secondary" @click="edicaoTexto = null">Cancelar</BrButton>
        <BrButton variant="primary" @click="guardarTexto">Usar na minuta</BrButton>
      </template>
    </Dialog>

    <!-- ENCAMINHAR AO CTGRIC (RF-122) -->
    <Dialog :aberto="encaminhamento !== null" titulo="Encaminhar a minuta ao CTGRIC?" @fechar="encaminhamento = null">
      <template v-if="encaminhamento">
        <p>Depois de encaminhada, a minuta fica só para leitura até a manifestação do CTGRIC.</p>
        <BrMessage state="warning">O Plano de Gestão de Riscos segue por fora até a tela P-04.</BrMessage>
        <FormField rotulo="Data do encaminhamento" obrigatorio :erro="encaminhamento.erro || undefined" v-slot="{ attrs }">
          <input v-bind="attrs" v-model="encaminhamento.data" type="date" :max="hojeEmBrasilia()" />
        </FormField>
      </template>
      <template #acoes>
        <BrButton variant="secondary" @click="encaminhamento = null">Cancelar</BrButton>
        <BrButton variant="primary" :disabled="darStore.gravando" @click="confirmarEncaminhamento">Encaminhar</BrButton>
      </template>
    </Dialog>
  </div>
</template>

<style scoped>
.dar {
  display: flex;
  flex-direction: column;
  gap: var(--esp-5);
}

.lembrete {
  display: flex;
  gap: var(--esp-3);
  padding: var(--esp-3) var(--esp-4);
  background: var(--cor-info-suave);
  border-left: 4px solid var(--cor-info);
  border-radius: var(--raio-md);
  font-size: var(--texto-sm);
}

.lembrete p {
  margin: 0;
}

.lembrete > i {
  margin-top: 3px;
  color: var(--cor-info);
}

.dar__kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--esp-4);
}

/* --- Cartão genérico (mesmo padrão do Painel) --- */
.cartao {
  padding: var(--esp-5);
  background: var(--superficie);
  border: 1px solid var(--borda);
  border-radius: var(--raio-lg);
  box-shadow: var(--elevacao-1);
}

.cartao__cabecalho {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--esp-2);
  margin-bottom: var(--esp-4);
}

.cartao__titulo {
  margin: 0;
  font-size: var(--titulo-sm);
  font-weight: var(--peso-forte);
}

.cartao__subtitulo {
  margin: var(--esp-1) 0 0;
  font-size: var(--texto-sm);
  color: var(--texto-secundario);
}

.link-acao {
  display: inline-flex;
  align-items: center;
  gap: var(--esp-1);
  font-size: var(--texto-sm);
  font-weight: var(--peso-semi);
  color: var(--texto-link);
  text-decoration: none;
}

.link-acao:hover {
  text-decoration: underline;
}

.codigo {
  font-family: var(--fonte-mono);
  font-size: 0.8125rem;
  font-weight: var(--peso-semi);
  white-space: nowrap;
}

.texto-apoio {
  font-size: var(--texto-sm);
  color: var(--texto-secundario);
}

.aviso-perfil {
  display: flex;
  align-items: center;
  gap: var(--esp-2);
  margin: 0 0 var(--esp-4);
  padding: var(--esp-2) var(--esp-3);
  background: var(--superficie-container);
  border-radius: var(--raio-md);
  font-size: var(--texto-sm);
  color: var(--texto-secundario);
}

/* --- Lista de categorias: 3 colunas no computador, empilhada no celular --- */
.categorias {
  margin: 0;
  padding: 0;
  list-style: none;
}

.categoria {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) auto minmax(0, 1fr);
  gap: var(--esp-3) var(--esp-5);
  align-items: start;
  padding: var(--esp-4) 0;
  border-top: 1px solid var(--borda);
}

.categoria:first-child {
  border-top: 0;
  padding-top: 0;
}

.categoria__identificacao {
  min-width: 0;
}

.categoria__nome {
  display: flex;
  align-items: center;
  gap: var(--esp-2);
  margin: 0;
  font-size: var(--texto-md);
  font-weight: var(--peso-forte);
}

.categoria__selo {
  padding: 0 var(--esp-2);
  border-radius: var(--raio-pilula);
  background: var(--cor-primaria-suave);
  color: var(--cor-sobre-primaria-suave);
  font-size: var(--texto-xs);
  font-weight: var(--peso-semi);
}

.categoria__descricao,
.categoria__contagem {
  margin: var(--esp-1) 0 0;
  font-size: var(--texto-sm);
  color: var(--texto-secundario);
}

.categoria__criticos {
  color: var(--cor-perigo);
}

.categoria__apetite {
  display: flex;
  flex-direction: column;
  gap: var(--esp-1);
}

.categoria__rotulo {
  font-size: var(--texto-sm);
  font-weight: var(--peso-semi);
}

.categoria__limite {
  font-size: var(--texto-xs);
  color: var(--texto-secundario);
}

/* --- Integra+ recolhível --- */
.integra {
  padding: 0;
}

.integra__resumo {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--esp-3);
  min-height: var(--alvo-minimo);
  padding: var(--esp-4) var(--esp-5);
  cursor: pointer;
  list-style: none;
}

.integra__resumo::-webkit-details-marker {
  display: none;
}

.integra[open] .integra__seta {
  transform: rotate(180deg);
}

.integra__texto,
.integra__lista,
.integra__fonte {
  margin: 0 var(--esp-5) var(--esp-3);
  font-size: var(--texto-sm);
}

.integra__lista {
  padding-left: var(--esp-5);
}

.integra__fonte {
  margin-bottom: var(--esp-5);
  color: var(--texto-secundario);
}

/* --- Prévia no diálogo --- */
.previa__de-para {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--esp-2);
  margin: 0 0 var(--esp-3);
}

.previa__resumo {
  margin: 0 0 var(--esp-2);
  font-weight: var(--peso-semi);
}

.previa__lista {
  display: flex;
  flex-direction: column;
  gap: var(--esp-2);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--texto-sm);
}

.previa__sobe { color: var(--cor-perigo); }
.previa__desce { color: var(--cor-sucesso); }

@media (max-width: 1180px) {
  .dar__kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .categoria {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .categoria__justificativa {
    grid-column: 1 / -1;
  }
}

@media (max-width: 639.98px) {
  .categoria {
    grid-template-columns: minmax(0, 1fr);
  }
  .cartao {
    padding: var(--esp-4);
  }
  .dar__kpis {
    gap: var(--esp-3);
  }
}

/* LAC-08: abas, portaria, rito e minuta */
.dar__aba {
  display: flex;
  flex-direction: column;
  gap: var(--esp-5);
}

.portaria {
  display: flex;
  align-items: center;
  gap: var(--esp-2);
  margin: 0;
}

.categoria__valor {
  font-size: var(--texto-md);
}

.categoria__justificativa {
  margin: 0;
  color: var(--texto-secundario);
  font-size: var(--texto-sm);
}

.prazo {
  display: flex;
  align-items: center;
  gap: var(--esp-2);
  margin: var(--esp-3) 0 0;
  font-weight: 600;
}

.rito-links {
  display: flex;
  flex-direction: column;
  gap: var(--esp-3);
  margin-top: var(--esp-3);
}

.acoes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--esp-3);
}

.acoes--rodape {
  justify-content: space-between;
  margin-top: var(--esp-4);
}

.efeito {
  white-space: nowrap;
}
</style>
