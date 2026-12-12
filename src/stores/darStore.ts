/**
 * ============================================================================
 * STORE DO RITO DA DAR (`src/stores/darStore.ts`) — LAC-08
 * ============================================================================
 *
 * EXPLICAÇÃO DIDÁTICA:
 * Pela Política e pela Metodologia, o apetite da DAR só vale depois da
 * PORTARIA do Presidente. Antes dela vêm a minuta (CGOV), a manifestação do
 * CTGRIC e a deliberação do CIG. Esta store guarda a "situação do rito"
 * (qual minuta, em que etapa, com que datas) para a tela Apetite (DAR), a
 * P-01, e para a página de Publicação, a P-10.
 *
 * Três cuidados:
 *  1. `gravando` fica `true` durante cada ação: a tela desabilita o botão, e
 *     um clique duplo não grava duas vezes (o banco também recusa o 2º).
 *  2. Depois de gravar, a store relê a situação (a etapa e as datas mudaram).
 *  3. Depois da PORTARIA, a store relê também os riscos: o apetite mudou e o
 *     banco recalculou a criticidade. A retificação NÃO muda o apetite, então
 *     só relê a situação.
 *
 * Exemplo (na P-10):
 *   const dar = useDarStore();
 *   await dar.carregar();
 *   await dar.registrarPortaria({ numero: '12/2026', data: '2026-11-27' });
 *   // dar.situacao.etapa === 'publicada'; os riscos já vêm com a criticidade nova.
 * ============================================================================
 */
import { defineStore } from 'pinia';
import { ref } from 'vue';
import type {
  CategoriaMinutaDar,
  EventoRitoDar,
  NovaPortariaDar,
  ResultadoCigDar,
  ResultadoCtgricDar,
  SituacaoDar,
} from '../services/dados/tipos';
import { ErroRadar, traduzirErroBanco } from '../services/dados/errosBanco';
import { useRiscosStore } from './riscosStore';

export const useDarStore = defineStore('dar', () => {
  const situacao = ref<SituacaoDar | null>(null);
  /** Registros e retificações de portaria de TODAS as minutas (a P-10 mostra o histórico mesmo com minuta nova aberta). */
  const historicoPortaria = ref<EventoRitoDar[]>([]);
  const carregando = ref(false);
  const gravando = ref(false);
  const erro = ref<ErroRadar | null>(null);

  /** A mesma fonte da riscosStore (demonstração ou Supabase). */
  const fonte = () => useRiscosStore().fonteDeDados();

  /**
   * "Geração" dos dados (mesma ideia da riscosStore): `limpar()` a avança, e uma
   * leitura que termina depois disso é descartada (a próxima pessoa não vê a
   * situação lida para quem saiu).
   */
  let geracao = 0;

  /** Lê a situação do rito. Nunca lança: a falha fica em `erro`. */
  async function carregar(): Promise<void> {
    const minha = ++geracao;
    carregando.value = true;
    erro.value = null;
    try {
      const [lida, historico] = await Promise.all([fonte().lerSituacaoDar(), fonte().lerHistoricoPortariaDar()]);
      if (minha === geracao) {
        situacao.value = lida;
        historicoPortaria.value = historico;
      }
    } catch (e) {
      if (minha === geracao) erro.value = traduzirErroBanco(e);
    } finally {
      if (minha === geracao) carregando.value = false;
    }
  }

  /**
   * Roda uma gravação com `gravando` travado. Se a fonte recusar, relança o
   * `ErroRadar` (a tela mostra a frase) e nada mais muda. Se gravou, relê.
   * Ex.: gravar(() => fonte().encaminharMinutaDarCtgric('2026-11-27'))
   */
  async function gravar(acao: () => Promise<void>, relerRiscos = false): Promise<void> {
    // `gravando` só desliga DEPOIS das releituras: com uma leitura lenta, o botão continua
    // travado e um segundo clique não reenvia a operação (que o banco recusaria).
    gravando.value = true;
    try {
      try {
        await acao();
      } catch (e) {
        throw traduzirErroBanco(e);
      }
      await carregar();
      if (relerRiscos) await useRiscosStore().carregar();
    } finally {
      gravando.value = false;
    }
  }

  /** Cria ou atualiza a minuta (só nas etapas "minuta" e "ressalvas"). */
  function salvarMinuta(categorias: CategoriaMinutaDar[]): Promise<void> {
    return gravar(() => fonte().salvarMinutaDar(categorias));
  }

  /** "minuta" → "no CTGRIC". `data` = 'aaaa-mm-dd'. */
  function encaminharCtgric(data: string): Promise<void> {
    return gravar(() => fonte().encaminharMinutaDarCtgric(data));
  }

  /**
   * P-05: registra a manifestação do CTGRIC. Favorável ou desfavorável → "no CIG"; com ressalvas →
   * "ressalvas". Não relê os riscos: o apetite vigente só muda com a portaria.
   */
  function registrarManifestacaoCtgric(p: { resultado: ResultadoCtgricDar; data: string; observacao?: string; ultimoEvento: number }): Promise<void> {
    return gravar(() => fonte().registrarManifestacaoCtgricDar(p));
  }

  /** P-05: "ressalvas" → "no CIG" (a CGOV já incorporou as ressalvas). `data` = 'aaaa-mm-dd'. */
  function encaminharCig(data: string, ultimoEvento: number): Promise<void> {
    return gravar(() => fonte().encaminharMinutaDarCig(data, ultimoEvento));
  }

  /** P-05: registra a deliberação do CIG. Aprovada → "aprovada pelo CIG"; reprovada → volta a "minuta". */
  function registrarDeliberacaoCig(p: { resultado: ResultadoCigDar; data: string; observacao?: string; ultimoEvento: number }): Promise<void> {
    return gravar(() => fonte().registrarDeliberacaoCigDar(p));
  }

  /** "aprovada pelo CIG" → "publicada": o apetite passa a valer (relê os riscos). */
  function registrarPortaria(p: NovaPortariaDar): Promise<void> {
    return gravar(() => fonte().registrarPortariaDar(p), true);
  }

  /** Corrige a última portaria, com motivo. O apetite e a criticidade não mudam. */
  function retificarPortaria(p: NovaPortariaDar & { motivo: string; minutaNumero: number }): Promise<void> {
    return gravar(() => fonte().retificarPortariaDar(p));
  }

  /** Esvazia tudo (ao sair). Uma leitura ainda em andamento será descartada. */
  function limpar(): void {
    geracao++;
    situacao.value = null;
    historicoPortaria.value = [];
    carregando.value = false;
    gravando.value = false;
    erro.value = null;
  }

  return {
    situacao,
    historicoPortaria,
    carregando,
    gravando,
    erro,
    carregar,
    salvarMinuta,
    encaminharCtgric,
    registrarManifestacaoCtgric,
    encaminharCig,
    registrarDeliberacaoCig,
    registrarPortaria,
    retificarPortaria,
    limpar,
  };
});
