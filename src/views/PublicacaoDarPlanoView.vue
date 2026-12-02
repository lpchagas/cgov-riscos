<script setup lang="ts">
/**
 * ============================================================================
 * PUBLICAÇÃO DA DAR E DO PLANO (`PublicacaoDarPlanoView.vue`) — P-10, LAC-08
 * ============================================================================
 *
 * EXPLICAÇÃO DIDÁTICA:
 * Pela Política e pela Metodologia (item 4.6.7), o Presidente publica por
 * PORTARIA a DAR e o ato que aprova o Plano de Gestão de Riscos, FORA do RADAR.
 * Esta página é onde a CGOV, como Secretaria-Executiva, REGISTRA o que foi
 * publicado. É esse registro que faz a minuta virar o apetite vigente (RN-060,
 * RF-093): o banco aplica o apetite e reavalia os riscos aprovados.
 *
 * São três blocos:
 *   1. Portaria da DAR: ATIVO. Três situações: "Aguardando o CIG" (campos
 *      travados), "Pronta para registrar" e "Publicada" (com "Retificar" e o
 *      histórico).
 *   2. Ato que aprova o Plano de Gestão de Riscos: TRAVADO até a tela P-04.
 *   3. Divulgação do Plano de Gestão de Riscos: TRAVADO até a tela P-04.
 *
 * Regras que a tela respeita:
 *   - só a CGOV registra e retifica; os demais perfis só leem;
 *   - a data da publicação não é futura nem anterior à deliberação do CIG;
 *   - "Retificar" corrige número, data ou link, com motivo, e NÃO muda o
 *     apetite nem a criticidade (o registro antigo fica no histórico);
 *   - "Crítico" = residual fora do apetite da DAR (nunca o nível Extremo).
 *
 * Exemplo: o CIG aprovou a minuta nº 2 (Operacional: Moderado → Baixo). A CGOV
 * digita "12/2026" e a data do Diário Oficial; a tela mostra "1 risco passa a
 * ser Crítico"; ao confirmar, o RADAR reavalia os riscos aprovados.
 *
 * Desenho aprovado pela CGOV: P-10 (seção `130:1475` da ✏️ Trabalho — Publicação
 * (DAR e Plano)).
 */
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useRiscosStore } from '../stores/riscosStore';
import { useAuthStore } from '../stores/authStore';
import { useDarStore } from '../stores/darStore';
import { useToast } from '../composables/useToast';
import type { EventoRitoDar } from '../services/dados/tipos';
import { ROTULOS_APETITE, resumirImpactoDar, simularImpactoDar, type ImpactoDar } from '../utils/darImpacto';
import { hojeEmBrasilia } from '../utils/diasUteis';
import FormField from '../components/ui/FormField.vue';
import EstadoCarregamento from '../components/ui/EstadoCarregamento.vue';
import Dialog from '../components/ui/Dialog.vue';
import Chip from '../components/ui/Chip.vue';
import BrButton from '../components/govbr/BrButton.vue';
import BrMessage from '../components/govbr/BrMessage.vue';

const riscosStore = useRiscosStore();
const authStore = useAuthStore();
const darStore = useDarStore();
const { mostrar } = useToast();

onMounted(() => void darStore.carregar());

/** 'aaaa-mm-dd' → 'dd/mm/aaaa'. Ex.: '2026-11-27' → '27/11/2026'. */
const dataBr = (d?: string) => (d ? d.split('-').reverse().join('/') : '');
const avisarErro = (e: unknown) => mostrar({ tom: 'perigo', mensagem: (e as Error).message });

const estadoBloco = computed(() =>
  riscosStore.estado === 'erro' ? 'erro' : riscosStore.estado === 'pronto' ? 'pronto' : 'carregando',
);

// ---------------------------------------------------------------------------
// SITUAÇÃO DO BLOCO 1
// ---------------------------------------------------------------------------
const situacao = computed(() => darStore.situacao);
const etapa = computed(() => situacao.value?.etapa ?? null);
/** A minuta do CIG espera a portaria (formulário liberado para a CGOV). */
const prontaParaRegistrar = computed(() => etapa.value === 'aprovada_cig');
/** A última minuta já foi publicada (e não há outra em andamento). */
const publicada = computed(() => etapa.value === 'publicada');

/** A portaria que vale hoje (a da última minuta publicada), se houver. */
const portariaVigente = computed(() => {
  const s = situacao.value;
  return s?.portariaVigenteNumero
    ? { minuta: s.portariaVigenteMinuta, numero: s.portariaVigenteNumero, data: s.portariaVigenteData ?? '', link: s.portariaVigenteLink }
    : null;
});

/**
 * Enquanto a situação não chegou (carregando) ou a leitura falhou, a tela NÃO afirma
 * nada sobre o CIG: sem chip e sem o texto de espera. O erro aparece no alerta do topo.
 */
const situacaoConhecida = computed(() => !darStore.carregando && !darStore.erro);

const chipSituacao = computed(() => {
  if (!situacaoConhecida.value) return null;
  if (prontaParaRegistrar.value) return { tom: 'aviso' as const, icone: 'fa-solid fa-hourglass-half', texto: 'Pronta para registrar' };
  if (publicada.value) return { tom: 'sucesso' as const, icone: 'fa-solid fa-circle-check', texto: 'Publicada' };
  return { tom: 'neutro' as const, icone: 'fa-regular fa-clock', texto: 'Aguardando o CIG' };
});

// ---------------------------------------------------------------------------
// O QUE MUDA SE A MINUTA FOR PUBLICADA (só leitura, antes de registrar)
// ---------------------------------------------------------------------------
interface CategoriaQueMuda {
  categoriaId: number;
  nome: string;
  vigente: keyof typeof ROTULOS_APETITE;
  proposto: keyof typeof ROTULOS_APETITE;
  impacto: ImpactoDar;
}
const riscosAprovados = computed(() => riscosStore.riscos.filter((r) => r.statusFluxo === 'aprovado'));
const categoriasQueMudam = computed<CategoriaQueMuda[]>(() => {
  if (!prontaParaRegistrar.value) return [];
  const propostas = situacao.value?.categorias ?? [];
  return riscosStore.categorias.flatMap((c) => {
    const p = propostas.find((x) => x.categoriaId === c.id);
    if (!p || p.apetiteProposto === c.apetiteDeclarado) return [];
    return [{
      categoriaId: c.id,
      nome: c.nome,
      vigente: c.apetiteDeclarado,
      proposto: p.apetiteProposto,
      // O registro da portaria só reavalia os riscos APROVADOS (gatilho do banco): a prévia
      // olha só eles, senão contaria rascunhos e riscos ainda em validação.
      impacto: simularImpactoDar(riscosAprovados.value, c.id, p.apetiteProposto),
    }];
  });
});
/** Soma do impacto de todas as categorias que mudam. */
const impactoTotal = computed<ImpactoDar>(() => ({
  total: categoriasQueMudam.value.reduce((s, c) => s + c.impacto.total, 0),
  passamACriticos: categoriasQueMudam.value.flatMap((c) => c.impacto.passamACriticos),
  deixamDeSerCriticos: categoriasQueMudam.value.flatMap((c) => c.impacto.deixamDeSerCriticos),
  outrasMudancas: categoriasQueMudam.value.flatMap((c) => c.impacto.outrasMudancas),
}));
/** Frase do efeito. Sem risco aprovado nas categorias que mudam, diz isso (em vez de "categoria sem riscos"). */
const resumoEfeito = computed(() =>
  categoriasQueMudam.value.length && impactoTotal.value.total === 0
    ? 'Nenhum risco aprovado nas categorias que mudam.'
    : resumirImpactoDar(impactoTotal.value),
);
const haRiscosAfetados = computed(
  () => impactoTotal.value.passamACriticos.length + impactoTotal.value.deixamDeSerCriticos.length > 0,
);
const verRiscos = ref(false);

// ---------------------------------------------------------------------------
// REGISTRAR A PORTARIA
// ---------------------------------------------------------------------------
const form = ref({ numero: '', data: '', link: '' });
const erros = ref<{ numero?: string; data?: string; link?: string }>({});
const confirmando = ref(false);

/**
 * Confere os campos na tela (as mesmas regras do banco, que as confere de novo).
 * Ex.: data "amanhã" → "A data da publicação não pode ser futura."
 */
function validarCampos(numero: string, data: string, link: string, minimoCig?: string) {
  const e: { numero?: string; data?: string; link?: string } = {};
  if (!numero.trim()) e.numero = 'Informe o número da portaria.';
  if (!data) e.data = 'Informe a data da publicação.';
  else if (data > hojeEmBrasilia()) e.data = 'A data da publicação não pode ser futura.';
  else if (minimoCig && data < minimoCig) {
    e.data = `A data da publicação não pode ser anterior à deliberação do CIG (${dataBr(minimoCig)}).`;
  }
  if (link.trim() && !/^https?:\/\/[^\s/?#]\S*$/i.test(link.trim())) {
    e.link = 'O link deve começar com http:// ou https:// e trazer o endereço.';
  }
  return e;
}

function pedirConfirmacao(): void {
  erros.value = validarCampos(form.value.numero, form.value.data, form.value.link, situacao.value?.dataDeliberacaoCig);
  if (Object.keys(erros.value).length) return;
  confirmando.value = true;
}

async function confirmarRegistro(): Promise<void> {
  if (darStore.gravando) return;
  try {
    await darStore.registrarPortaria({
      numero: form.value.numero.trim(),
      data: form.value.data,
      link: form.value.link.trim() || undefined,
    });
  } catch (e) {
    confirmando.value = false;
    avisarErro(e);
    return;
  }
  confirmando.value = false;
  form.value = { numero: '', data: '', link: '' };
  mostrar({ tom: 'sucesso', mensagem: 'Portaria registrada. O apetite da minuta passou a valer.' });
}

// ---------------------------------------------------------------------------
// RETIFICAR (só a CGOV, com motivo)
// ---------------------------------------------------------------------------
const retificacao = ref<{
  /** Número da minuta da portaria que a pessoa viu ao abrir o diálogo (a identidade do alvo). */
  minuta: number;
  /** Deliberação do CIG da portaria aberta (só se a tela mostrava a minuta publicada). */
  minimoCig?: string;
  numero: string; data: string; link: string; motivo: string;
  erros: { numero?: string; data?: string; link?: string; motivo?: string }; erroServidor: string;
} | null>(null);

function abrirRetificacao(): void {
  const p = portariaVigente.value;
  if (!p || p.minuta === undefined) return;
  // Guarda a identidade AGORA: se a leitura em andamento trouxer outra portaria vigente,
  // a confirmação ainda manda a minuta que a pessoa viu, e o banco recusa a desatualizada.
  retificacao.value = {
    minuta: p.minuta,
    minimoCig: publicada.value ? situacao.value?.dataDeliberacaoCig : undefined,
    numero: p.numero, data: p.data, link: p.link ?? '', motivo: '', erros: {}, erroServidor: '' };
}

async function confirmarRetificacao(): Promise<void> {
  const r = retificacao.value;
  if (!r || darStore.gravando) return;
  // O mínimo do CIG só existe quando a tela mostrava a minuta publicada; com minuta nova em
  // andamento, o banco confere e a frase dele aparece no diálogo.
  const e: typeof r.erros = validarCampos(r.numero, r.data, r.link, r.minimoCig);
  if (!r.motivo.trim()) e.motivo = 'Informe o motivo da retificação.';
  r.erros = e;
  r.erroServidor = '';
  if (Object.keys(e).length) return;
  try {
    await darStore.retificarPortaria({
      minutaNumero: r.minuta,
      numero: r.numero.trim(),
      data: r.data,
      link: r.link.trim() || undefined,
      motivo: r.motivo.trim(),
    });
  } catch (err) {
    r.erroServidor = (err as Error).message;
    return;
  }
  retificacao.value = null;
  mostrar({ tom: 'sucesso', mensagem: 'Retificação registrada. O apetite e a criticidade não mudaram.' });
}

// ---------------------------------------------------------------------------
// HISTÓRICO (registro e retificações; o histórico do rito é imutável)
// ---------------------------------------------------------------------------
const historico = computed(() => darStore.historicoPortaria);
function textoEvento(e: EventoRitoDar): string {
  if (e.tipo === 'portaria_registrada') return 'Registro da portaria';
  // Mostra a portaria INTEIRA antes e depois, para reconstruir o valor original.
  // Ex.: "Retificação: nº 12/2026, de 27/11/2026 → nº 12/2026-A, de 27/11/2026"
  const dados = (p?: EventoRitoDar['antes']) => (p ? `nº ${p.numero}, de ${dataBr(p.dataPublicacao)}${p.link ? ` (${p.link})` : ''}` : '');
  return `Retificação: ${dados(e.antes)} → ${dados(e.depois)}`;
}
</script>

<template>
  <div class="publicacao">
    <BrMessage state="info">
      O Presidente publica os atos fora do RADAR. A CGOV registra aqui o que foi publicado.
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
        Só a CGOV registra e retifica a publicação.
      </p>

      <!-- ================================================================== -->
      <!-- BLOCO 1 — PORTARIA DA DAR (ativo)                                    -->
      <!-- ================================================================== -->
      <section class="cartao" aria-labelledby="titulo-portaria-dar">
        <div class="cartao__cabecalho">
          <h2 id="titulo-portaria-dar" class="cartao__titulo">1. Portaria da DAR</h2>
          <Chip v-if="chipSituacao" :tom="chipSituacao.tom" :icone="chipSituacao.icone">{{ chipSituacao.texto }}</Chip>
        </div>

        <p v-if="darStore.carregando && !situacao" class="texto-apoio" role="status">Lendo a situação do rito…</p>

        <!-- Aguardando o CIG -->
        <template v-if="situacaoConhecida && !prontaParaRegistrar && !publicada">
          <p class="texto-apoio">
            A portaria só pode ser registrada depois que o CIG aprovar a minuta da DAR.
            <RouterLink to="/dar" class="link-acao">
              Ver o rito em Apetite (DAR) <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
            </RouterLink>
          </p>
        </template>

        <!-- Pronta para registrar -->
        <template v-if="prontaParaRegistrar">
          <p class="texto-apoio">
            Aprovada pelo CIG em {{ dataBr(situacao?.dataDeliberacaoCig) }} ·
            <RouterLink to="/dar" class="link-acao">ver o rito em Apetite (DAR)</RouterLink>
          </p>

          <h3 class="subtitulo">Categorias que mudam</h3>
          <ul v-if="categoriasQueMudam.length" class="mudancas">
            <li v-for="c in categoriasQueMudam" :key="c.categoriaId">
              <strong>{{ c.nome }}</strong>
              {{ ROTULOS_APETITE[c.vigente].rotulo }}
              <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
              <span class="radar-so-leitor">para</span>
              {{ ROTULOS_APETITE[c.proposto].rotulo }}
            </li>
          </ul>
          <p v-else class="texto-apoio">A minuta não muda o apetite de nenhuma categoria.</p>

          <p class="efeito">
            <strong>Efeito ao publicar:</strong> {{ resumoEfeito }}
            <BrButton v-if="haRiscosAfetados" variant="secondary" @click="verRiscos = true">Ver os riscos</BrButton>
          </p>

          <!-- CGOV: formulário -->
          <form v-if="authStore.isCgov" class="formulario" novalidate @submit.prevent="pedirConfirmacao">
            <FormField rotulo="Nº da portaria" obrigatorio :erro="erros.numero" v-slot="{ attrs }">
              <input v-bind="attrs" v-model="form.numero" type="text" autocomplete="off" />
            </FormField>
            <FormField rotulo="Data da publicação" obrigatorio :erro="erros.data" v-slot="{ attrs }">
              <input v-bind="attrs" v-model="form.data" type="date" :max="hojeEmBrasilia()" />
            </FormField>
            <FormField rotulo="Link da publicação (opcional)" ajuda="Endereço no DOU ou no SEI." :erro="erros.link" v-slot="{ attrs }">
              <input v-bind="attrs" v-model="form.link" type="url" autocomplete="off" />
            </FormField>
            <div class="acoes acoes--fim">
              <BrButton variant="primary" type="submit" :disabled="darStore.gravando">Registrar portaria</BrButton>
            </div>
          </form>
        </template>

        <!-- Portaria vigente (Publicada, ou uma minuta nova em andamento) -->
        <template v-if="portariaVigente">
          <p class="portaria">
            <i class="fa-solid fa-scroll" aria-hidden="true"></i>
            Portaria vigente:
            <a v-if="portariaVigente.link" :href="portariaVigente.link" target="_blank" rel="noopener noreferrer">
              nº {{ portariaVigente.numero }}, de {{ dataBr(portariaVigente.data) }}
            </a>
            <strong v-else>nº {{ portariaVigente.numero }}, de {{ dataBr(portariaVigente.data) }}</strong>
          </p>
          <div v-if="authStore.isCgov" class="acoes">
            <BrButton variant="secondary" icon="fa-solid fa-pen" :disabled="darStore.gravando" @click="abrirRetificacao">
              Retificar
            </BrButton>
          </div>
        </template>

        <!-- Histórico: só quando a última minuta é a publicada -->
        <template v-if="historico.length">
          <h3 class="subtitulo">Histórico</h3>
          <ol class="historico" aria-label="Histórico da portaria">
            <li v-for="e in historico" :key="e.id">
              <strong>{{ textoEvento(e) }}</strong>
              <span class="texto-apoio">
                {{ dataBr(e.dataEvento) }} · CGOV<template v-if="e.motivo"> · Motivo: {{ e.motivo }}</template>
              </span>
            </li>
          </ol>
        </template>
      </section>

      <!-- ================================================================== -->
      <!-- BLOCO 2 — ATO QUE APROVA O PLANO (travado até a P-04)                -->
      <!-- ================================================================== -->
      <section class="cartao cartao--travado" aria-labelledby="titulo-plano-ato">
        <div class="cartao__cabecalho">
          <h2 id="titulo-plano-ato" class="cartao__titulo">2. Ato que aprova o Plano de Gestão de Riscos</h2>
          <Chip tom="neutro" icone="fa-solid fa-lock">Depende da P-04</Chip>
        </div>
        <BrMessage state="info">Depende da tela do Plano de Gestão de Riscos (P-04).</BrMessage>
        <p class="texto-apoio">Falta o modelo de portaria do Plano no Anexo III (alerta F5-08b).</p>
        <div class="formulario">
          <FormField rotulo="Nº do ato" v-slot="{ attrs }"><input v-bind="attrs" type="text" disabled /></FormField>
          <FormField rotulo="Data da publicação" v-slot="{ attrs }"><input v-bind="attrs" type="date" disabled /></FormField>
          <FormField rotulo="Link da publicação" v-slot="{ attrs }"><input v-bind="attrs" type="url" disabled /></FormField>
        </div>
      </section>

      <!-- ================================================================== -->
      <!-- BLOCO 3 — DIVULGAÇÃO DO PLANO (travado até a P-04)                   -->
      <!-- ================================================================== -->
      <section class="cartao cartao--travado" aria-labelledby="titulo-plano-divulgacao">
        <div class="cartao__cabecalho">
          <h2 id="titulo-plano-divulgacao" class="cartao__titulo">3. Divulgação do Plano de Gestão de Riscos</h2>
          <Chip tom="neutro" icone="fa-solid fa-lock">Depende da P-04</Chip>
        </div>
        <BrMessage state="info">Depende da tela do Plano de Gestão de Riscos (P-04).</BrMessage>
        <p class="texto-apoio">
          Intranet e transparência ativa, cada uma com data e link, em até 10 dias úteis contados do ato do Plano.
          As informações com restrição de acesso da Lei nº 12.527/2011 não são divulgadas.
        </p>
        <div class="formulario">
          <FormField rotulo="Data na intranet" v-slot="{ attrs }"><input v-bind="attrs" type="date" disabled /></FormField>
          <FormField rotulo="Link na intranet" v-slot="{ attrs }"><input v-bind="attrs" type="url" disabled /></FormField>
          <FormField rotulo="Data na transparência ativa" v-slot="{ attrs }"><input v-bind="attrs" type="date" disabled /></FormField>
          <FormField rotulo="Link na transparência ativa" v-slot="{ attrs }"><input v-bind="attrs" type="url" disabled /></FormField>
        </div>
      </section>
    </EstadoCarregamento>

    <!-- RISCOS AFETADOS ("Ver") -->
    <Dialog :aberto="verRiscos" titulo="Riscos afetados pela portaria" @fechar="verRiscos = false">
      <ul class="lista-riscos">
        <li v-for="m in impactoTotal.passamACriticos" :key="m.risco.id">
          <i class="fa-solid fa-triangle-exclamation sobe" aria-hidden="true"></i>
          <span class="codigo">{{ m.risco.codigoRadar }}</span> passaria a ser Crítico
          <span class="texto-apoio">(residual {{ m.risco.classificacaoResidual }})</span>
        </li>
        <li v-for="m in impactoTotal.deixamDeSerCriticos" :key="m.risco.id">
          <i class="fa-solid fa-circle-check desce" aria-hidden="true"></i>
          <span class="codigo">{{ m.risco.codigoRadar }}</span> deixaria de ser Crítico
          <span class="texto-apoio">(residual {{ m.risco.classificacaoResidual }})</span>
        </li>
      </ul>
      <template #acoes>
        <BrButton variant="primary" @click="verRiscos = false">Fechar</BrButton>
      </template>
    </Dialog>

    <!-- CONFIRMAR O REGISTRO -->
    <Dialog :aberto="confirmando" titulo="Confirmar o registro da portaria?" @fechar="confirmando = false">
      <p>Confira os dados:</p>
      <ul class="conferencia">
        <li>Nº da portaria: <strong>{{ form.numero.trim() }}</strong></li>
        <li>Data da publicação: <strong>{{ dataBr(form.data) }}</strong></li>
        <li v-if="form.link.trim()">Link: <strong>{{ form.link.trim() }}</strong></li>
      </ul>
      <BrMessage state="warning">
        A partir do registro, o apetite da minuta passa a valer no cálculo. Os riscos aprovados das categorias que
        mudaram são reavaliados, e os que passarem a ser críticos voltam à homologação.
      </BrMessage>
      <template #acoes>
        <BrButton variant="secondary" @click="confirmando = false">Cancelar</BrButton>
        <BrButton variant="primary" :disabled="darStore.gravando" @click="confirmarRegistro">Confirmar registro</BrButton>
      </template>
    </Dialog>

    <!-- RETIFICAR -->
    <Dialog :aberto="retificacao !== null" titulo="Retificar o registro da portaria" @fechar="retificacao = null">
      <template v-if="retificacao">
        <BrMessage state="info">A retificação corrige o registro. O apetite e a criticidade não mudam.</BrMessage>
        <BrMessage v-if="retificacao.erroServidor" state="danger">{{ retificacao.erroServidor }}</BrMessage>
        <FormField rotulo="Nº da portaria" obrigatorio :erro="retificacao.erros.numero" v-slot="{ attrs }">
          <input v-bind="attrs" v-model="retificacao.numero" type="text" autocomplete="off" />
        </FormField>
        <FormField rotulo="Data da publicação" obrigatorio :erro="retificacao.erros.data" v-slot="{ attrs }">
          <input v-bind="attrs" v-model="retificacao.data" type="date" :max="hojeEmBrasilia()" />
        </FormField>
        <FormField rotulo="Link da publicação (opcional)" :erro="retificacao.erros.link" v-slot="{ attrs }">
          <input v-bind="attrs" v-model="retificacao.link" type="url" autocomplete="off" />
        </FormField>
        <FormField rotulo="Motivo da retificação" obrigatorio :erro="retificacao.erros.motivo" v-slot="{ attrs }">
          <textarea v-bind="attrs" v-model="retificacao.motivo" rows="3"></textarea>
        </FormField>
      </template>
      <template #acoes>
        <BrButton variant="secondary" @click="retificacao = null">Cancelar</BrButton>
        <BrButton variant="primary" :disabled="darStore.gravando" @click="confirmarRetificacao">Salvar retificação</BrButton>
      </template>
    </Dialog>
  </div>
</template>

<style scoped>
.publicacao {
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

.subtitulo {
  margin: var(--esp-2) 0 0;
  font-size: var(--texto-md, 1rem);
  font-weight: var(--peso-semi);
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

.mudancas,
.historico,
.conferencia,
.lista-riscos {
  margin: 0;
  padding-left: var(--esp-5);
}

.historico {
  list-style: none;
  padding-left: 0;
}

.historico li {
  display: flex;
  flex-direction: column;
  padding: var(--esp-2) 0;
  border-bottom: 1px solid var(--borda);
}

.efeito {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--esp-3);
  margin: 0;
}

.formulario {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: var(--esp-4);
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

.codigo {
  font-family: var(--fonte-mono);
  font-size: 0.8125rem;
  font-weight: var(--peso-semi);
  white-space: nowrap;
}

.sobe { color: var(--cor-perigo); }
.desce { color: var(--cor-sucesso); }

.portaria {
  margin: 0;
}
</style>
