/**
 * ============================================================================
 * FONTE DE DEMONSTRAÇÃO (`src/services/dados/fonteDemonstracao.ts`)
 * ============================================================================
 *
 * EXPLICAÇÃO DIDÁTICA (PARA INICIANTES EM PROGRAMAÇÃO):
 * Quando o RADAR roda SEM banco (sem `.env`), os dados ficam na memória do
 * navegador. Esta fonte faz o papel do banco nesse modo:
 *   - parte da semente do Anexo II (`dadosSementeAnexoII.ts`);
 *   - calcula o risco pela `calculadoraRiscoRadar.ts` (Quadros 6, 7 e 8 e DAR);
 *   - simula o fluxo de aprovação ("Aprovação em 1 Clique");
 *   - recalcula a criticidade quando a CGOV muda a DAR.
 *
 * Ela implementa a MESMA interface `FonteDados` da fonte Supabase, então a
 * store não precisa saber em qual modo está.
 *
 * Três cuidados importantes:
 *   1. Cada `criarFonteDemonstracao()` tem a SUA cópia dos dados (dois testes,
 *      ou duas abas de teste, nunca se misturam).
 *   2. Tudo o que sai daqui é CÓPIA: se a tela mexer no objeto recebido, a
 *      fonte não muda. Só as funções de gravação mudam os dados.
 *   3. As recusas usam as MESMAS frases do banco: passamos um texto
 *      "RADAR: ..." igual ao das migrações por `traduzirErroBanco`.
 *
 * Estados especiais (para ver as telas de carregamento e de erro sem banco):
 *   'carregando' -> carregarCarteira() nunca termina;
 *   'erro'       -> carregarCarteira() falha como se a rede tivesse caído.
 *
 * Exemplo:
 *   const fonte = criarFonteDemonstracao();
 *   const { id } = await fonte.salvarFicha({ objetoId: 'obj-anexo-ii', probabilidade: 1, impacto: 5 });
 *   await fonte.enviar(id);   // rascunho -> em_validacao_cg
 */
import type {
  AcoesFluxo,
  ApetiteDeclarado,
  CategoriaRisco,
  FichaRisco,
  HistoricoFluxoItem,
  IndicadorKri,
  NivelEficaciaControle,
  NivelImpacto,
  NivelProbabilidade,
  ObjetoContexto,
  StatusFluxoRisco,
  UnidadeOrganizacional,
} from '../../types/radar.types';
import {
  ALERTAS_KRI_SEMENTE,
  COMUNICACOES_SEMENTE,
  CATEGORIAS_QUADRO_2_SEMENTE,
  OBJETOS_CONTEXTO_SEMENTE,
  RISCOS_SEMENTE_ANEXO_II,
  UNIDADES_SEMENTE,
} from '../dadosSementeAnexoII';
import { calcularRiscoCompletoRadar, gerarSintaxePadraoRisco } from '../../utils/calculadoraRiscoRadar';
import { verificarTravaRiscoCritico, type MotivoTrava, type ResultadoTrava } from '../../utils/travaRiscoCritico';
import { diasUteisEntre, hojeEmBrasilia, subtrairDiasUteis } from '../../utils/diasUteis';
import { converterLimiteTexto, numeroDaLeitura, passaDoLimite } from '../../utils/limiteAlerta';
import { montarAlertaKri, type AlertaKriBase } from '../../utils/situacaoKri';
import { capacidades, PAPEIS } from '../../utils/acessoPorPerfil';
import { CHAVE_PERFIL_DEMO, PERFIS_DEMO_ICMBIO, type PerfilUsuarioDemo } from '../../stores/authStore';
import { ErroRadar, MENSAGEM_REDE, traduzirErroBanco } from './errosBanco';
import type {
  Carteira,
  CategoriaMinutaDar,
  DadosPortariaDar,
  EtapaDar,
  EventoAuditoria,
  EventoFluxo,
  EventoRitoDar,
  FichaParaSalvar,
  FonteDados,
  SituacaoDar,
} from './tipos';
import { montarComunicacao, HIPOTESES, type ComunicacaoBase } from '../../utils/hipotesesComunicacao';

export type EstadoDemonstracao = 'normal' | 'carregando' | 'erro';

export interface OpcoesDemonstracao {
  /**
   * Quem está usando (nome e papel vão para o histórico; o papel decide os
   * botões). Padrão: o perfil simulado guardado no navegador pela authStore.
   */
  quemSou?: () => PerfilUsuarioDemo;
  /**
   * LAC-08: em que etapa começa a minuta nº 2 da DAR (padrão: 'minuta'). As etapas
   * do CTGRIC e do CIG ainda não têm tela (P-05); esta opção deixa a demonstração e
   * os testes mostrarem a P-01 e a P-10 em cada momento do rito.
   * Ex.: { etapaMinutaDemo: 'aprovada_cig' } → a P-10 abre "Pronta para registrar".
   */
  etapaMinutaDemo?: Exclude<EtapaDar, 'publicada'>;
}

/**
 * Minuta da DAR na memória da demonstração (as tabelas dar_minutas,
 * dar_minuta_categorias, dar_rito_eventos e dar_portarias, juntas).
 */
interface MinutaDarDemo {
  id: string;
  numero: number;
  etapa: EtapaDar;
  categorias: CategoriaMinutaDar[];
  eventos: EventoRitoDar[];
  portaria?: DadosPortariaDar;
}

/** Nome da etapa nas mensagens (igual a fn_dar_etapa_legivel do banco). */
const ETAPA_LEGIVEL: Record<EtapaDar, string> = {
  minuta: 'minuta',
  no_ctgric: 'no CTGRIC',
  ressalvas: 'incorporação das ressalvas',
  no_cig: 'no CIG',
  aprovada_cig: 'aprovada pelo CIG',
  publicada: 'publicada',
};

/** 'aaaa-mm-dd' → 'dd/mm/aaaa' (como o to_char das mensagens do banco). */
const dataBr = (d: string) => d.split('-').reverse().join('/');

/** Soma (ou subtrai, com n < 0) dias corridos a uma data 'aaaa-mm-dd'. */
function somarDias(d: string, n: number): string {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

/**
 * Recusa do rito da DAR com a MESMA frase e o mesmo código que a RPC do banco.
 * Ex.: recusarDar('informe o número da portaria.', '22023') → ErroRadar
 *      'Informe o número da portaria.' (tipo 'validacao').
 */
function recusarDar(frase: string, codigo: string): never {
  throw traduzirErroBanco({ code: codigo, message: `RADAR: ${frase}` });
}

// ---------------------------------------------------------------------------
// AJUDANTES
// ---------------------------------------------------------------------------

/** Cópia profunda (os dados são JSON puro: texto, número, booleano, listas). */
const copiar = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Lê o perfil simulado (mesma chave e mesmo padrão `cgov` da authStore). */
function perfilGuardado(): PerfilUsuarioDemo {
  try {
    const valor = localStorage.getItem(CHAVE_PERFIL_DEMO);
    if (valor && (PAPEIS as readonly string[]).includes(valor)) {
      return PERFIS_DEMO_ICMBIO[valor as keyof typeof PERFIS_DEMO_ICMBIO];
    }
  } catch {
    // localStorage bloqueado (janela privada): segue com o padrão.
  }
  return PERFIS_DEMO_ICMBIO.cgov;
}

/**
 * Recusa com a MESMA frase que o banco daria.
 * Ex.: recusar('só se valida risco em validação') -> ErroRadar tipo 'estado'.
 */
function recusar(trechoDoBanco: string): never {
  throw traduzirErroBanco({ message: `RADAR: ${trechoDoBanco}` });
}

/** "Não encontrado" com frase própria (a do dicionário fala só em "Risco"). */
function naoEncontrado(frase: string): never {
  throw new ErroRadar(`${frase}. Atualize a página.`, 'nao_encontrado');
}

/**
 * LAC-13 + LAC-03: aplica a trava do risco crítico a uma ficha (mesma regra do
 * banco). Risco crítico ('sim' ou 'pendente_dar') não aceita a estratégia
 * "Aceitar", exige pelo menos uma ação 5W2H que não seja "Aceitar" e exige
 * pelo menos um KRI completo ligado ao risco (`r.kris`).
 */
function travaDaFicha(r: FichaRisco): ResultadoTrava {
  return verificarTravaRiscoCritico({
    statusCritico: r.statusCritico,
    estrategiaPrincipal: r.estrategiaPrincipal,
    estrategiasDasAcoes: r.respostasTratamento.map((a) => a.estrategia),
    kris: r.kris,
  });
}

/** Texto do motivo da trava, igual ao devolvido por `fn_trava_risco_critico` no banco. */
function textoDoMotivo(motivo: MotivoTrava): string {
  if (motivo === 'aceitar_em_critico') return 'a estratégia "Aceitar" não é permitida';
  if (motivo === 'sem_acao_em_critico') return 'falta uma ação de tratamento (5W2H)';
  return 'falta um KRI completo (nome, fórmula, fonte, periodicidade, limite de alerta e responsável)';
}

/**
 * Recusa a ficha se ela não passa na trava, com o texto do banco (que o
 * dicionário de `errosBanco.ts` traduz para `MENSAGEM_TRAVA_CRITICO`).
 * `sufixo` é o complemento de validar/homologar. Ex.: ' Devolva a ficha à unidade para ajuste.'
 */
function exigirTrava(r: FichaRisco, sufixo = ''): void {
  const t = travaDaFicha(r);
  if (t.ok) return;
  recusar(
    `o risco ${r.codigoRadar} é crítico (fora do apetite da DAR ou com DAR pendente) e precisa de tratamento: ${textoDoMotivo(t.motivo)}.${sufixo}`
  );
}

/** Complemento do texto quando a recusa ocorre em validar/homologar. */
const SUFIXO_DEVOLVA = ' Devolva a ficha à unidade para ajuste.';

/** Estados em que a ficha está travada (em decisão da chefia). */
const TRAVADOS: StatusFluxoRisco[] = ['em_validacao_cg', 'em_homologacao_dir'];
/** Estados em que a 1ª linha pode enviar (hoje a demonstração envia o preliminar direto). */
const ENVIAVEIS: StatusFluxoRisco[] = ['rascunho', 'devolvido', 'preliminar_cgov'];
/** Estados em que o risco pode ser excluído (decisão D2). */
const EXCLUIVEIS: StatusFluxoRisco[] = ['rascunho', 'devolvido', 'preliminar_cgov'];

let contadorIds = 0;
/** Id único na memória. Ex.: novoId('risco') -> 'risco-1731760000000-1'. */
const novoId = (prefixo: string) => `${prefixo}-${Date.now()}-${++contadorIds}`;

// ---------------------------------------------------------------------------
// A FONTE
// ---------------------------------------------------------------------------

/** Ligação fonte → função interna que grava o apetite (só para publicarDarParaTeste). */
const GANCHOS_DE_TESTE = new WeakMap<FonteDados, (categoriaId: number, apetite: ApetiteDeclarado) => void>();

/**
 * SÓ PARA TESTES: grava o apetite da DAR na demonstração "como dono", sem o rito,
 * e recalcula os riscos da categoria (como o gatilho do banco). É o equivalente do
 * ajudante `pg_temp.publicar_dar_teste` dos testes de banco: serve aos testes que
 * só precisam de "um apetite qualquer" para conferir o cálculo e as travas.
 * Na tela, o apetite só muda pela portaria (registrarPortariaDar).
 * Ex.: publicarDarParaTeste(fonte, 2, 'baixo') → Operacional passa a "baixo".
 */
export function publicarDarParaTeste(fonte: FonteDados, categoriaId: number, apetite: ApetiteDeclarado): void {
  const gravar = GANCHOS_DE_TESTE.get(fonte);
  if (!gravar) throw new Error('publicarDarParaTeste: esta fonte não é uma fonte de demonstração.');
  gravar(categoriaId, apetite);
}

export function criarFonteDemonstracao(
  estado: EstadoDemonstracao = 'normal',
  opcoes: OpcoesDemonstracao = {}
): FonteDados {
  const quemSou = opcoes.quemSou ?? perfilGuardado;

  // Os dados DESTA fonte (cópias da semente: nada é compartilhado).
  const riscos: FichaRisco[] = copiar(RISCOS_SEMENTE_ANEXO_II);
  const categorias: CategoriaRisco[] = copiar(CATEGORIAS_QUADRO_2_SEMENTE);
  const unidades: UnidadeOrganizacional[] = copiar(UNIDADES_SEMENTE);
  const objetos: ObjetoContexto[] = copiar(OBJETOS_CONTEXTO_SEMENTE);

  // LAC-03: como no banco, o KRI é do OBJETO e se liga a um ou mais riscos dele
  // (muitos para muitos). A lista central abaixo é a "tabela" de KRIs; o campo
  // `kris` de cada risco é só uma VISÃO dela, refeita por `sincronizarKris()`.
  // A semente repete o KRI compartilhado em cada risco: juntamos pelo id.
  const kris: IndicadorKri[] = [];
  for (const r of riscos) {
    for (const k of r.kris) {
      if (!kris.some((x) => x.id === k.id)) kris.push(copiar(k));
    }
  }
  sincronizarKris();

  // LAC-03: o que a tabela `alertas_kri` guardaria (ciência, encerramento e comunicação).
  // Os prazos são calculados na hora por `listarAlertasKri`, como a visão do banco faz.
  const alertas: AlertaKriBase[] = copiar(ALERTAS_KRI_SEMENTE);
  // LAC-04: o que a tabela `comunicacoes_cgov` guardaria (prazo e situação são calculados ao listar).
  const comunicacoes: ComunicacaoBase[] = copiar(COMUNICACOES_SEMENTE);

  // -------------------------------------------------------------------------
  // Rito da DAR (LAC-08): a DAR de exemplo já publicada (como a semente do
  // banco) e a minuta nº 2, propondo Operacional "baixo", para a P-01 e a
  // P-10 terem o que mostrar. Nada aqui é real: é só demonstração.
  // -------------------------------------------------------------------------
  let contadorEventosDar = 0;
  const eventoDar = (
    minutaId: string,
    e: Omit<EventoRitoDar, 'id' | 'registradoEm' | 'registradoPor'>,
    registradoPor?: string,
  ): EventoRitoDar => ({ ...e, id: ++contadorEventosDar, registradoPor, registradoEm: new Date().toISOString() });
  const vigenteComoMinuta = (): CategoriaMinutaDar[] =>
    categorias.map((c) => ({ categoriaId: c.id, apetiteProposto: c.apetiteDeclarado, justificativa: c.justificativaDar || undefined }));

  const minutasDar: MinutaDarDemo[] = [];
  {
    const m1: MinutaDarDemo = { id: 'dar-minuta-1', numero: 1, etapa: 'publicada', categorias: vigenteComoMinuta(), eventos: [] };
    m1.eventos.push(
      eventoDar(m1.id, { tipo: 'encaminhada_ctgric', dataEvento: '2025-03-03', observacao: 'Encaminhamento de exemplo.' }),
      eventoDar(m1.id, { tipo: 'manifestacao_ctgric', dataEvento: '2025-03-17', resultado: 'favoravel', observacao: 'Manifestação de exemplo.' }),
      eventoDar(m1.id, { tipo: 'deliberacao_cig', dataEvento: '2025-04-08', resultado: 'aprovada', observacao: 'Deliberação de exemplo.' }),
      eventoDar(m1.id, { tipo: 'portaria_registrada', dataEvento: '2025-04-15', observacao: 'Portaria de exemplo (fictícia).' }),
    );
    m1.portaria = { numero: '000/2025 (exemplo)', dataPublicacao: '2025-04-15' };
    minutasDar.push(m1);

    const etapa = opcoes.etapaMinutaDemo ?? 'minuta';
    const hoje = hojeEmBrasilia();
    const m2: MinutaDarDemo = {
      id: 'dar-minuta-2',
      numero: 2,
      etapa,
      categorias: vigenteComoMinuta().map((c) =>
        c.categoriaId === 2
          ? { ...c, apetiteProposto: 'baixo', justificativa: 'Proposta de demonstração: processos operacionais com apetite baixo.' }
          : c,
      ),
      eventos: [],
    };
    // Datas plausíveis, sempre no passado, para cada etapa inicial.
    if (etapa !== 'minuta') m2.eventos.push(eventoDar(m2.id, { tipo: 'encaminhada_ctgric', dataEvento: somarDias(hoje, -20) }));
    if (etapa === 'ressalvas') {
      // "Dia 4 de 10" do prazo para incorporar as ressalvas.
      m2.eventos.push(eventoDar(m2.id, { tipo: 'manifestacao_ctgric', dataEvento: subtrairDiasUteis(hoje, 4), resultado: 'com_ressalvas',
        observacao: 'Ressalva de demonstração: rever a justificativa.' }));
    }
    if (etapa === 'no_cig' || etapa === 'aprovada_cig') {
      m2.eventos.push(eventoDar(m2.id, { tipo: 'manifestacao_ctgric', dataEvento: somarDias(hoje, -15), resultado: 'favoravel' }));
    }
    if (etapa === 'aprovada_cig') {
      m2.eventos.push(eventoDar(m2.id, { tipo: 'deliberacao_cig', dataEvento: somarDias(hoje, -10), resultado: 'aprovada' }));
    }
    minutasDar.push(m2);
  }

  // Ajudantes do rito (as mesmas regras das funções fn_dar_* do banco).
  function exigirCgovDar(): void {
    if (quemSou().papel !== 'cgov') recusarDar('somente a CGOV registra o rito da DAR.', '42501');
  }
  const minutaDarEmAndamento = () => minutasDar.find((m) => m.etapa !== 'publicada');
  const ultimaPublicadaDar = () =>
    [...minutasDar].filter((m) => m.etapa === 'publicada').sort((a, b) => b.numero - a.numero)[0];
  function exigirEtapaDar(m: MinutaDarDemo, etapa: EtapaDar, acao: string): void {
    if (m.etapa !== etapa) {
      recusarDar(`não é possível ${acao}: a minuta está na etapa "${ETAPA_LEGIVEL[m.etapa]}".`, '55000');
    }
  }
  /** Igual a fn_dar_exigir_sem_mudanca: o rito não pode ter andado depois que a pessoa abriu a tela. */
  function exigirSemMudancaDar(m: MinutaDarDemo, ultimoEvento: number): void {
    if (ultimoEvento !== m.eventos[m.eventos.length - 1]?.id) {
      recusarDar('o rito da DAR mudou desde que a tela foi aberta. Confira a situação atual e registre de novo.', '55000');
    }
  }
  const dataValida = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && d >= '2000-01-01';
  /** Igual a fn_dar_conferir_data: existe, não é futura, não vem antes do passo anterior nem da portaria vigente. */
  function conferirDataDar(m: MinutaDarDemo, data: string | null | undefined, rotulo: string): string {
    if (!data) recusarDar(`informe a data ${rotulo}.`, '22023');
    if (!dataValida(data)) recusarDar(`a data ${rotulo} é inválida.`, '22023');
    if (data > hojeEmBrasilia()) recusarDar(`a data ${rotulo} não pode ser futura.`, '22023');
    const anteriores = m.eventos.filter((e) => e.tipo !== 'portaria_retificada').map((e) => e.dataEvento).sort();
    const anterior = anteriores[anteriores.length - 1];
    if (anterior && data < anterior) {
      recusarDar(`a data ${rotulo} não pode ser anterior à do passo anterior (${dataBr(anterior)}).`, '22023');
    }
    const vigente = [...minutasDar]
      .filter((x) => x.id !== m.id && x.portaria)
      .sort((a, b) => b.numero - a.numero)[0]?.portaria;
    if (vigente && data < vigente.dataPublicacao) {
      recusarDar(`a data ${rotulo} não pode ser anterior à portaria vigente (${dataBr(vigente.dataPublicacao)}).`, '22023');
    }
    return data;
  }
  function conferirLinkDar(link: string | undefined): string | undefined {
    const l = link?.trim() || undefined;
    // Igual à fn_dar_conferir_link: "https://" sozinho, sem endereço, é recusado.
    if (l && !/^https?:\/\/[^\s/?#]\S*$/i.test(l)) {
      recusarDar('o link da portaria deve começar com http:// ou https:// e trazer o endereço.', '22023');
    }
    return l;
  }

  /**
   * Refaz `risco.kris` a partir da lista central (mesmos objetos: sem cópia solta).
   * Na demonstração a pessoa vê todos os riscos, então o total real de riscos do
   * KRI (`totalRiscos`, que no banco vem de kri_total_riscos) é o tamanho de `riscoIds`.
   */
  function sincronizarKris(): void {
    for (const k of kris) k.totalRiscos = k.riscoIds.length;
    for (const r of riscos) r.kris = kris.filter((k) => k.riscoIds.includes(r.id));
  }

  /** Apaga KRI órfão (sem nenhum risco ligado) junto com as medições, como o banco. */
  function apagarOrfaos(): void {
    // KRI com alerta não é apagado (o banco recusa: o alerta precisa ser comunicado antes).
    for (let i = kris.length - 1; i >= 0; i--) {
      if (kris[i].riscoIds.length === 0 && !alertas.some((a) => a.kriId === kris[i].id)) kris.splice(i, 1);
    }
  }

  /** Foto do estado que a gravação pode mexer, para desfazer tudo numa recusa. */
  function tirarFoto() {
    return { riscos: copiar(riscos), kris: copiar(kris) };
  }

  /**
   * Volta ao que era na foto. Object.assign só copia as chaves da foto; um
   * campo opcional que a ficha não tinha e que entrou depois (ex.:
   * justificativaProbabilidade) precisa ser apagado. KRIs e ligações voltam
   * junto (e as medições de um KRI apagado também).
   */
  function restaurarFoto(foto: ReturnType<typeof tirarFoto>): void {
    kris.splice(0, kris.length, ...foto.kris);
    for (const antes of foto.riscos) {
      const r = riscos.find((x) => x.id === antes.id);
      if (!r) continue;
      const ficha = r as unknown as Record<string, unknown>;
      for (const chave of Object.keys(ficha)) {
        if (!(chave in antes)) delete ficha[chave];
      }
      Object.assign(r, antes);
    }
    sincronizarKris();
  }

  /** Campos da definição do KRI que, se mudarem, contam como "alterar o indicador". */
  const DEFINICAO_KRI = [
    'nomeIndicador',
    'formulaCalculo',
    'fonteDados',
    'periodicidade',
    'metaAlvo',
    'limiteAlerta',
    'responsavelMedicao',
  ] as const;

  /**
   * Os 3 campos do limite numérico de um KRI que chega na ficha. Imita o banco:
   * se a ficha traz operador + valor, eles valem; se traz só o texto antigo, a
   * conversão inequívoca do gatilho `fn_kri_reconverte_limite` é aplicada.
   * Ex.: { limiteAlerta: 'Abaixo de 70%' } -> { limiteOperador: '<', limiteValor: 70, limiteUnidade: '%' }
   *      { limiteAlerta: 'Entre 5 e 10' }  -> tudo undefined ("a converter")
   */
  function limiteNumericoDaFicha(
    item: Pick<IndicadorKri, 'limiteAlerta' | 'limiteOperador' | 'limiteValor' | 'limiteUnidade'>
  ): Pick<IndicadorKri, 'limiteOperador' | 'limiteValor' | 'limiteUnidade'> {
    if (item.limiteOperador !== undefined && Number.isFinite(item.limiteValor)) {
      // (Number.isFinite: NaN e infinito violariam o CHECK do banco.)
      return {
        limiteOperador: item.limiteOperador,
        limiteValor: item.limiteValor,
        limiteUnidade: item.limiteUnidade?.trim() || undefined,
      };
    }
    const c = item.limiteAlerta ? converterLimiteTexto(item.limiteAlerta) : null;
    return c
      ? { limiteOperador: c.operador, limiteValor: c.valor, limiteUnidade: item.limiteUnidade?.trim() || c.unidade }
      : { limiteOperador: undefined, limiteValor: undefined, limiteUnidade: undefined };
  }

  // --- buscas que falham com a frase do banco ------------------------------
  /**
   * DAR: muda o apetite da categoria e recalcula NA MEMÓRIA a criticidade de
   * todos os riscos dela. Desde a LAC-08, só a portaria (registrarPortariaDar)
   * chama esta função, como o gatilho do banco depois do UPDATE da RPC.
   */
  function aplicarApetiteNaMemoria(categoriaId: number, apetite: ApetiteDeclarado): void {
    const cat = categorias.find((c) => c.id === categoriaId);
    if (!cat) naoEncontrado('Categoria não encontrada');
    const apetiteAnterior = cat.apetiteDeclarado;
    cat.apetiteDeclarado = apetite;
    for (const r of riscos) {
      if (r.categoriaId !== categoriaId) continue;
      const c = calcularRiscoCompletoRadar({
        probabilidade: r.probabilidade,
        impacto: r.impacto,
        eficaciaControle: r.nivelEficaciaControle,
        possuiEvidenciaComprovada: r.possuiEvidenciaControle,
        apetiteCategoria: apetite,
      });
      r.statusCritico = c.statusCritico;
      r.isCritico = c.isCritico;
      r.memoriaCalculo = c.memoriaCalculo;
      // LAC-13: risco aprovado que passou a crítico e está com "Aceitar" (ou
      // sem ação de tratamento) não pode continuar aprovado: volta para a
      // unidade. Os demais mantêm o comportamento de hoje da demonstração.
      if (r.statusFluxo === 'aprovado' && !travaDaFicha(r).ok) {
        r.statusFluxo = 'devolvido';
        // Texto fixo, igual ao do banco: situação + motivo devolvido pela trava.
        const situacao =
          r.statusCritico === 'sim'
            ? 'fora do apetite da DAR'
            : 'com DAR pendente; por regra do sistema, a trava do risco crítico também se aplica';
        const trava = travaDaFicha(r);
        registrar(
          r,
          'reabertura_nota',
          'devolvido_mudanca_dar',
          `DAR alterada: categoria ${cat.nome} com apetite ${apetiteAnterior} → ${apetite}. O risco aprovado (residual ${r.nivelResidual}, ${r.classificacaoResidual}, ${situacao}) não passa na trava do risco crítico: ${trava.ok ? '' : textoDoMotivo(trava.motivo)}. Voltou para a unidade ajustar.`
        );
      }
    }
  }

  function acharRisco(id: string): FichaRisco {
    const r = riscos.find((x) => x.id === id);
    if (!r) recusar('risco não encontrado ou fora do seu alcance.');
    return r;
  }

  function apetiteDa(categoriaId: number): ApetiteDeclarado {
    return categorias.find((c) => c.id === categoriaId)?.apetiteDeclarado ?? 'pendente_dar';
  }

  /** Acrescenta um passo ao histórico do risco, em nome de quem está usando. */
  function registrar(
    r: FichaRisco,
    etapa: HistoricoFluxoItem['etapa'],
    acao: HistoricoFluxoItem['acao'],
    despachoTexto?: string
  ): void {
    const eu = quemSou();
    r.historicoFluxo.push({
      id: novoId('hist'),
      etapa,
      acao,
      usuarioNome: eu.nome,
      usuarioPapel: eu.papel,
      despachoTexto,
      criadoEm: new Date().toISOString(),
    });
  }

  /**
   * Recalcula os campos calculados do risco pela calculadora oficial
   * (Quadro 7 → trava de evidência/Quadro 6 → Quadro 8 → DAR).
   */
  function recalcular(r: FichaRisco): void {
    const c = calcularRiscoCompletoRadar({
      probabilidade: r.probabilidade,
      impacto: r.impacto,
      eficaciaControle: r.nivelEficaciaControle,
      possuiEvidenciaComprovada: r.possuiEvidenciaControle,
      apetiteCategoria: apetiteDa(r.categoriaId),
    });
    r.nivelInerente = c.nivelInerente;
    r.classificacaoInerente = c.classificacaoInerente;
    r.nivelEficaciaControle = c.eficaciaFinal;
    r.fatorControle = c.fatorFinal;
    r.nivelResidual = c.nivelResidual;
    r.classificacaoResidual = c.classificacaoResidual;
    r.statusCritico = c.statusCritico;
    r.isCritico = c.isCritico;
    r.memoriaCalculo = c.memoriaCalculo;
    r.descricaoPadrao = gerarSintaxePadraoRisco({
      causas: r.causas,
      eventoRisco: r.eventoRisco,
      consequencias: r.consequencias,
      objetivoAfetado: r.objetivoAfetado,
    });
  }

  /**
   * Próximo código RADAR-<ano>-NNN: o MAIOR número já usado + 1 (como a
   * sequência do banco, nunca repete mesmo depois de excluir).
   * Ex.: existem RADAR-2026-001..003 -> RADAR-2026-004.
   */
  function proximoCodigo(): string {
    const maior = riscos.reduce((max, r) => {
      const m = /^RADAR-\d{4}-(\d+)$/.exec(r.codigoRadar);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    return `RADAR-${new Date().getFullYear()}-${String(maior + 1).padStart(3, '0')}`;
  }

  /** Aplica os campos de ENTRADA presentes em `f` sobre o risco `r` (undefined = mantém). */
  function aplicarEntradas(r: FichaRisco, f: FichaParaSalvar): void {
    const objeto = objetos.find((o) => o.id === f.objetoId);
    if (!objeto) recusar('objeto não encontrado.');
    // Categoria informada e desconhecida: recusa ANTES de mexer no risco
    // (como a chave estrangeira do banco). Ex.: categoriaId 99 -> recusado.
    const cat = f.categoriaId === undefined ? undefined : categorias.find((c) => c.id === f.categoriaId);
    if (f.categoriaId !== undefined && !cat) recusar('categoria não encontrada.');
    r.objetoId = objeto.id;
    r.unidadeId = objeto.unidadeId;
    r.nomeObjetoCache = objeto.nomeObjeto;

    // null = "apagar" -> no front vira undefined.
    const opcional = (v: string | null | undefined, atual: string | undefined) =>
      v === undefined ? atual : v === null ? undefined : v;

    if (f.responsavelRiscoNome !== undefined) r.responsavelRiscoNome = f.responsavelRiscoNome;
    if (f.causas !== undefined) r.causas = f.causas;
    if (f.eventoRisco !== undefined) r.eventoRisco = f.eventoRisco;
    if (f.consequencias !== undefined) r.consequencias = f.consequencias;
    if (f.objetivoAfetado !== undefined) r.objetivoAfetado = f.objetivoAfetado;
    if (cat) {
      r.categoriaId = cat.id;
      r.categoriaNome = cat.nome;
    }
    // Subcategoria em branco = "sem subcategoria" (como o gatilho do banco,
    // que grava texto em branco como nulo). Ex.: '' -> apaga; null -> apaga.
    const sub = f.subcategoriaIntegridade;
    r.subcategoriaIntegridade = opcional(
      typeof sub === 'string' && !sub.trim() ? null : sub,
      r.subcategoriaIntegridade ?? undefined
    );
    if (f.testeIntegridadeAplicavel !== undefined) r.testeIntegridadeAplicavel = f.testeIntegridadeAplicavel;
    r.justificativaNaoIntegridade = opcional(f.justificativaNaoIntegridade, r.justificativaNaoIntegridade);
    if (f.probabilidade !== undefined) r.probabilidade = f.probabilidade;
    r.justificativaProbabilidade = opcional(f.justificativaProbabilidade, r.justificativaProbabilidade);
    if (f.impacto !== undefined) r.impacto = f.impacto;
    r.justificativaImpacto = opcional(f.justificativaImpacto, r.justificativaImpacto);
    if (f.possuiEvidenciaControle !== undefined) r.possuiEvidenciaControle = f.possuiEvidenciaControle;
    if (f.nivelEficaciaControle !== undefined) r.nivelEficaciaControle = f.nivelEficaciaControle;
    if (f.estrategiaPrincipal !== undefined) r.estrategiaPrincipal = f.estrategiaPrincipal;

    // Filhos: lista presente SUBSTITUI o grupo; item sem id ganha um id novo.
    if (f.controles !== undefined) {
      r.controlesExistentes = f.controles.map((c) => ({ ...c, id: c.id ?? novoId('ctrl') }));
    }
    if (f.respostas !== undefined) {
      // Nos textos opcionais, null ("apagar") vira campo ausente (undefined) na memória.
      r.respostasTratamento = f.respostas.map((x) => ({
        ...x,
        id: x.id ?? novoId('trat'),
        justificativaPorQue: x.justificativaPorQue ?? undefined,
        localOnde: x.localOnde ?? undefined,
        custoQuanto: x.custoQuanto ?? undefined,
      }));
    }
  }

  /**
   * LAC-03: aplica a lista de KRIs da ficha ao risco `r` (que já está no objeto certo).
   *  - sem id: cria o KRI no objeto do risco e liga;
   *  - id + `apenasLigar`: só liga (o KRI tem de ser do mesmo objeto);
   *  - id sem `apenasLigar`: edita a definição (mesmo objeto). Se algo mudou, o
   *    KRI serve a todos os riscos ligados: recusa se algum está em validação
   *    ou homologação; senão reabre os aprovados. Edição que não muda nada é livre;
   *  - KRI ligado ao risco e ausente da lista: é desligado (órfão some).
   * As medições nunca vêm na ficha: o KRI que já existia mantém as suas.
   *
   * A trava olha o estado de cada risco ANTES desta gravação, como o banco
   * (fn_fluxo_reaberto_neste_comando): o risco que a PRÓPRIA gravação acabou
   * de reabrir não trava o KRI seguinte.
   * Ex.: A (rascunho) e B (aprovado) dividem K1 e K2; a ficha de A altera os
   *      dois. K1 reabre B (em_validacao_cg); ao chegar em K2, B "estava
   *      aprovado" antes da gravação → passa (sem reabrir de novo). Se B já
   *      estivesse em validação ANTES, a gravação seria recusada.
   */
  function aplicarKris(r: FichaRisco, lista: NonNullable<FichaParaSalvar['kris']>): void {
    const mantidos = new Set<string>();
    // Foto do estado de cada risco antes de qualquer reabertura desta gravação.
    const estadoAntes = new Map(riscos.map((x) => [x.id, x.statusFluxo]));
    for (const item of lista) {
      if (!item.id) {
        const novo: IndicadorKri = {
          nomeIndicador: item.nomeIndicador,
          formulaCalculo: item.formulaCalculo,
          fonteDados: item.fonteDados,
          periodicidade: item.periodicidade,
          metaAlvo: item.metaAlvo,
          limiteAlerta: item.limiteAlerta,
          ...limiteNumericoDaFicha(item),
          responsavelMedicao: item.responsavelMedicao,
          id: novoId('kri'),
          objetoId: r.objetoId,
          riscoIds: [r.id],
          medicoes: [],
        };
        kris.push(novo);
        mantidos.add(novo.id);
        continue;
      }
      const existente = kris.find((k) => k.id === item.id);
      if (!existente) naoEncontrado('Indicador (KRI) não encontrado');
      if (existente.objetoId !== r.objetoId) {
        recusar('o KRI só pode ser ligado a riscos do mesmo objeto de gestão de riscos.');
      }
      mantidos.add(existente.id);
      if (!existente.riscoIds.includes(r.id)) existente.riscoIds.push(r.id);
      if (item.apenasLigar) continue;

      const textoMudou = DEFINICAO_KRI.some((campo) => (item[campo] ?? '') !== (existente[campo] ?? ''));
      // Como o gatilho do banco: operador/valor "mudaram" só se vieram DIFERENTES dos gravados
      // (a tela reenvia os antigos junto com o KRI base; isso não conta como mudança).
      const numeroEnviado = item.limiteOperador !== undefined || item.limiteValor !== undefined;
      const operadorValorMudaram =
        numeroEnviado && (item.limiteOperador !== existente.limiteOperador || item.limiteValor !== existente.limiteValor);
      // Unidade: imita o `fichaParaJson` + banco (I-2 da revisão da Fase 2).
      //   - ficha COM operador + valor: a unidade sempre vai (ausente = limite_unidade null),
      //     então unidade ausente quer dizer APAGADA. Ex.: '<' 80 '%' → '<' 80 → sem unidade.
      //   - ficha SEM operador + valor: nenhum campo do limite vai; unidade ausente = não
      //     enviada (o banco mantém a gravada).
      const limiteCompletoNaFicha = item.limiteOperador !== undefined && Number.isFinite(item.limiteValor);
      const unidadeDaFicha = item.limiteUnidade?.trim() || undefined;
      const unidadeEnviada =
        (limiteCompletoNaFicha || item.limiteUnidade !== undefined) && unidadeDaFicha !== existente.limiteUnidade;
      // O PRÓPRIO texto do limite mudou? (calculado ANTES de copiar a ficha para o KRI.)
      // Só isso, como o gatilho do banco (`NEW.limite_alerta IS DISTINCT FROM OLD.limite_alerta`),
      // refaz o número: mudar só nome/fonte/responsável não pode apagar o limite numérico.
      const limiteTextoMudou = (item.limiteAlerta ?? '') !== (existente.limiteAlerta ?? '');
      const mudou = textoMudou || operadorValorMudaram || unidadeEnviada;
      if (!mudou) continue;
      const ligados = riscos.filter((x) => x.id !== r.id && existente.riscoIds.includes(x.id));
      const travado = ligados.find((x) => TRAVADOS.includes(estadoAntes.get(x.id) ?? x.statusFluxo));
      if (travado) recusar(`a ficha do risco ${travado.codigoRadar} está travada`);
      for (const campo of DEFINICAO_KRI) {
        // Campo ausente ou vazio na ficha vira "não definido" (o sistema não inventa valor).
        (existente as unknown as Record<string, unknown>)[campo] = item[campo] || undefined;
      }
      // Limite numérico: o que a ficha enviou vale; se só o texto mudou, o gatilho do banco
      // refaz o número pelo texto (e deixa "a converter" se for ambíguo).
      // Espelha `fn_kri_reconverte_limite`: se o texto mudou e operador/valor NÃO mudaram, refaz tudo
      // pelo texto novo (a unidade enviada só vale se for diferente da gravada).
      if (operadorValorMudaram) {
        Object.assign(existente, limiteNumericoDaFicha(item));
      } else if (limiteTextoMudou) {
        const refeito = limiteNumericoDaFicha({ limiteAlerta: item.limiteAlerta });
        Object.assign(existente, refeito, unidadeEnviada ? { limiteUnidade: item.limiteUnidade?.trim() || undefined } : {});
      } else if (unidadeEnviada) {
        existente.limiteUnidade = item.limiteUnidade?.trim() || undefined;
      }
      for (const x of ligados) {
        // Só o aprovado reabre; o já reaberto por um KRI anterior desta
        // gravação (agora em_validacao_cg) não ganha 2ª reabertura.
        if (x.statusFluxo !== 'aprovado') continue;
        x.statusFluxo = 'em_validacao_cg';
        registrar(
          x,
          'reabertura_nota',
          'reaberto_mudanca_nota',
          `KRI "${existente.nomeIndicador}" alterado (ele é compartilhado). Reaberto para validação da Coordenação-Geral.`
        );
      }
    }
    // Desligar: o que estava ligado a este risco e não veio na lista.
    for (const k of kris) {
      if (!mantidos.has(k.id)) k.riscoIds = k.riscoIds.filter((id) => id !== r.id);
    }
    apagarOrfaos();
  }

  // --- a interface FonteDados ----------------------------------------------
  const fonte: FonteDados = {
    async carregarCarteira(): Promise<Carteira> {
      if (estado === 'carregando') return new Promise<Carteira>(() => {}); // nunca termina
      if (estado === 'erro') throw new ErroRadar(MENSAGEM_REDE, 'rede');
      // KRIs sem risco ligado (só sobram os que têm alerta: `apagarOrfaos` apaga os demais).
      const krisSemRisco = kris.filter((k) => k.riscoIds.length === 0);
      return copiar({ riscos, objetos, categorias, unidades, processos: [], krisSemRisco });
    },

    async relerRisco(id) {
      const r = riscos.find((x) => x.id === id);
      return r ? copiar(r) : null;
    },

    /**
     * Botões como as telas decidem HOJE (antes da B3):
     *  - Enviar: risco em rascunho, devolvido ou preliminar (qualquer perfil);
     *  - Validar / Devolver em validação: perfis que validam (capacidades);
     *  - Homologar / Devolver em homologação: perfis que homologam;
     *  - Editar: fora das travas; Excluir: rascunho, devolvido ou preliminar;
     *    a Auditoria Interna só lê.
     * Assumir não existe na demonstração (o preliminar é enviado direto).
     */
    async acoesNoFluxo(ids) {
      const eu = quemSou();
      const cap = capacidades(eu.papel);
      const soLeitura = cap.somenteLeituraForaDaUnidade;
      const resultado: AcoesFluxo[] = [];
      for (const id of ids) {
        const r = riscos.find((x) => x.id === id);
        if (!r) continue; // id desconhecido: ignorado, sem erro (como o banco)
        const s = r.statusFluxo;
        const podeValidar = s === 'em_validacao_cg' && cap.podeValidar;
        const podeHomologar = s === 'em_homologacao_dir' && cap.podeHomologar;
        let motivo: string | null = null;
        if (s === 'em_validacao_cg' && !cap.podeValidar) {
          motivo = 'Seu perfil não valida riscos. Quem valida é a chefia imediata da unidade.';
        } else if (s === 'em_homologacao_dir' && !cap.podeHomologar) {
          motivo = 'Só a Gerência Regional, a Diretoria ou a Presidência homologa este risco.';
        }
        resultado.push({
          riscoId: r.id,
          podeEnviar: ENVIAVEIS.includes(s),
          podeAssumir: false,
          podeValidar,
          podeHomologar,
          podeDevolver: podeValidar || podeHomologar,
          devolucaoCgov: false,
          podeEditar: !soLeitura && !TRAVADOS.includes(s),
          podeExcluir: !soLeitura && EXCLUIVEIS.includes(s),
          motivo,
        });
      }
      return resultado;
    },

    async objetosOndeGravo() {
      return objetos.filter((o) => o.unidadeAtiva).map((o) => o.id);
    },

    /**
     * Cria (sem id) ou altera (com id) uma ficha e recalcula pela calculadora.
     * Como no banco: ficha travada é recusada e alterar risco APROVADO o
     * reabre para validação da Coordenação-Geral.
     */
    async salvarFicha(f) {
      if (f.id) {
        const r = acharRisco(f.id);
        if (TRAVADOS.includes(r.statusFluxo)) {
          recusar(`a ficha do risco ${r.codigoRadar} está travada`);
        }
        // LAC-13 e LAC-03: rascunho, devolvido e preliminar continuam livres.
        // Nos demais estados (hoje, só o aprovado chega aqui) a ficha não pode
        // ficar crítica com "Aceitar", sem ação ou sem KRI completo. Tiramos
        // uma foto e, se algo for recusado (trava, KRI de outro objeto, KRI
        // compartilhado em validação), devolvemos TUDO ao que era: ficha, KRIs,
        // ligações, medições e os riscos reabertos. Nada muda na recusa.
        const estavaLivre = ENVIAVEIS.includes(r.statusFluxo);
        const foto = tirarFoto();
        try {
          const objetoAntes = r.objetoId;
          aplicarEntradas(r, f);
          if (f.kris !== undefined) aplicarKris(r, f.kris);
          // Trocar o objeto com KRI do objeto ANTIGO ainda ligado quebraria "KRI só liga a riscos
          // do mesmo objeto" (o banco recusa). Recusa tudo (rollback abaixo).
          if (r.objetoId !== objetoAntes && kris.some((k) => k.riscoIds.includes(r.id) && k.objetoId !== r.objetoId)) {
            recusar('o KRI só pode ser ligado a riscos do mesmo objeto de gestão de riscos.');
          }
          sincronizarKris();
          recalcular(r);
          if (!estavaLivre) exigirTrava(r);
        } catch (e) {
          restaurarFoto(foto);
          throw e;
        }
        if (r.statusFluxo === 'aprovado') {
          r.statusFluxo = 'em_validacao_cg';
          registrar(
            r,
            'reabertura_nota',
            'reaberto_mudanca_nota',
            `Ficha alterada (${r.memoriaCalculo}). Reaberto para validação da Coordenação-Geral.`
          );
        }
        return { id: r.id, codigoRadar: r.codigoRadar };
      }

      // Ficha nova: valores padrão iguais aos da store de hoje.
      const objetoPadrao = objetos.find((o) => o.id === f.objetoId);
      if (!objetoPadrao) recusar('objeto não encontrado.');
      // Sem categoria na ficha nova: Operacional (id 2), o padrão de hoje.
      // Categoria que não existe é RECUSADA (no banco, a chave estrangeira
      // recusaria): nada de cair numa categoria qualquer sem ninguém ver.
      // Ex.: categoriaId 99 -> "Categoria não encontrada."
      const categoria = categorias.find((c) => c.id === (f.categoriaId ?? 2));
      if (!categoria) recusar('categoria não encontrada.');
      const nova: FichaRisco = {
        id: novoId('risco'),
        codigoRadar: proximoCodigo(),
        objetoId: objetoPadrao.id,
        unidadeId: objetoPadrao.unidadeId,
        atualizadoEm: null,
        nomeObjetoCache: objetoPadrao.nomeObjeto,
        responsavelRiscoNome: 'Gestor de Riscos (1ª Linha)',
        causas: 'Causa em detalhamento',
        eventoRisco: 'Evento de risco identificado',
        consequencias: 'Impacto nas entregas',
        objetivoAfetado: 'Alcance dos objetivos institucionais',
        descricaoPadrao: '',
        categoriaId: categoria.id,
        categoriaNome: categoria.nome,
        testeIntegridadeAplicavel: false,
        probabilidade: 3 as NivelProbabilidade,
        impacto: 3 as NivelImpacto,
        nivelInerente: 0,
        classificacaoInerente: 'Baixo',
        possuiEvidenciaControle: false,
        nivelEficaciaControle: 'Inexistente' as NivelEficaciaControle,
        fatorControle: 1.0,
        nivelResidual: 0,
        classificacaoResidual: 'Baixo',
        statusCritico: 'pendente_dar',
        isCritico: false,
        memoriaCalculo: '',
        origemPreliminarCgov: Boolean(f.preliminarCgov),
        statusFluxo: f.preliminarCgov ? 'preliminar_cgov' : 'rascunho',
        estrategiaPrincipal: 'Mitigar',
        controlesExistentes: [],
        respostasTratamento: [],
        kris: [],
        historicoFluxo: [],
      };
      // Se a ligação de KRI for recusada, desfazemos TUDO o que ela já tenha feito:
      // os KRIs e também os OUTROS riscos (alterar um KRI compartilhado reabre os
      // aprovados ligados e escreve no histórico deles). Por isso a foto completa.
      const foto = tirarFoto();
      try {
        aplicarEntradas(nova, f);
        if (f.kris !== undefined) aplicarKris(nova, f.kris);
      } catch (e) {
        restaurarFoto(foto);
        throw e;
      }
      recalcular(nova);
      riscos.unshift(nova); // o mais novo aparece primeiro, como hoje
      sincronizarKris();
      return { id: nova.id, codigoRadar: nova.codigoRadar };
    },

    async excluirRisco(id) {
      const r = acharRisco(id);
      if (r.statusFluxo === 'aprovado') {
        recusar(`o risco ${r.codigoRadar} faz parte do Plano de Gestão de Riscos: não pode ser excluído`);
      }
      if (!EXCLUIVEIS.includes(r.statusFluxo)) {
        recusar('não é possível excluir o risco enquanto ele está em validação ou homologação');
      }
      // LAC-04 (PR #21): como o gatilho `trg_risco_protege_comunicacao` do banco, o risco citado
      // numa comunicação à CGOV não se apaga (a comunicação é registro permanente). A frase é a
      // MESMA do RAISE EXCEPTION, sem o prefixo "RADAR:"; o tradutor a reconhece.
      if (comunicacoes.some((c) => c.riscoIds.includes(r.id))) {
        throw traduzirErroBanco({ message: 'Este risco foi citado em uma comunicação à CGOV e não pode ser apagado', code: 'P0001' });
      }
      riscos.splice(riscos.indexOf(r), 1);
      // LAC-03: desliga os KRIs dele; o KRI que ficar sem nenhum risco some (com as medições).
      for (const k of kris) k.riscoIds = k.riscoIds.filter((rid) => rid !== r.id);
      apagarOrfaos();
      sincronizarKris();
    },

    /** 1º degrau: a 1ª linha envia para validação da Coordenação-Geral. */
    async enviar(id) {
      const r = acharRisco(id);
      if (!ENVIAVEIS.includes(r.statusFluxo)) recusar('só se envia rascunho ou devolvido');
      exigirTrava(r); // LAC-13: antes de mudar o estado
      r.statusFluxo = 'em_validacao_cg';
      registrar(
        r,
        'submissao_1a_linha',
        'submetido',
        'Ficha submetida pela 1ª Linha para validação da Coordenação-Geral supervisora do Macroprocesso.'
      );
    },

    /** A unidade assume o risco preliminar da CGOV (vira rascunho dela). */
    async assumir(id) {
      const r = acharRisco(id);
      if (r.statusFluxo !== 'preliminar_cgov') recusar('só se assume risco preliminar da CGOV');
      r.statusFluxo = 'rascunho';
      registrar(r, 'assuncao_preliminar', 'assumido', 'Risco preliminar da CGOV assumido pela unidade.');
    },

    /**
     * 2º degrau: validação em 1 clique (comportamento de `aprovarEmUmCliqueCg`).
     * Risco Crítico (fora do apetite da DAR) sobe para a Diretoria; os demais
     * já ficam aprovados.
     *
     * Igual ao banco (`fn_fluxo_validar`, migração 20261115004): o risco cuja
     * categoria ainda não tem apetite na DAR (`statusCritico = 'pendente_dar'`)
     * também sobe para a Diretoria. Ex.: residual Médio (P=3, I=2 → 8) em
     * "Ocupacionais", que nasce `pendente_dar`, não pode ficar aprovado antes de
     * a DAR decidir o apetite dessa categoria.
     */
    async validar(id, parecer) {
      const r = acharRisco(id);
      if (r.statusFluxo !== 'em_validacao_cg') recusar('só se valida risco em validação');
      exigirTrava(r, SUFIXO_DEVOLVA); // LAC-13: ficha antiga com "Aceitar" tem de ser devolvida
      const exigeHomologacao = r.isCritico || r.statusCritico === 'sim' || r.statusCritico === 'pendente_dar';
      r.statusFluxo = exigeHomologacao ? 'em_homologacao_dir' : 'aprovado';
      registrar(
        r,
        'validacao_cg',
        'aprovado_1_clique',
        parecer ||
          (r.statusFluxo !== 'em_homologacao_dir'
            ? 'Aprovado em 1 clique pela Coordenação-Geral (Risco dentro do apetite da DAR).'
            : r.statusCritico === 'pendente_dar' && !r.isCritico
              ? 'Validado em 1 clique pela Coordenação-Geral e encaminhado à Diretoria: a categoria ainda não tem apetite declarado na DAR.'
              : 'Validado em 1 clique pela Coordenação-Geral e encaminhado à Diretoria por se tratar de Risco Crítico.')
      );
    },

    /** 3º degrau: a Diretoria homologa o Risco Crítico para o Plano de Gestão de Riscos. */
    async homologar(id, parecer) {
      const r = acharRisco(id);
      if (r.statusFluxo !== 'em_homologacao_dir') recusar('só se homologa risco em homologação');
      exigirTrava(r, SUFIXO_DEVOLVA); // LAC-13
      r.statusFluxo = 'aprovado';
      registrar(
        r,
        'homologacao_diretoria',
        'aprovado_1_clique',
        parecer || 'Homologado em 1 clique pela Diretoria para integrar o Plano de Gestão de Riscos do ICMBio.'
      );
    },

    /** Devolução para ajuste: o motivo é obrigatório (como no banco). */
    async devolver(id, motivo) {
      if (!motivo || !motivo.trim()) recusar('informe o motivo da devolução');
      const r = acharRisco(id);
      if (!TRAVADOS.includes(r.statusFluxo)) recusar('só se devolve risco em validação ou homologação');
      r.statusFluxo = 'devolvido';
      registrar(r, 'devolucao_ajuste', 'devolvido_ajuste', motivo.trim());
    },

    /** Monitoramento: lançar medição de KRI NÃO reabre o risco aprovado. */
    async registrarMedicao(kriId, m) {
      const kri = kris.find((k) => k.id === kriId);
      if (!kri) naoEncontrado('Indicador (KRI) não encontrado');
      // Como o gatilho do banco: o número da leitura vem de `valorNumerico` (ou do texto digitado,
      // com vírgula decimal), e `emAlerta` é calculado pelo limite do KRI. O `emAlerta` enviado é ignorado.
      const valorNumerico = m.valorNumerico ?? numeroDaLeitura(m.valorApurado);
      const emAlerta =
        kri.limiteOperador !== undefined && typeof kri.limiteValor === 'number' && valorNumerico !== undefined
          ? passaDoLimite(valorNumerico, kri.limiteOperador, kri.limiteValor)
          : false;
      const { emAlerta: _ignorado, valorNumerico: _numero, ...resto } = m;
      // `registradoEm` imita o `criado_em` do banco (agora, com hora).
      const nova = {
        id: novoId('med'),
        ...resto,
        ...(valorNumerico !== undefined ? { valorNumerico } : {}),
        emAlerta,
        registradoEm: new Date().toISOString(),
      };
      kri.medicoes.unshift(nova);
      // 1ª leitura em alerta sem alerta aberto: abre um (ciência = hoje, em Brasília). Um só por KRI.
      // Leitura dentro do limite NUNCA encerra o alerta (só a comunicação à CGOV encerra).
      if (emAlerta && !alertas.some((a) => a.kriId === kriId && !a.encerradoEm)) {
        alertas.push({ id: novoId('alerta'), kriId, cienciaEm: hojeEmBrasilia() });
      }
    },

    /** Alertas dos KRIs, com os prazos calculados agora (como a visão `alertas_kri_situacao`). */
    async listarAlertasKri() {
      const hoje = hojeEmBrasilia();
      return alertas.filter((a) => kris.some((k) => k.id === a.kriId)).map((a) => montarAlertaKri(a, hoje));
    },

    /**
     * Comunicações à CGOV, com prazo e situação calculados agora. ATENÇÃO: a demonstração NÃO filtra
     * por alcance de unidade/subunidade (o banco filtra, pela RLS).
     * Comunicações à CGOV, com prazo e situação calculados agora (como a visão do banco). */
    async listarComunicacoes() {
      if (estado === 'erro') throw new ErroRadar(MENSAGEM_REDE, 'rede');
      return comunicacoes.map((c) => montarComunicacao(copiar(c))).sort((a, b) => b.comunicadaEm.localeCompare(a.comunicadaEm));
    },

    /**
     * Imita `enviar_comunicacao` do banco, com mensagens parecidas: risco obrigatório nas hipóteses
     * que exigem; `supre` só com alerta de KRI; com alerta, o alerta tem de estar aberto, a hipótese
     * é `alerta_kri` e a ciência é a do alerta; só uma comunicação por alerta, que ENCERRA o alerta.
     */
    async enviarComunicacao(d) {
      if (estado === 'erro') throw new ErroRadar(MENSAGEM_REDE, 'rede');
      const eu = quemSou();
      if (eu.papel === 'auditoria') throw new ErroRadar('A auditoria não envia comunicação', 'permissao');
      const invalida = (m: string) => new ErroRadar(m, 'validacao');
      const hoje = hojeEmBrasilia();
      const descricao = d.descricao?.trim() ?? '';
      if (!d.unidadeId) throw invalida('Informe a unidade que comunica');
      if (!(d.hipotese in HIPOTESES)) throw invalida('Hipótese inválida: use I, II, III, IV, V, VI ou alerta_kri');
      if (!d.dataCiencia) throw invalida('Informe a data de ciência');
      if (!descricao) throw invalida('Informe a descrição do fato');
      if (d.dataCiencia > hoje) throw invalida('A data de ciência não pode ser futura');
      if (d.hipotese === 'alerta_kri' && !d.alertaId) throw invalida('A comunicação de alerta de KRI exige o alerta');
      if (d.supre.length > 0 && d.hipotese !== 'alerta_kri') {
        throw invalida('Só a comunicação de alerta de KRI pode suprir as hipóteses I, II e III');
      }
      let alerta: AlertaKriBase | undefined;
      if (d.alertaId) {
        alerta = alertas.find((a) => a.id === d.alertaId);
        if (!alerta) throw new ErroRadar('Alerta não encontrado ou fora da unidade que comunica', 'nao_encontrado');
        if (d.hipotese !== 'alerta_kri') throw invalida('A comunicação de um alerta deve ter a hipótese alerta_kri');
        if (alerta.encerradoEm || comunicacoes.some((c) => c.alertaId === alerta!.id)) {
          throw new ErroRadar('Este alerta já foi comunicado', 'estado');
        }
        if (d.dataCiencia !== alerta.cienciaEm) throw invalida('A data de ciência deve ser a do alerta');
      }
      const riscoIds = [...new Set(d.riscoIds)];
      if (HIPOTESES[d.hipotese].exigeRisco && riscoIds.length === 0) throw invalida('Informe o risco ligado');
      if (riscoIds.some((id) => !riscos.some((r) => r.id === id))) {
        throw new ErroRadar('Risco não encontrado ou fora da unidade que comunica', 'nao_encontrado');
      }
      const id = novoId('com');
      comunicacoes.push({
        id,
        unidadeId: d.unidadeId,
        hipotese: d.hipotese,
        supre: [...d.supre],
        dataCiencia: d.dataCiencia,
        comunicadaEm: new Date().toISOString(),
        descricao,
        providencias: d.providencias?.trim() || undefined,
        documentoSei: d.documentoSei?.trim() || undefined,
        alertaId: d.alertaId,
        riscoIds,
      });
      // Como o gatilho do banco: comunicar o alerta o ENCERRA (hoje, em Brasília).
      if (alerta) {
        alerta.encerradoEm = hoje;
        alerta.comunicacaoId = id;
      }
      return id;
    },

    /** Ciência da CGOV: só o perfil CGOV, e uma única vez por comunicação. */
    async registrarCiencia(id, observacao) {
      if (estado === 'erro') throw new ErroRadar(MENSAGEM_REDE, 'rede');
      if (quemSou().papel !== 'cgov') throw new ErroRadar('Somente a CGOV registra a ciência da comunicação', 'permissao');
      const c = comunicacoes.find((x) => x.id === id);
      if (!c) throw new ErroRadar('Comunicação não encontrada', 'nao_encontrado');
      if (c.cienciaCgovEm) throw new ErroRadar('A ciência desta comunicação já foi registrada', 'estado');
      c.cienciaCgovEm = new Date().toISOString();
      c.observacaoCgov = observacao?.trim() || undefined;
    },

    /** KRIs sem risco ligado (como em `carregarCarteira`), em cópia. */
    async listarKrisSemRisco() {
      if (estado === 'erro') throw new ErroRadar(MENSAGEM_REDE, 'rede');
      return copiar(kris.filter((k) => k.riscoIds.length === 0));
    },

    /** Monitoramento: andamento da ação 5W2H também mantém o risco aprovado. */
    async atualizarStatusTratamento(respostaId, status) {
      const resposta = riscos.flatMap((r) => r.respostasTratamento).find((t) => t.id === respostaId);
      if (!resposta) naoEncontrado('Ação de tratamento não encontrada');
      resposta.statusExecucao = status;
    },

    /** Cria (sem id) ou altera (com id) um objeto de gestão de riscos. */
    async salvarObjeto(o) {
      const unidade = unidades.find((u) => u.id === o.unidadeId);
      const existente = o.id ? objetos.find((x) => x.id === o.id) : undefined;
      if (o.id && !existente) recusar('objeto não encontrado.');
      const base: ObjetoContexto = existente ?? {
        id: o.id ?? novoId('obj'),
        tipoObjeto: 'Processo',
        nomeObjeto: 'Novo Objeto de Gestão de Riscos',
        unidadeId: o.unidadeId,
        macroprocessoSupervisorId: 'uni-cgge',
        diretoriaId: 'uni-diplan',
        objetivoEstrategicoAssociado: 'Objetivo estratégico institucional do ICMBio',
        insumosPrincipais: 'Processos SEI e normativos',
        entregasPrincipais: 'Atos técnicos e relatórios',
        partesInteressadas: 'Unidades do ICMBio e sociedade',
        cicloAno: 2026,
        processoId: null,
        processoNome: null,
        processoAtivo: null,
        unidadeAtiva: true,
      };
      // Campos undefined não sobrescrevem (mantêm o valor atual ou o padrão).
      const definidos = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
      const salvo: ObjetoContexto = { ...base, ...definidos, unidadeAtiva: unidade ? unidade.ativa : base.unidadeAtiva };
      if (existente) {
        objetos[objetos.indexOf(existente)] = salvo;
        // O nome do objeto aparece nos riscos: mantém em dia.
        for (const r of riscos) {
          if (r.objetoId === salvo.id) {
            r.nomeObjetoCache = salvo.nomeObjeto;
            r.unidadeId = salvo.unidadeId;
          }
        }
      } else {
        objetos.unshift(salvo);
      }
      return copiar(salvo);
    },

    /**
     * Leva o objeto (e os riscos dele) para outra unidade ativa.
     * Na demonstração não exigimos que a unidade antiga esteja inativa
     * (a semente não tem unidade inativa para testar a tela).
     */
    async reatribuirObjeto(objetoId, novaUnidadeId) {
      const objeto = objetos.find((o) => o.id === objetoId);
      if (!objeto) recusar('objeto não encontrado.');
      const unidade = unidades.find((u) => u.id === novaUnidadeId && u.ativa);
      if (!unidade) recusar('a unidade de destino não existe ou está inativa');
      objeto.unidadeId = unidade.id;
      objeto.unidadeAtiva = true;
      for (const r of riscos) if (r.objetoId === objetoId) r.unidadeId = unidade.id;
    },

    // -----------------------------------------------------------------------
    // Rito da DAR (LAC-08): imita as RPCs da migração 20261127001, com as
    // mesmas recusas (mesma frase e mesmo tipo de erro).
    // -----------------------------------------------------------------------
    /** Registros e retificações de portaria de todas as minutas, em ordem de id. */
    async lerHistoricoPortariaDar() {
      if (estado === 'erro') throw new ErroRadar(MENSAGEM_REDE, 'rede');
      return minutasDar
        .flatMap((m) => m.eventos)
        .filter((e) => e.tipo === 'portaria_registrada' || e.tipo === 'portaria_retificada')
        .sort((a, b) => a.id - b.id);
    },

    /** Imita a visão dar_situacao (a minuta em andamento ou a última publicada). */
    async lerSituacaoDar() {
      if (estado === 'erro') throw new ErroRadar(MENSAGEM_REDE, 'rede');
      const alvo = minutaDarEmAndamento() ?? ultimaPublicadaDar();
      if (!alvo) return null;
      // Rodada atual: só os eventos depois da última reprovação pelo CIG.
      const ultimaReprovacao = [...alvo.eventos]
        .reverse()
        .find((e) => e.tipo === 'deliberacao_cig' && e.resultado === 'reprovada');
      const rodada = alvo.eventos.filter((e) => !ultimaReprovacao || e.id > ultimaReprovacao.id);
      const ultimo = (tipo: EventoRitoDar['tipo']) => [...rodada].reverse().find((e) => e.tipo === tipo);
      const manifestacao = ultimo('manifestacao_ctgric');
      const deliberacao = ultimo('deliberacao_cig');
      const vigenteMinuta = ultimaPublicadaDar();
      const vigente = vigenteMinuta?.portaria;
      const diaPrazo =
        alvo.etapa === 'ressalvas' && manifestacao ? diasUteisEntre(manifestacao.dataEvento, hojeEmBrasilia()) : undefined;
      const situacao: SituacaoDar = {
        minutaId: alvo.id,
        minutaNumero: alvo.numero,
        etapa: alvo.etapa,
        dataEncaminhadaCtgric: ultimo('encaminhada_ctgric')?.dataEvento,
        dataManifestacaoCtgric: manifestacao?.dataEvento,
        resultadoCtgric: manifestacao?.resultado as SituacaoDar['resultadoCtgric'],
        dataEncaminhadaCig: ultimo('encaminhada_cig')?.dataEvento,
        dataDeliberacaoCig: deliberacao?.dataEvento,
        resultadoCig: deliberacao?.resultado as SituacaoDar['resultadoCig'],
        dataReprovacaoCig: ultimaReprovacao?.dataEvento,
        observacaoReprovacaoCig: ultimaReprovacao?.observacao,
        ultimoEventoId: alvo.eventos[alvo.eventos.length - 1]?.id ?? 0,
        portariaNumero: alvo.portaria?.numero,
        portariaData: alvo.portaria?.dataPublicacao,
        portariaLink: alvo.portaria?.link,
        diaPrazo,
        dentroPrazo: diaPrazo === undefined ? undefined : diaPrazo <= 10,
        portariaVigenteMinuta: vigenteMinuta?.numero,
        portariaVigenteNumero: vigente?.numero,
        portariaVigenteData: vigente?.dataPublicacao,
        portariaVigenteLink: vigente?.link,
        categorias: alvo.categorias,
        eventos: alvo.eventos,
      };
      return copiar(situacao);
    },

    async salvarMinutaDar(lista) {
      exigirCgovDar();
      let m = minutaDarEmAndamento();
      if (!m) {
        const numero = Math.max(0, ...minutasDar.map((x) => x.numero)) + 1;
        m = { id: novoId('dar-minuta'), numero, etapa: 'minuta', categorias: vigenteComoMinuta(), eventos: [] };
        minutasDar.push(m);
      } else if (m.etapa === 'no_ctgric') {
        recusarDar('A minuta foi encaminhada ao CTGRIC e está só para leitura.', '55000');
      } else if (m.etapa === 'no_cig') {
        recusarDar('A minuta foi encaminhada ao CIG e está só para leitura.', '55000');
      } else if (m.etapa === 'aprovada_cig') {
        recusarDar('A minuta foi aprovada pelo CIG e aguarda a portaria; está só para leitura.', '55000');
      }
      const minuta = m;
      // Confere tudo ANTES de mudar (o banco desfaz a transação inteira na recusa).
      for (const c of lista) {
        if (!categorias.some((x) => x.id === c.categoriaId)) recusarDar(`a categoria ${c.categoriaId} não está no Quadro 2.`, '22023');
        if (!['baixo', 'moderado', 'pendente_dar'].includes(c.apetiteProposto)) {
          recusarDar('apetite proposto inválido: use baixo, moderado ou pendente_dar.', '22023');
        }
      }
      for (const c of lista) {
        const atual = minuta.categorias.find((x) => x.categoriaId === c.categoriaId)!;
        atual.apetiteProposto = c.apetiteProposto;
        // Sem `justificativa` (undefined), a que estava fica; '' apaga.
        if (c.justificativa !== undefined) atual.justificativa = c.justificativa.trim() || undefined;
      }
    },

    async encaminharMinutaDarCtgric(data) {
      exigirCgovDar();
      const m = minutaDarEmAndamento() ?? recusarDar('não há minuta da DAR em andamento.', 'P0002');
      exigirEtapaDar(m, 'minuta', 'encaminhar ao CTGRIC');
      const d = conferirDataDar(m, data, 'do encaminhamento ao CTGRIC');
      m.eventos.push(eventoDar(m.id, { tipo: 'encaminhada_ctgric', dataEvento: d }, quemSou().id));
      m.etapa = 'no_ctgric';
    },

    async registrarManifestacaoCtgricDar(p) {
      exigirCgovDar();
      const m = minutaDarEmAndamento() ?? recusarDar('não há minuta da DAR em andamento.', 'P0002');
      exigirEtapaDar(m, 'no_ctgric', 'registrar a manifestação do CTGRIC');
      exigirSemMudancaDar(m, p.ultimoEvento);
      if (!['favoravel', 'com_ressalvas', 'desfavoravel'].includes(p.resultado)) {
        recusarDar('resultado do CTGRIC inválido: use favoravel, com_ressalvas ou desfavoravel.', '22023');
      }
      const d = conferirDataDar(m, p.data, 'da manifestação do CTGRIC');
      m.eventos.push(
        eventoDar(m.id, { tipo: 'manifestacao_ctgric', dataEvento: d, resultado: p.resultado, observacao: p.observacao?.trim() || undefined }, quemSou().id),
      );
      // Favorável e desfavorável seguem para o CIG; com ressalvas, a CGOV ajusta primeiro.
      m.etapa = p.resultado === 'com_ressalvas' ? 'ressalvas' : 'no_cig';
    },

    async encaminharMinutaDarCig(data, ultimoEvento) {
      exigirCgovDar();
      const m = minutaDarEmAndamento() ?? recusarDar('não há minuta da DAR em andamento.', 'P0002');
      exigirEtapaDar(m, 'ressalvas', 'encaminhar ao CIG');
      exigirSemMudancaDar(m, ultimoEvento);
      const d = conferirDataDar(m, data, 'do encaminhamento ao CIG');
      m.eventos.push(eventoDar(m.id, { tipo: 'encaminhada_cig', dataEvento: d }, quemSou().id));
      m.etapa = 'no_cig';
    },

    async registrarDeliberacaoCigDar(p) {
      exigirCgovDar();
      const m = minutaDarEmAndamento() ?? recusarDar('não há minuta da DAR em andamento.', 'P0002');
      exigirEtapaDar(m, 'no_cig', 'registrar a deliberação do CIG');
      exigirSemMudancaDar(m, p.ultimoEvento);
      if (!['aprovada', 'reprovada'].includes(p.resultado)) recusarDar('resultado do CIG inválido: use aprovada ou reprovada.', '22023');
      const d = conferirDataDar(m, p.data, 'da deliberação do CIG');
      m.eventos.push(
        eventoDar(m.id, { tipo: 'deliberacao_cig', dataEvento: d, resultado: p.resultado, observacao: p.observacao?.trim() || undefined }, quemSou().id),
      );
      // Aprovada segue para a portaria; reprovada volta à CGOV (o apetite vigente não muda).
      m.etapa = p.resultado === 'aprovada' ? 'aprovada_cig' : 'minuta';
    },

    async registrarPortariaDar(p) {
      exigirCgovDar();
      const m =
        minutaDarEmAndamento() ??
        recusarDar('não há minuta aprovada pelo CIG aguardando portaria (a última já foi publicada). Atualize a página.', '55000');
      exigirEtapaDar(m, 'aprovada_cig', 'registrar a portaria');
      const numero = p.numero?.trim();
      if (!numero) recusarDar('informe o número da portaria.', '22023');
      const data = conferirDataDar(m, p.data, 'da portaria');
      const link = conferirLinkDar(p.link);
      m.portaria = { numero, dataPublicacao: data, link };
      m.eventos.push(eventoDar(m.id, { tipo: 'portaria_registrada', dataEvento: data }, quemSou().id));
      // O apetite passa a valer, só nas categorias que mudam (como o UPDATE da RPC).
      for (const c of m.categorias) {
        const cat = categorias.find((x) => x.id === c.categoriaId)!;
        if (cat.apetiteDeclarado !== c.apetiteProposto) aplicarApetiteNaMemoria(cat.id, c.apetiteProposto);
        cat.justificativaDar = c.justificativa ?? '';
      }
      m.etapa = 'publicada';
    },

    async retificarPortariaDar(p) {
      exigirCgovDar();
      const motivo = p.motivo?.trim();
      if (!motivo) recusarDar('informe o motivo da retificação.', '22023');
      const m = ultimaPublicadaDar();
      if (!m?.portaria) recusarDar('não há portaria da DAR publicada para retificar.', 'P0002');
      // A portaria que a pessoa viu ainda é a vigente? (igual à RPC)
      if (p.minutaNumero !== m.numero) {
        recusarDar(
          'a portaria vigente mudou desde que você abriu a tela. Atualize a página e confira qual portaria retificar.',
          '55000',
        );
      }
      const numero = p.numero?.trim();
      if (!numero) recusarDar('informe o número da portaria.', '22023');
      if (!p.data) recusarDar('informe a data da portaria.', '22023');
      if (!dataValida(p.data)) recusarDar('a data da portaria é inválida.', '22023');
      if (p.data > hojeEmBrasilia()) recusarDar('a data da portaria não pode ser futura.', '22023');
      const cig = m.eventos.filter((e) => e.tipo === 'deliberacao_cig' && e.resultado === 'aprovada').map((e) => e.dataEvento).sort().pop();
      if (cig && p.data < cig) recusarDar(`a data da portaria não pode ser anterior à deliberação do CIG (${dataBr(cig)}).`, '22023');
      // Nenhum passo de minuta POSTERIOR pode ficar antes da portaria corrigida (igual à RPC).
      const proximo = minutasDar
        .filter((x) => x.numero > m.numero)
        .flatMap((x) => x.eventos.map((e) => ({ data: e.dataEvento, numero: x.numero })))
        .sort((a, b) => a.data.localeCompare(b.data))[0];
      if (proximo && p.data > proximo.data) {
        recusarDar(
          `a data da portaria não pode ser posterior ao primeiro passo da minuta nº ${proximo.numero} (${dataBr(proximo.data)}).`,
          '22023',
        );
      }
      const link = conferirLinkDar(p.link);
      const antes = { ...m.portaria };
      const depois: DadosPortariaDar = { numero, dataPublicacao: p.data, link };
      if (antes.numero === depois.numero && antes.dataPublicacao === depois.dataPublicacao && (antes.link ?? '') === (depois.link ?? '')) {
        recusarDar('a retificação não muda nada: confira o número, a data e o link.', '22023');
      }
      m.portaria = depois;
      m.eventos.push(
        eventoDar(m.id, { tipo: 'portaria_retificada', dataEvento: hojeEmBrasilia(), antes, depois, motivo }, quemSou().id),
      );
    },

    /**
     * Na demonstração não há tabela de auditoria: a trilha é montada a partir
     * do histórico do fluxo (tabela 'historico_fluxo', operação INSERT),
     * do mais novo para o mais antigo, com o mesmo cursor do banco.
     */
    async lerAuditoria(f, limite = 50) {
      const eventos: EventoAuditoria[] = riscos.flatMap((r) =>
        r.historicoFluxo.map((h) => ({
          id: h.id,
          realizadoEm: h.criadoEm,
          tabela: 'historico_fluxo',
          operacao: 'INSERT' as const,
          quemNome: h.usuarioNome,
          quemPapel: String(h.usuarioPapel),
          codigoRadar: r.codigoRadar,
          anteriores: null,
          novos: { etapa: h.etapa, acao: h.acao, despacho_texto: h.despachoTexto ?? null },
        }))
      );
      // Ordem decrescente por data e, no empate, por id (ordem estável).
      const ordenados = eventos.sort(
        (a, b) => b.realizadoEm.localeCompare(a.realizadoEm) || b.id.localeCompare(a.id)
      );
      return copiar(
        ordenados
          .filter((e) => !f.de || e.realizadoEm >= f.de)
          .filter((e) => !f.ate || e.realizadoEm <= f.ate)
          .filter((e) => !f.tabela || e.tabela === f.tabela)
          .filter(
            (e) =>
              !f.antesDe ||
              e.realizadoEm < f.antesDe.em ||
              (e.realizadoEm === f.antesDe.em && e.id < f.antesDe.id)
          )
          .slice(0, limite)
      );
    },

    async lerAtividadeRecente(n) {
      const eventos: EventoFluxo[] = riscos.flatMap((r) =>
        r.historicoFluxo.map((h) => ({ ...h, usuarioPapel: String(h.usuarioPapel), riscoId: r.id, codigoRadar: r.codigoRadar }))
      );
      eventos.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || b.id.localeCompare(a.id));
      return copiar(eventos.slice(0, n));
    },
  };
  // Só para os testes: grava o apetite "como dono" (ver publicarDarParaTeste).
  GANCHOS_DE_TESTE.set(fonte, aplicarApetiteNaMemoria);
  return fonte;
}
