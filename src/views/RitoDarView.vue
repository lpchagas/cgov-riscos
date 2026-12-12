<script setup lang="ts">
/**
 * ============================================================================
 * RITO DA DAR: CTGRIC E CIG (`RitoDarView.vue`) — P-05, LAC-08
 * ============================================================================
 *
 * EXPLICAÇÃO DIDÁTICA:
 * Pela Política (art. 12, V e XI) e pela Metodologia (itens 4.6.4 a 4.6.7), a
 * minuta da DAR passa pelo CTGRIC (que se manifesta) e pelo CIG (que delibera).
 * Os dois colegiados decidem FORA do RADAR. Esta página é onde a CGOV, como
 * Secretaria-Executiva, REGISTRA o que eles decidiram.
 *
 * O caminho da minuta:
 *   minuta → no CTGRIC → (com ressalvas → incorporação) → no CIG → aprovada → publicada
 *
 * Regras que a tela respeita:
 *   - só a CGOV registra; os outros 9 perfis só leem;
 *   - esta tela NUNCA muda o apetite vigente: ele só muda com a portaria do
 *     Presidente, registrada em "Publicação (DAR e Plano)" (P-10);
 *   - manifestação DESFAVORÁVEL do CTGRIC não arquiva a minuta: ela segue para o CIG;
 *   - "com ressalvas": a CGOV tem 10 dias úteis para incorporar (só aviso, sem bloqueio);
 *   - CIG REPROVA: a minuta volta à etapa 1, para ajuste em 30 dias (F3.13, sem contador);
 *   - o histórico é imutável: não há editar nem apagar.
 *
 * Exemplo: o CTGRIC se manifestou "com ressalvas" em 15/12/2026. A CGOV escolhe
 * "Com ressalvas", digita 15/12/2026 e confirma; a carta passa a mostrar "dia 3
 * de 10 dias úteis" e o botão "Encaminhar ao CIG".
 *
 * Desenho aprovado pela CGOV: P-05 (seção `146:3224` da ✏️ Trabalho — Rito da
 * DAR (CTGRIC e CIG)).
 */
import { computed, onMounted, ref, nextTick } from 'vue';
import { RouterLink } from 'vue-router';
import { useRiscosStore } from '../stores/riscosStore';
import { useAuthStore } from '../stores/authStore';
import { useDarStore } from '../stores/darStore';
import { useToast } from '../composables/useToast';
import type { EventoRitoDar, ResultadoCigDar, ResultadoCtgricDar } from '../services/dados/tipos';
import { PASSO_DA_ETAPA, ROTULO_CIG, ROTULO_CTGRIC, dataBr, montarPassosRitoDar, ultimoEventoDar } from '../utils/passosRitoDar';
import { hojeEmBrasilia } from '../utils/diasUteis';
import FormField from '../components/ui/FormField.vue';
import EstadoCarregamento from '../components/ui/EstadoCarregamento.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import SegmentedControl from '../components/ui/SegmentedControl.vue';
import Dialog from '../components/ui/Dialog.vue';
import Chip from '../components/ui/Chip.vue';
import AvisoReprovacaoCig from '../components/radar/AvisoReprovacaoCig.vue';
import BrButton from '../components/govbr/BrButton.vue';
import BrMessage from '../components/govbr/BrMessage.vue';
import BrStep from '../components/govbr/BrStep.vue';

const riscosStore = useRiscosStore();
const authStore = useAuthStore();
const darStore = useDarStore();
const { mostrar } = useToast();

onMounted(() => void darStore.carregar());

const avisarErro = (e: unknown) => mostrar({ tom: 'perigo', mensagem: (e as Error).message });
const primeiraMaiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const estadoBloco = computed(() =>
  riscosStore.estado === 'erro' ? 'erro' : riscosStore.estado === 'pronto' ? 'pronto' : 'carregando',
);

// ---------------------------------------------------------------------------
// SITUAÇÃO DO RITO
// ---------------------------------------------------------------------------
const situacao = computed(() => darStore.situacao);
const etapa = computed(() => situacao.value?.etapa ?? null);
/** Só afirma algo depois que a leitura terminou sem erro. */
const situacaoConhecida = computed(() => !darStore.carregando && !darStore.erro);
/** Sem minuta, ou a última já foi publicada: não há nada em andamento. */
const semMinutaEmAndamento = computed(() => situacaoConhecida.value && (!situacao.value || etapa.value === 'publicada'));
const passos = computed(() => montarPassosRitoDar(situacao.value));
const passoAtivo = computed(() => (etapa.value ? PASSO_DA_ETAPA[etapa.value] : 1));
const reprovadaAgora = computed(() => etapa.value === 'minuta' && !!situacao.value?.dataReprovacaoCig);

// ---------------------------------------------------------------------------
// CARTA 1 — MANIFESTAÇÃO DO CTGRIC
// ---------------------------------------------------------------------------
type TomChip = 'neutro' | 'info' | 'sucesso' | 'aviso' | 'perigo';
interface ChipCarta { tom: TomChip; icone: string; texto: string }

const TOM_CTGRIC: Record<ResultadoCtgricDar, TomChip> = { favoravel: 'sucesso', com_ressalvas: 'aviso', desfavoravel: 'perigo' };

const chipCtgric = computed<ChipCarta | null>(() => {
  if (!situacaoConhecida.value) return null;
  const s = situacao.value;
  if (s?.etapa === 'no_ctgric') return { tom: 'info', icone: 'fa-solid fa-hourglass-half', texto: 'Aguardando o registro' };
  if (s?.etapa === 'ressalvas') {
    return { tom: 'aviso', icone: 'fa-solid fa-pen-to-square', texto: `Com ressalvas · dia ${s.diaPrazo ?? 0} de 10 dias úteis` };
  }
  if (s && ['no_cig', 'aprovada_cig', 'publicada'].includes(s.etapa) && s.resultadoCtgric) {
    return { tom: TOM_CTGRIC[s.resultadoCtgric], icone: 'fa-solid fa-circle-check', texto: `Registrada: ${ROTULO_CTGRIC[s.resultadoCtgric]}` };
  }
  return { tom: 'neutro', icone: 'fa-regular fa-clock', texto: 'Sem minuta no CTGRIC' };
});

/** Só a CGOV registra, e só na etapa certa. */
const podeRegistrarCtgric = computed(() => authStore.isCgov && etapa.value === 'no_ctgric' && situacaoConhecida.value);
const podeEncaminharCig = computed(() => authStore.isCgov && etapa.value === 'ressalvas' && situacaoConhecida.value);

const formCtgric = ref<{ resultado: ResultadoCtgricDar; data: string; observacao: string }>({ resultado: 'favoravel', data: '', observacao: '' });
const errosCtgric = ref<{ data?: string }>({});
const confirmandoCtgric = ref(false);
/** Último passo do rito que a pessoa via ao abrir o diálogo (o banco recusa se já não for o último). */
let vistoNoDialogo = 0;

const OPCOES_CTGRIC = [
  { valor: 'favoravel', rotulo: 'Favorável' },
  { valor: 'com_ressalvas', rotulo: 'Com ressalvas' },
  { valor: 'desfavoravel', rotulo: 'Desfavorável' },
] as const;

/** Confere a data na tela (o banco confere de novo). Ex.: "amanhã" → "A data … não pode ser futura." */
function conferirData(data: string, nome: string): string | undefined {
  if (!data) return `Informe a data ${nome}.`;
  if (data > hojeEmBrasilia()) return `A data ${nome} não pode ser futura.`;
  return undefined;
}

function pedirConfirmacaoCtgric(): void {
  const e = conferirData(formCtgric.value.data, 'da manifestação');
  errosCtgric.value = e ? { data: e } : {};
  if (e) return;
  vistoNoDialogo = ultimoEventoDar(situacao.value);
  confirmandoCtgric.value = true;
}

/**
 * Ao falhar (ex.: outra pessoa já registrou e a etapa mudou), a tela mostra a frase do banco e
 * RELÊ a situação, para não ficar mostrando um formulário velho.
 */
async function gravarEAvisar(acao: () => Promise<void>, sucesso: string, fecharDialogo: () => void): Promise<boolean> {
  try {
    await acao();
  } catch (e) {
    // Fecha o diálogo ANTES de reler: durante a releitura o botão "Confirmar" voltaria a ficar ativo.
    fecharDialogo();
    avisarErro(e);
    await darStore.carregar();
    await focarCartaAtual();
    return false;
  }
  mostrar({ tom: 'sucesso', mensagem: sucesso });
  fecharDialogo();
  await focarCartaAtual();
  return true;
}

/**
 * A releitura desmonta as cartas, inclusive o botão que abriu o diálogo, e o foco do teclado se
 * perderia no começo da página (WCAG 2.4.3). Levamos o foco ao título da carta do passo atual.
 * Ex.: registrada a manifestação favorável, a etapa é "no CIG" → título da carta do CIG.
 */
const telaDoRito = ref<HTMLElement | null>(null);
async function focarCartaAtual(): Promise<void> {
  await nextTick(); // o diálogo termina de fechar e a carta nova aparece
  const carta = etapa.value === 'no_cig' || etapa.value === 'aprovada_cig' ? 'titulo-cig' : 'titulo-ctgric';
  // Sem carta (a releitura falhou ou já não há minuta), o foco fica na própria tela.
  (document.getElementById(carta) ?? telaDoRito.value)?.focus();
}

async function confirmarCtgric(): Promise<void> {
  if (darStore.gravando) return; // duplo clique: só a primeira passa
  const f = formCtgric.value;
  const ok = await gravarEAvisar(
    () => darStore.registrarManifestacaoCtgric({ resultado: f.resultado, data: f.data, observacao: f.observacao.trim() || undefined, ultimoEvento: vistoNoDialogo }),
    'Manifestação do CTGRIC registrada.',
    () => { confirmandoCtgric.value = false; },
  );
  confirmandoCtgric.value = false;
  if (ok) formCtgric.value = { resultado: 'favoravel', data: '', observacao: '' };
}

// Ressalvas incorporadas → encaminhar ao CIG
const dataCig = ref('');
const erroDataCig = ref<string | undefined>();
async function encaminharAoCig(): Promise<void> {
  if (darStore.gravando) return;
  erroDataCig.value = conferirData(dataCig.value, 'do encaminhamento ao CIG');
  if (erroDataCig.value) return;
  const ok = await gravarEAvisar(() => darStore.encaminharCig(dataCig.value, ultimoEventoDar(situacao.value)), 'Minuta encaminhada ao CIG.', () => {});
  if (ok) dataCig.value = '';
}

// ---------------------------------------------------------------------------
// CARTA 2 — DELIBERAÇÃO DO CIG
// ---------------------------------------------------------------------------
const chipCig = computed<ChipCarta | null>(() => {
  if (!situacaoConhecida.value) return null;
  const s = situacao.value;
  if (s?.etapa === 'no_cig') return { tom: 'info', icone: 'fa-solid fa-hourglass-half', texto: 'Aguardando a deliberação' };
  if (s && ['aprovada_cig', 'publicada'].includes(s.etapa)) {
    return { tom: 'sucesso', icone: 'fa-solid fa-circle-check', texto: `Aprovada em ${dataBr(s.dataDeliberacaoCig)}` };
  }
  if (s?.etapa === 'minuta' && s.dataReprovacaoCig) {
    return { tom: 'perigo', icone: 'fa-solid fa-circle-xmark', texto: `Reprovada em ${dataBr(s.dataReprovacaoCig)}` };
  }
  if (s?.etapa === 'ressalvas') return { tom: 'neutro', icone: 'fa-regular fa-clock', texto: 'Aguardando o encaminhamento' };
  return { tom: 'neutro', icone: 'fa-regular fa-clock', texto: 'Aguardando o CTGRIC' };
});

const podeRegistrarCig = computed(() => authStore.isCgov && etapa.value === 'no_cig' && situacaoConhecida.value);
const cartaCigTravada = computed(() => etapa.value !== 'no_cig');
/** A carta do CIG só parece "travada" (esmaecida) antes da deliberação; aprovada, ela fica normal. */
const cigAprovado = computed(() => etapa.value === 'aprovada_cig' || etapa.value === 'publicada');

const formCig = ref<{ resultado: ResultadoCigDar; data: string; observacao: string }>({ resultado: 'aprovada', data: '', observacao: '' });
const errosCig = ref<{ data?: string }>({});
const confirmandoCig = ref(false);

const OPCOES_CIG = [
  { valor: 'aprovada', rotulo: 'Aprovada' },
  { valor: 'reprovada', rotulo: 'Reprovada' },
] as const;

function pedirConfirmacaoCig(): void {
  const e = conferirData(formCig.value.data, 'da deliberação');
  errosCig.value = e ? { data: e } : {};
  if (e) return;
  vistoNoDialogo = ultimoEventoDar(situacao.value);
  confirmandoCig.value = true;
}

async function confirmarCig(): Promise<void> {
  if (darStore.gravando) return;
  const f = formCig.value;
  const reprovou = f.resultado === 'reprovada';
  const ok = await gravarEAvisar(
    () => darStore.registrarDeliberacaoCig({ resultado: f.resultado, data: f.data, observacao: f.observacao.trim() || undefined, ultimoEvento: vistoNoDialogo }),
    reprovou ? 'Reprovação do CIG registrada. A minuta voltou à etapa 1.' : 'Deliberação do CIG registrada.',
    () => { confirmandoCig.value = false; },
  );
  confirmandoCig.value = false;
  if (ok) formCig.value = { resultado: 'aprovada', data: '', observacao: '' };
}

// ---------------------------------------------------------------------------
// HISTÓRICO DO RITO (só leitura; os eventos de portaria ficam na P-10)
// ---------------------------------------------------------------------------
const ETAPA_DO_EVENTO: Partial<Record<EventoRitoDar['tipo'], string>> = {
  encaminhada_ctgric: 'Minuta encaminhada ao CTGRIC',
  manifestacao_ctgric: 'Manifestação do CTGRIC',
  encaminhada_cig: 'Minuta encaminhada ao CIG',
  deliberacao_cig: 'Deliberação do CIG',
};
const historico = computed(() =>
  (situacao.value?.eventos ?? [])
    .filter((e) => e.tipo in ETAPA_DO_EVENTO)
    .map((e) => ({
      id: e.id,
      data: dataBr(e.dataEvento),
      etapa: ETAPA_DO_EVENTO[e.tipo]!,
      resultado: e.resultado
        ? primeiraMaiuscula({ ...ROTULO_CTGRIC, ...ROTULO_CIG }[e.resultado] ?? e.resultado)
        : '—',
      observacao: e.observacao || '—',
    })),
);
</script>

<template>
  <div ref="telaDoRito" class="rito" tabindex="-1">
    <BrMessage state="info" titulo="Esta tela só registra o que foi decidido">
      O apetite vigente não muda aqui. Ele só muda quando a portaria do Presidente for registrada em Publicação (DAR e Plano).
    </BrMessage>

    <EstadoCarregamento :estado="estadoBloco" :erro="riscosStore.erro" formato="tabela" @tentar-de-novo="riscosStore.tentarDeNovo()">
      <BrMessage v-if="darStore.erro" state="danger" titulo="Não foi possível ler o rito da DAR">
        {{ darStore.erro.message }}
        <BrButton variant="secondary" icon="fa-solid fa-rotate" :disabled="darStore.carregando" @click="darStore.carregar()">
          Tentar de novo
        </BrButton>
      </BrMessage>

      <p v-if="!authStore.isCgov" class="aviso-perfil" role="note">
        <i class="fa-solid fa-lock" aria-hidden="true"></i>
        Só a CGOV registra a manifestação do CTGRIC e a deliberação do CIG.
      </p>

      <p v-if="darStore.carregando && !situacao" class="texto-apoio" role="status">Lendo a situação do rito…</p>

      <!-- Sem minuta em andamento -->
      <section v-if="semMinutaEmAndamento" class="cartao" aria-label="Sem minuta em andamento">
        <EmptyState
          titulo="Não há minuta em andamento"
          descricao="A minuta da DAR nasce na aba Proposta e rito, em Apetite (DAR)."
        />
        <RouterLink to="/dar" class="link-acao">
          Ir para Apetite (DAR) <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
        </RouterLink>
      </section>

      <template v-else-if="situacaoConhecida && situacao">
        <BrStep :passos="passos" :passo-ativo="passoAtivo" rotulo="Etapas do rito da DAR" somente-leitura />

        <AvisoReprovacaoCig
          v-if="reprovadaAgora"
          :minuta-numero="situacao.minutaNumero"
          :data="situacao.dataReprovacaoCig!"
          :observacao="situacao.observacaoReprovacaoCig"
        />

        <!-- ============================================================ -->
        <!-- CARTA 1 — MANIFESTAÇÃO DO CTGRIC                               -->
        <!-- ============================================================ -->
        <section class="cartao" :class="{ 'cartao--travado': !podeRegistrarCtgric && !podeEncaminharCig }" aria-labelledby="titulo-ctgric">
          <div class="cartao__cabecalho">
            <h2 id="titulo-ctgric" class="cartao__titulo" tabindex="-1">1. Manifestação do CTGRIC</h2>
            <Chip v-if="chipCtgric" :tom="chipCtgric.tom" :icone="chipCtgric.icone">{{ chipCtgric.texto }}</Chip>
          </div>

          <p class="texto-apoio">
            Minuta nº {{ situacao.minutaNumero }}
            <template v-if="situacao.dataEncaminhadaCtgric">encaminhada em {{ dataBr(situacao.dataEncaminhadaCtgric) }} ·</template>
            <RouterLink to="/dar" class="link-acao">ver a minuta em Apetite (DAR)</RouterLink>
          </p>

          <!-- Registrar a manifestação (etapa no_ctgric) -->
          <form v-if="podeRegistrarCtgric" class="formulario" novalidate @submit.prevent="pedirConfirmacaoCtgric">
            <div class="campo-largo">
              <SegmentedControl v-model="formCtgric.resultado" rotulo="Resultado da manifestação do CTGRIC" :opcoes="[...OPCOES_CTGRIC]" />
            </div>
            <FormField rotulo="Data da manifestação" obrigatorio :erro="errosCtgric.data" v-slot="{ attrs }">
              <input v-bind="attrs" v-model="formCtgric.data" type="date" :max="hojeEmBrasilia()" />
            </FormField>
            <FormField rotulo="Observação (opcional)" v-slot="{ attrs }">
              <textarea v-bind="attrs" v-model="formCtgric.observacao" rows="2"></textarea>
            </FormField>
            <div class="acoes acoes--fim">
              <BrButton variant="primary" type="submit" :disabled="darStore.gravando">Registrar manifestação</BrButton>
            </div>
          </form>

          <!-- Com ressalvas: a CGOV incorpora e encaminha ao CIG -->
          <template v-if="etapa === 'ressalvas'">
            <p v-if="situacao.dataManifestacaoCtgric" class="texto-apoio">
              Manifestação em {{ dataBr(situacao.dataManifestacaoCtgric) }}.
            </p>
            <BrMessage v-if="situacao.dentroPrazo === false" state="warning" titulo="Prazo passou">
              Os 10 dias úteis para incorporar as ressalvas já passaram. A CGOV ainda pode encaminhar a minuta ao CIG.
            </BrMessage>
            <template v-if="podeEncaminharCig">
              <RouterLink to="/dar" class="link-acao">
                Editar a minuta em Apetite (DAR) <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
              </RouterLink>
              <form class="formulario" novalidate @submit.prevent="encaminharAoCig">
                <FormField rotulo="Data do encaminhamento ao CIG" obrigatorio :erro="erroDataCig" v-slot="{ attrs }">
                  <input v-bind="attrs" v-model="dataCig" type="date" :max="hojeEmBrasilia()" />
                </FormField>
                <div class="acoes acoes--fim">
                  <BrButton variant="primary" type="submit" :disabled="darStore.gravando">Encaminhar ao CIG</BrButton>
                </div>
              </form>
            </template>
          </template>

          <!-- Sem minuta no CTGRIC (a CGOV ainda monta a minuta) -->
          <p v-if="etapa === 'minuta'" class="texto-apoio">
            A minuta ainda está com a CGOV.
            <RouterLink to="/dar" class="link-acao">Encaminhar ao CTGRIC em Apetite (DAR)</RouterLink>
          </p>
        </section>

        <!-- ============================================================ -->
        <!-- CARTA 2 — DELIBERAÇÃO DO CIG                                   -->
        <!-- ============================================================ -->
        <section class="cartao" :class="{ 'cartao--travado': cartaCigTravada && !cigAprovado }" aria-labelledby="titulo-cig">
          <div class="cartao__cabecalho">
            <h2 id="titulo-cig" class="cartao__titulo" tabindex="-1">2. Deliberação do CIG</h2>
            <Chip v-if="chipCig" :tom="chipCig.tom" :icone="chipCig.icone">{{ chipCig.texto }}</Chip>
          </div>

          <form v-if="podeRegistrarCig" class="formulario" novalidate @submit.prevent="pedirConfirmacaoCig">
            <div class="campo-largo">
              <SegmentedControl v-model="formCig.resultado" rotulo="Resultado da deliberação do CIG" :opcoes="[...OPCOES_CIG]" />
            </div>
            <FormField rotulo="Data da deliberação" obrigatorio :erro="errosCig.data" v-slot="{ attrs }">
              <input v-bind="attrs" v-model="formCig.data" type="date" :max="hojeEmBrasilia()" />
            </FormField>
            <FormField rotulo="Observação (opcional)" ajuda="Recomendada se o CIG reprovar: é o texto que a CGOV verá ao ajustar a minuta." v-slot="{ attrs }">
              <textarea v-bind="attrs" v-model="formCig.observacao" rows="2"></textarea>
            </FormField>
            <div class="acoes acoes--fim">
              <BrButton variant="primary" type="submit" :disabled="darStore.gravando">Registrar deliberação</BrButton>
            </div>
          </form>

          <BrMessage v-if="etapa === 'aprovada_cig'" state="success" titulo="Aprovada pelo CIG">
            O próximo passo é a portaria do Presidente.
            <RouterLink to="/plano/publicacao" class="link-acao">Registrar portaria em Publicação (DAR e Plano)</RouterLink>
          </BrMessage>

        </section>

        <!-- ============================================================ -->
        <!-- CARTA 3 — PLANO DE GESTÃO DE RISCOS (travada até a P-04)        -->
        <!-- ============================================================ -->
        <section class="cartao cartao--travado" aria-labelledby="titulo-plano">
          <div class="cartao__cabecalho">
            <h2 id="titulo-plano" class="cartao__titulo">3. Plano de Gestão de Riscos</h2>
            <Chip tom="neutro" icone="fa-solid fa-lock">Depende da P-04</Chip>
          </div>
          <p class="texto-apoio">
            O rito do Plano de Gestão de Riscos entra aqui quando a tela do Plano (P-04) existir.
          </p>
        </section>

        <!-- ============================================================ -->
        <!-- HISTÓRICO (imutável)                                           -->
        <!-- ============================================================ -->
        <section class="cartao" aria-labelledby="titulo-historico">
          <h2 id="titulo-historico" class="cartao__titulo">Histórico do rito</h2>
          <p class="texto-apoio">Imutável: o que foi registrado não pode ser editado nem apagado.</p>
          <p v-if="!historico.length" class="texto-apoio">Nada registrado ainda nesta minuta.</p>
          <div v-else class="tabela-rolavel">
            <table class="tabela">
              <caption class="radar-so-leitor">Histórico do rito da minuta nº {{ situacao.minutaNumero }}</caption>
              <thead>
                <tr><th scope="col">Data</th><th scope="col">Etapa</th><th scope="col">Resultado</th><th scope="col">Observação</th></tr>
              </thead>
              <tbody>
                <tr v-for="h in historico" :key="h.id">
                  <td>{{ h.data }}</td><td>{{ h.etapa }}</td><td>{{ h.resultado }}</td><td>{{ h.observacao }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
    </EstadoCarregamento>

    <!-- CONFIRMAR A MANIFESTAÇÃO DO CTGRIC -->
    <Dialog :aberto="confirmandoCtgric" titulo="Confirmar a manifestação do CTGRIC" @fechar="confirmandoCtgric = false">
      <p>Confira os dados:</p>
      <ul class="conferencia">
        <li>Resultado: <strong>{{ primeiraMaiuscula(ROTULO_CTGRIC[formCtgric.resultado]) }}</strong></li>
        <li>Data da manifestação: <strong>{{ dataBr(formCtgric.data) }}</strong></li>
        <li v-if="formCtgric.observacao.trim()">Observação: <strong>{{ formCtgric.observacao.trim() }}</strong></li>
      </ul>
      <BrMessage v-if="formCtgric.resultado === 'com_ressalvas'" state="warning">
        A minuta volta à CGOV, que tem 10 dias úteis para incorporar as ressalvas. O apetite vigente não muda.
      </BrMessage>
      <BrMessage v-else state="warning">
        A minuta segue para o CIG. Mesmo com manifestação desfavorável, ela segue para o CIG: não é arquivada. O apetite vigente não muda.
      </BrMessage>
      <template #acoes>
        <BrButton variant="secondary" @click="confirmandoCtgric = false">Cancelar</BrButton>
        <BrButton variant="primary" :disabled="darStore.gravando" @click="confirmarCtgric">Confirmar</BrButton>
      </template>
    </Dialog>

    <!-- CONFIRMAR A DELIBERAÇÃO DO CIG (alerta se for reprovação) -->
    <Dialog
      :aberto="confirmandoCig"
      :titulo="formCig.resultado === 'reprovada' ? 'Confirmar a reprovação do CIG' : 'Confirmar a deliberação do CIG'"
      :tipo="formCig.resultado === 'reprovada' ? 'alerta' : 'padrao'"
      @fechar="confirmandoCig = false"
    >
      <p>Confira os dados:</p>
      <ul class="conferencia">
        <li>Resultado: <strong>{{ primeiraMaiuscula(ROTULO_CIG[formCig.resultado]) }}</strong></li>
        <li>Data da deliberação: <strong>{{ dataBr(formCig.data) }}</strong></li>
        <li v-if="formCig.observacao.trim()">Observação: <strong>{{ formCig.observacao.trim() }}</strong></li>
      </ul>
      <BrMessage v-if="formCig.resultado === 'reprovada'" state="danger">
        A minuta volta à etapa 1, para ajuste em 30 dias (F3.13). O registro não pode ser editado nem apagado. O apetite vigente não muda.
      </BrMessage>
      <BrMessage v-else state="warning">
        A DAR segue para a portaria do Presidente. Registre-a em Publicação (DAR e Plano). O apetite vigente só muda com a portaria.
      </BrMessage>
      <template #acoes>
        <BrButton variant="secondary" @click="confirmandoCig = false">Cancelar</BrButton>
        <BrButton
          :variant="formCig.resultado === 'reprovada' ? 'danger' : 'primary'"
          :disabled="darStore.gravando"
          @click="confirmarCig"
        >Confirmar</BrButton>
      </template>
    </Dialog>
  </div>
</template>

<style scoped>
.rito {
  display: flex;
  flex-direction: column;
  gap: var(--esp-5);
}

.cartao {
  display: flex;
  flex-direction: column;
  gap: var(--esp-3);
  padding: var(--esp-5);
  background: var(--superficie);
  border: 1px solid var(--borda);
  border-radius: var(--raio-lg);
  box-shadow: var(--elevacao-1);
}

.cartao--travado {
  background: var(--superficie-container);
}

.cartao__cabecalho {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--esp-2);
}

.cartao__titulo {
  margin: 0;
  font-size: var(--titulo-sm);
  font-weight: var(--peso-forte);
}

.texto-apoio {
  margin: 0;
  font-size: var(--texto-sm);
  color: var(--texto-secundario);
}

.aviso-perfil {
  display: flex;
  align-items: center;
  gap: var(--esp-2);
  margin: 0;
  padding: var(--esp-2) var(--esp-3);
  background: var(--superficie-container);
  border-radius: var(--raio-md);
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

.conferencia {
  margin: 0;
  padding-left: var(--esp-5);
}

.formulario {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: var(--esp-4);
}

.campo-largo {
  grid-column: 1 / -1;
}

.acoes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--esp-3);
}

.acoes--fim {
  justify-content: flex-end;
  grid-column: 1 / -1;
}

.tabela-rolavel {
  overflow-x: auto;
}

.tabela {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--texto-sm);
}

.tabela th,
.tabela td {
  padding: var(--esp-2) var(--esp-3);
  text-align: left;
  border-bottom: 1px solid var(--borda);
}
</style>
