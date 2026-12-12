/**
 * ============================================================================
 * CONTRATO DA CAMADA DE DADOS (`src/services/dados/tipos.ts`)
 * ============================================================================
 *
 * EXPLICAÇÃO DIDÁTICA (PARA INICIANTES EM PROGRAMAÇÃO):
 * O RADAR tem duas "fontes" de dados:
 *   1. a de DEMONSTRAÇÃO (tudo na memória do navegador, sem banco);
 *   2. a do SUPABASE (o banco de verdade, com RLS, fluxo e trilha).
 *
 * A store (`riscosStore.ts`) não quer saber qual das duas está em uso. Ela só
 * conversa com uma `FonteDados`: uma "tomada" com o mesmo formato nas duas.
 * Este arquivo descreve essa tomada (a interface) e os tipos que entram e saem.
 * Não há lógica aqui — só o contrato.
 *
 * Regras que valem para TODAS as funções da interface:
 *   - todas são assíncronas (devolvem `Promise`);
 *   - em caso de falha, rejeitam com `ErroRadar` (mensagem já em português
 *     claro, pronta para a tela, e um `tipo`: permissao, estado, validacao…).
 *
 * Exemplo de uso (na store):
 *   const fonte = criarFonteDados(authStore.modo);
 *   const carteira = await fonte.carregarCarteira();
 *   await fonte.validar(risco.id, 'De acordo.');
 */
import type {
  AcoesFluxo,
  ApetiteDeclarado,
  CategoriaRisco,
  ControleExistente,
  FichaRisco,
  HistoricoFluxoItem,
  AlertaKri,
  ComunicacaoCgov,
  HipoteseComunicacao,
  IndicadorKri,
  MedicaoKri,
  ObjetoContexto,
  ProcessoCadeiaValor,
  RespostaTratamento5W2H,
  UnidadeOrganizacional,
} from '../../types/radar.types';

/**
 * Leitura nova de um KRI. `emAlerta` é aceito só por compatibilidade e IGNORADO:
 * o banco (e a demonstração) recalculam pelo limite do KRI.
 * Ex.: { dataMedicao: '2026-12-01', valorApurado: '65,5%' } -> valor_numerico 65.5
 */
export type NovaMedicaoKri = Omit<MedicaoKri, 'id' | 'emAlerta' | 'registradoEm'> & { emAlerta?: boolean };

/**
 * O que a tela manda para comunicar um fato à CGOV (LAC-04). A fonte manda ao banco
 * (RPC `enviar_comunicacao`) e NUNCA envia prazo nem situação: quem calcula é a visão.
 * Ex.: { unidadeId: 'u1', hipotese: 'V', dataCiencia: '2026-11-20', descricao: '...', riscoIds: ['r1'], supre: [] }
 */
export interface NovaComunicacao {
  unidadeId: string;
  hipotese: HipoteseComunicacao;
  dataCiencia: string;
  descricao: string;
  providencias?: string;
  documentoSei?: string;
  alertaId?: string;
  riscoIds: string[];
  supre: Array<'I' | 'II' | 'III'>;
}

/** Tudo o que as telas precisam ao abrir: riscos visíveis (com filhos) e listas de apoio. */
export interface Carteira {
  riscos: FichaRisco[];
  objetos: ObjetoContexto[];
  categorias: CategoriaRisco[];
  unidades: UnidadeOrganizacional[];
  processos: ProcessoCadeiaValor[];
  /**
   * KRIs que a pessoa lê mas que não têm NENHUM risco ligado à vista dela
   * (LAC-03, P-02). Ex.: o único risco do KRI foi excluído, mas o alerta dele
   * ainda não foi comunicado à CGOV (o banco não deixa apagar KRI com alerta).
   * O Monitoramento mostra esses KRIs quando têm alerta, para o alerta não
   * "sumir". Ausente = nenhum.
   */
  krisSemRisco?: IndicadorKri[];
}

/**
 * O que a tela manda para gravar uma ficha (criar ou alterar).
 *
 * Só campos de ENTRADA: os calculados (inerente, residual, classificação,
 * criticidade, fator, descrição padrão) NUNCA vão — quem calcula é o banco
 * (ou a calculadora, no modo demonstração).
 *
 * - `id` ausente = ficha nova; presente = alterar a ficha existente.
 * - Campo ausente (undefined) = "não mexer" (na criação: valor padrão).
 * - `null` nos textos opcionais = apagar o valor.
 * - Grupo de filhos ausente = não mexer no grupo; lista presente = a lista
 *   passa a ser exatamente esta (item sem id = novo; item que sumiu = apagado).
 */
export interface FichaParaSalvar {
  id?: string;
  objetoId: string;
  /** Só na criação: a CGOV grava a ficha como preliminar (Passo 0, Importar). */
  preliminarCgov?: boolean;

  responsavelRiscoNome?: string;
  causas?: string;
  eventoRisco?: string;
  consequencias?: string;
  objetivoAfetado?: string;
  categoriaId?: number;
  subcategoriaIntegridade?: string | null;
  testeIntegridadeAplicavel?: boolean;
  justificativaNaoIntegridade?: string | null;
  probabilidade?: FichaRisco['probabilidade'];
  justificativaProbabilidade?: string | null;
  impacto?: FichaRisco['impacto'];
  justificativaImpacto?: string | null;
  possuiEvidenciaControle?: boolean;
  nivelEficaciaControle?: FichaRisco['nivelEficaciaControle'];
  estrategiaPrincipal?: FichaRisco['estrategiaPrincipal'];

  controles?: Array<Omit<ControleExistente, 'id'> & { id?: string }>;
  /**
   * Textos opcionais da ação 5W2H aceitam `null` = "apagar o valor no banco".
   * Ex.: a pessoa limpa o "Por quê" → `justificativaPorQue: null`. (Se o campo
   * apenas sumisse, o banco entenderia "manter o valor antigo".)
   */
  respostas?: Array<
    Omit<RespostaTratamento5W2H, 'id' | 'justificativaPorQue' | 'localOnde' | 'custoQuanto'> & {
      id?: string;
      justificativaPorQue?: string | null;
      localOnde?: string | null;
      custoQuanto?: string | null;
    }
  >;
  /** As medições do KRI não passam por aqui (são do Monitoramento). */
  kris?: Array<Omit<IndicadorKri, 'id' | 'medicoes' | 'objetoId' | 'riscoIds'> & { id?: string; apenasLigar?: boolean }>;
}

/** Uma linha da trilha de auditoria (função `ler_auditoria` do banco). */
export interface EventoAuditoria {
  id: string;
  realizadoEm: string;
  tabela: string;
  operacao: 'INSERT' | 'UPDATE' | 'DELETE';
  /** null quando quem alterou foi o administrador do banco ("Sistema/administrador"). */
  quemNome: string | null;
  quemPapel: string | null;
  codigoRadar: string | null;
  anteriores: Record<string, unknown> | null;
  novos: Record<string, unknown> | null;
}

/**
 * Filtros da Auditoria. `antesDe` é o "cursor": a data e o id da última linha
 * já recebida (a próxima página começa logo depois dela).
 * Ex.: { de: '2026-11-01', tabela: 'riscos', antesDe: { em: '2026-11-10T10:00:00Z', id: 'abc' } }
 */
export interface FiltrosAuditoria {
  de?: string;
  ate?: string;
  tabela?: string;
  antesDe?: { em: string; id: string };
}

/** Um passo do fluxo de aprovação, com o código do risco (para a "atividade recente"). */
export interface EventoFluxo {
  id: string;
  riscoId: string;
  codigoRadar: string;
  etapa: HistoricoFluxoItem['etapa'];
  acao: HistoricoFluxoItem['acao'];
  usuarioNome: string;
  usuarioPapel: string;
  despachoTexto?: string;
  criadoEm: string;
}

// ---------------------------------------------------------------------------
// Rito da DAR (LAC-08): minuta → CTGRIC → CIG → portaria
// ---------------------------------------------------------------------------
/**
 * Etapa da minuta da DAR, na ordem do rito (migração 20261127001):
 *   minuta → no_ctgric → (ressalvas →) no_cig → aprovada_cig → publicada
 * Ex.: o CTGRIC se manifestou "com ressalvas" → 'ressalvas' (a CGOV ajusta e
 * encaminha ao CIG); o CIG reprovou → volta a 'minuta'.
 */
export type EtapaDar = 'minuta' | 'no_ctgric' | 'ressalvas' | 'no_cig' | 'aprovada_cig' | 'publicada';

/** Resultado da manifestação do CTGRIC. */
export type ResultadoCtgricDar = 'favoravel' | 'com_ressalvas' | 'desfavoravel';
/** Resultado da deliberação do CIG. */
export type ResultadoCigDar = 'aprovada' | 'reprovada';

/** Os dados da portaria (como estão, ou como ficaram depois de uma retificação). */
export interface DadosPortariaDar {
  numero: string;
  /** Data de publicação, 'aaaa-mm-dd'. */
  dataPublicacao: string;
  link?: string;
}

/**
 * Um passo do rito (tabela `dar_rito_eventos`, imutável). É o histórico da P-10
 * e a linha do tempo da P-01.
 * Ex.: { tipo: 'portaria_retificada', dataEvento: '2026-11-27', motivo: 'Data errada.',
 *        antes: { numero: '1/2026', dataPublicacao: '2026-11-20' }, depois: { ..., dataPublicacao: '2026-11-19' } }
 */
export interface EventoRitoDar {
  id: number;
  tipo:
    | 'encaminhada_ctgric'
    | 'manifestacao_ctgric'
    | 'encaminhada_cig'
    | 'deliberacao_cig'
    | 'portaria_registrada'
    | 'portaria_retificada';
  dataEvento: string;
  resultado?: ResultadoCtgricDar | ResultadoCigDar;
  observacao?: string;
  antes?: DadosPortariaDar;
  depois?: DadosPortariaDar;
  motivo?: string;
  /** Quem registrou (id do usuário; no rito, sempre a CGOV). */
  registradoPor?: string;
  registradoEm: string;
}

/** O apetite PROPOSTO de uma categoria na minuta (o vigente fica na categoria). */
export interface CategoriaMinutaDar {
  categoriaId: number;
  apetiteProposto: ApetiteDeclarado;
  justificativa?: string;
}

/**
 * A situação do rito (visão `dar_situacao`): a minuta em andamento ou, se não
 * houver, a última publicada; as datas da rodada atual; a portaria desta minuta e
 * a portaria VIGENTE; e o prazo de 10 dias úteis, só na etapa 'ressalvas'.
 * Ex.: { minutaNumero: 2, etapa: 'ressalvas', diaPrazo: 4, dentroPrazo: true,
 *        portariaVigenteNumero: '000/2025 (exemplo)', ... }
 */
export interface SituacaoDar {
  minutaId: string;
  minutaNumero: number;
  etapa: EtapaDar;
  dataEncaminhadaCtgric?: string;
  dataManifestacaoCtgric?: string;
  resultadoCtgric?: ResultadoCtgricDar;
  dataEncaminhadaCig?: string;
  dataDeliberacaoCig?: string;
  resultadoCig?: ResultadoCigDar;
  /** Data da ÚLTIMA reprovação pelo CIG desta minuta (as datas acima são só da rodada atual). */
  dataReprovacaoCig?: string;
  /** Observação registrada nessa reprovação (ex.: "Rever a categoria 2."). */
  observacaoReprovacaoCig?: string;
  /**
   * Id do último passo do rito desta minuta (0 se ainda não houve). Vem na mesma consulta que a
   * etapa; é o "o que eu vi" que o registro do CTGRIC e do CIG devolve ao banco.
   */
  ultimoEventoId: number;
  portariaNumero?: string;
  portariaData?: string;
  portariaLink?: string;
  /** Dias úteis desde a manifestação do CTGRIC (só na etapa 'ressalvas'). */
  diaPrazo?: number;
  /** diaPrazo <= 10 (só na etapa 'ressalvas'). Passar de 10 é aviso, não bloqueio. */
  dentroPrazo?: boolean;
  /** Número da MINUTA da portaria vigente: a P-10 o devolve ao retificar, para a RPC saber qual portaria a pessoa viu. */
  portariaVigenteMinuta?: number;
  portariaVigenteNumero?: string;
  portariaVigenteData?: string;
  portariaVigenteLink?: string;
  categorias: CategoriaMinutaDar[];
  eventos: EventoRitoDar[];
}

/** O que a P-10 manda para registrar a portaria. Ex.: { numero: '12/2026', data: '2026-11-27' } */
export interface NovaPortariaDar {
  numero: string;
  /** 'aaaa-mm-dd'; nem futura nem anterior à deliberação do CIG. */
  data: string;
  link?: string;
}

/** A "tomada" comum às duas fontes (demonstração e Supabase). */
export interface FonteDados {
  /** Riscos do alcance da pessoa (com filhos), objetos, categorias, unidades e processos. */
  carregarCarteira(): Promise<Carteira>;
  /** Relê um risco. `null` = não existe OU está fora do alcance (sem dizer qual). */
  relerRisco(id: string): Promise<FichaRisco | null>;
  /** O que a pessoa logada pode fazer com cada risco (ids desconhecidos são ignorados). */
  acoesNoFluxo(ids: string[]): Promise<AcoesFluxo[]>;
  /** Ids dos objetos em que a pessoa pode criar risco (seletor do "Novo risco"). */
  objetosOndeGravo(): Promise<string[]>;

  salvarFicha(f: FichaParaSalvar): Promise<{ id: string; codigoRadar: string }>;
  excluirRisco(id: string): Promise<void>;

  // Fluxo de aprovação (Aprovação em 1 Clique):
  enviar(id: string): Promise<void>;
  assumir(id: string): Promise<void>;
  validar(id: string, parecer?: string): Promise<void>;
  homologar(id: string, parecer?: string): Promise<void>;
  devolver(id: string, motivo: string): Promise<void>;

  // Monitoramento (não reabre o risco aprovado):
  /**
   * LAC-03: manda `valorNumerico` (ou o número lido de `valorApurado`, com vírgula
   * decimal aceita) e NUNCA `emAlerta`: quem decide se passou do limite é o banco.
   */
  registrarMedicao(kriId: string, m: NovaMedicaoKri): Promise<void>;
  /** Alertas dos KRIs que a pessoa enxerga (visão `alertas_kri_situacao`; a RLS limita o alcance). */
  listarAlertasKri(): Promise<AlertaKri[]>;
  /**
   * Releitura LEVE dos KRIs sem nenhum risco ligado à vista (o mesmo `krisSemRisco` da
   * carteira), para depois de excluir um risco ou desligar um KRI, sem reler tudo.
   * Ex.: o único risco do KRI "% de autos revisados" foi excluído e o alerta dele ainda
   * não foi comunicado → o KRI volta nesta lista e o Monitoramento continua mostrando-o.
   */
  listarKrisSemRisco(): Promise<IndicadorKri[]>;

  // Comunicações à CGOV (LAC-04): imutáveis; só a ciência da CGOV muda, uma única vez.
  /** Comunicações do alcance da pessoa (visão `comunicacoes_cgov_situacao`, com os riscos ligados). */
  listarComunicacoes(): Promise<ComunicacaoCgov[]>;
  /** Grava a comunicação e devolve o id novo. Com `alertaId`, encerra o alerta do KRI. */
  enviarComunicacao(d: NovaComunicacao): Promise<string>;
  /** Só a CGOV, uma vez por comunicação. */
  registrarCiencia(id: string, observacao?: string): Promise<void>;
  atualizarStatusTratamento(respostaId: string, status: RespostaTratamento5W2H['statusExecucao']): Promise<void>;

  // Objetos de gestão de riscos:
  salvarObjeto(o: Partial<ObjetoContexto> & { nomeObjeto: string; unidadeId: string }): Promise<ObjetoContexto>;
  reatribuirObjeto(objetoId: string, novaUnidadeId: string): Promise<void>;

  // Rito da DAR (LAC-08). Só a CGOV grava; todos com perfil leem.
  /** A situação do rito, com as categorias da minuta e os eventos. `null` = não há minuta nenhuma. */
  lerSituacaoDar(): Promise<SituacaoDar | null>;
  /**
   * O histórico de TODAS as portarias (registros e retificações, de todas as minutas), do
   * mais antigo ao mais novo. A P-10 o mostra mesmo quando já há uma minuta nova em andamento
   * (a `situacao` só traz os eventos de uma minuta).
   */
  lerHistoricoPortariaDar(): Promise<EventoRitoDar[]>;
  /** Cria a minuta (se não houver) ou atualiza a que está em andamento (etapas 'minuta' e 'ressalvas'). */
  salvarMinutaDar(categorias: CategoriaMinutaDar[]): Promise<void>;
  /** 'minuta' → 'no_ctgric'. `data` = 'aaaa-mm-dd', não futura. */
  encaminharMinutaDarCtgric(data: string): Promise<void>;
  /**
   * P-05: registra o que o CTGRIC decidiu. 'no_ctgric' → 'ressalvas' (com ressalvas) ou 'no_cig'
   * (favorável ou desfavorável: o CIG decide mesmo com manifestação desfavorável).
   * `data` = 'aaaa-mm-dd', não futura nem anterior ao passo anterior. Observação opcional.
   * `ultimoEvento` (nas 3 operações do CTGRIC e do CIG) = id do último passo do rito que a pessoa
   * viu na tela; se o rito andou depois disso, a gravação é recusada.
   * Ex.: registrarManifestacaoCtgricDar({ resultado: 'com_ressalvas', data: '2026-12-15', observacao: 'Rever Integridade.' })
   */
  registrarManifestacaoCtgricDar(p: { resultado: ResultadoCtgricDar; data: string; observacao?: string; ultimoEvento: number }): Promise<void>;
  /** P-05: 'ressalvas' → 'no_cig', depois de a CGOV incorporar as ressalvas do CTGRIC. `data` = 'aaaa-mm-dd'. */
  encaminharMinutaDarCig(data: string, ultimoEvento: number): Promise<void>;
  /**
   * P-05: registra o que o CIG decidiu. 'no_cig' → 'aprovada_cig' ou, se reprovada, volta a 'minuta'
   * (ajuste em 30 dias, F3.13, sem contador). NÃO muda o apetite vigente: só a portaria muda.
   */
  registrarDeliberacaoCigDar(p: { resultado: ResultadoCigDar; data: string; observacao?: string; ultimoEvento: number }): Promise<void>;
  /** 'aprovada_cig' → 'publicada'. É aqui que o apetite passa a valer (e os riscos são reavaliados). */
  registrarPortariaDar(p: NovaPortariaDar): Promise<void>;
  /** Corrige a última portaria publicada, com motivo. NÃO muda o apetite nem a criticidade. */
  retificarPortariaDar(p: NovaPortariaDar & { motivo: string; minutaNumero: number }): Promise<void>;

  // Leituras de histórico:
  lerAuditoria(f: FiltrosAuditoria, limite?: number): Promise<EventoAuditoria[]>;
  lerAtividadeRecente(n: number): Promise<EventoFluxo[]>;
}
