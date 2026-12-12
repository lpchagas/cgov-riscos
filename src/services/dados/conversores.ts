/**
 * ============================================================================
 * CONVERSORES BANCO ⇄ FRONT (`src/services/dados/conversores.ts`)
 * ============================================================================
 *
 * EXPLICAÇÃO DIDÁTICA (PARA INICIANTES EM PROGRAMAÇÃO):
 * O banco (PostgreSQL) dá nomes de coluna em "snake_case" (`nivel_residual`)
 * e usa `null` para "sem valor". O front (TypeScript) usa "camelCase"
 * (`nivelResidual`) e prefere "campo ausente" (`undefined`).
 *
 * Aqui ficam funções PURAS que traduzem de um lado para o outro:
 *   - recebem dados, devolvem dados (não chamam o banco nem mexem na tela);
 *   - por isso são fáceis de testar (tests/unit/conversores.spec.ts).
 *
 * Regra de ouro: estes conversores NÃO recalculam o risco. O que é calculado
 * (inerente, residual, classificação, criticidade) vem GRAVADO pelo banco e é
 * apenas copiado. E na volta (`fichaParaJson`) os campos calculados nunca vão.
 *
 * Exemplo:
 *   riscoDoBanco({ nivel_residual: 12, status_fluxo: 'aprovado', ... }, filhos)
 *     -> { nivelResidual: 12, statusFluxo: 'aprovado', ... }
 */
import type {
  AcoesFluxo,
  CategoriaRisco,
  ControleExistente,
  FichaRisco,
  HistoricoFluxoItem,
  AlertaKri,
  ComunicacaoCgov,
  IndicadorKri,
  MedicaoKri,
  ObjetoContexto,
  ProcessoCadeiaValor,
  RespostaTratamento5W2H,
  UnidadeOrganizacional,
} from '../../types/radar.types';
import { mesmaDefinicaoKri } from '../../utils/travaRiscoCritico';
import {
  existeControleNoTexto,
  textoDoControleSemMarcador,
  type LinhaImportadaSkill,
} from '../../utils/importadorSkillMarkdown';
import type {
  CategoriaMinutaDar,
  DadosPortariaDar,
  EventoAuditoria,
  EventoFluxo,
  EventoRitoDar,
  FichaParaSalvar,
  SituacaoDar,
} from './tipos';

/** Uma linha qualquer vinda do banco (as chaves são os nomes das colunas). */
export type LinhaBanco = Record<string, unknown>;

// ---------------------------------------------------------------------------
// PEQUENOS AJUDANTES DE LEITURA
// ---------------------------------------------------------------------------
// Cada coluna pode chegar como texto, número, booleano ou null. Estes
// ajudantes dizem "o que fazer com o null" em um lugar só.

/** Texto obrigatório: null vira ''. */
const texto = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/** Texto opcional: null vira undefined (campo "ausente" no front). */
const textoOpcional = (v: unknown): string | undefined =>
  v === null || v === undefined ? undefined : String(v);

/** Texto que pode ser null no front (ex.: `processoId: string | null`). */
const textoOuNulo = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

/**
 * Número. O PostgREST manda colunas `numeric` às vezes como texto ("12.00"):
 * `Number("12.00")` = 12. Ex.: nivel_residual "10.20" -> 10.2.
 */
const numero = (v: unknown): number => Number(v ?? 0);

const booleano = (v: unknown): boolean => v === true;

// ---------------------------------------------------------------------------
// LINHAS SIMPLES (unidade, categoria, processo, objeto)
// ---------------------------------------------------------------------------

/** Linha de `unidades` -> `UnidadeOrganizacional`. */
export function unidadeDoBanco(l: LinhaBanco): UnidadeOrganizacional {
  return {
    id: texto(l.id),
    sigla: texto(l.sigla),
    nome: texto(l.nome),
    tipo: texto(l.tipo) as UnidadeOrganizacional['tipo'],
    unidadePaiId: textoOpcional(l.unidade_pai_id),
    ativa: l.ativa !== false, // coluna NOT NULL DEFAULT true
  };
}

/**
 * Linha de `categorias_risco` -> `CategoriaRisco`.
 * (As subcategorias do Quadro 3 não vêm mais aqui: desde a migração
 * 20261122001 elas ficam na tabela `subcategorias_risco`.)
 */
export function categoriaDoBanco(l: LinhaBanco): CategoriaRisco {
  return {
    id: numero(l.id),
    nome: texto(l.nome),
    descricaoNormativa: texto(l.descricao_normativa),
    apetiteDeclarado: (textoOpcional(l.apetite_declarado) ?? 'pendente_dar') as CategoriaRisco['apetiteDeclarado'],
    justificativaDar: texto(l.justificativa_dar),
  };
}

/** Linha de `processos_cadeia_valor` -> `ProcessoCadeiaValor`. */
export function processoDoBanco(l: LinhaBanco): ProcessoCadeiaValor {
  return {
    id: texto(l.id),
    procId: texto(l.proc_id),
    nome: texto(l.nome),
    macroprocesso: textoOuNulo(l.macroprocesso),
    ativo: l.ativo !== false,
    unidadeSupervisoraId: textoOuNulo(l.unidade_supervisora_id),
  };
}

/**
 * Linha de `objetos_contexto` -> `ObjetoContexto`.
 *
 * A tabela só guarda o `processo_id` e o `unidade_id`. Para mostrar o nome do
 * processo e as marcas "processo inativo" / "unidade inativa", quem chama
 * passa o processo e a unidade já convertidos (achados pelo id).
 * Ex.: objetoDoBanco(linha, { processo, unidade })
 */
export function objetoDoBanco(
  l: LinhaBanco,
  apoio: { processo?: ProcessoCadeiaValor | null; unidade?: UnidadeOrganizacional | null }
): ObjetoContexto {
  const processoId = textoOuNulo(l.processo_id);
  // Só usa o processo informado se ele for mesmo o do objeto.
  const processo = processoId && apoio.processo?.id === processoId ? apoio.processo : null;
  return {
    id: texto(l.id),
    tipoObjeto: texto(l.tipo_objeto) as ObjetoContexto['tipoObjeto'],
    nomeObjeto: texto(l.nome_objeto),
    unidadeId: texto(l.unidade_id),
    macroprocessoSupervisorId: textoOuNulo(l.macroprocesso_supervisor_id),
    diretoriaId: textoOuNulo(l.diretoria_id),
    processoId,
    processoNome: processo ? processo.nome : null,
    processoAtivo: processo ? processo.ativo : null,
    // Sem a unidade em mãos, supomos ativa (a lista de unidades vem do mesmo carregamento).
    unidadeAtiva: apoio.unidade ? apoio.unidade.ativa : true,
    objetivoEstrategicoAssociado: texto(l.objetivo_estrategico_associado),
    insumosPrincipais: texto(l.insumos_principais),
    entregasPrincipais: texto(l.entregas_principais),
    partesInteressadas: texto(l.partes_interessadas),
    cicloAno: numero(l.ciclo_ano),
  };
}

// ---------------------------------------------------------------------------
// FILHOS DO RISCO
// ---------------------------------------------------------------------------

function controleDoBanco(l: LinhaBanco): ControleExistente {
  return {
    id: texto(l.id),
    descricaoControle: texto(l.descricao_controle),
    evidenciaFuncionamento: texto(l.evidencia_funcionamento),
    possuiEvidenciaComprovada: booleano(l.possui_evidencia_comprovada),
    desenhoAdequado: booleano(l.desenho_adequado),
    operacaoComprovada: booleano(l.operacao_comprovada),
  };
}

function respostaDoBanco(l: LinhaBanco): RespostaTratamento5W2H {
  return {
    id: texto(l.id),
    estrategia: texto(l.estrategia) as RespostaTratamento5W2H['estrategia'],
    acaoOQue: texto(l.acao_o_que),
    justificativaPorQue: textoOpcional(l.justificativa_por_que),
    localOnde: textoOpcional(l.local_onde),
    responsavelQuem: texto(l.responsavel_quem),
    prazoQuando: texto(l.prazo_quando), // DATE chega como 'AAAA-MM-DD'
    procedimentoComo: texto(l.procedimento_como),
    custoQuanto: textoOpcional(l.custo_quanto),
    statusExecucao: texto(l.status_execucao) as RespostaTratamento5W2H['statusExecucao'],
  };
}

/**
 * Coluna `numeric` -> número, ou undefined quando é NULL. O PostgREST pode mandar
 * `numeric` como texto ('70'); o zero é um número válido (não vira undefined).
 * Ex.: '70' -> 70; 0 -> 0; null -> undefined
 */
const numeroOpcional = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

function medicaoDoBanco(l: LinhaBanco): MedicaoKri {
  return {
    id: texto(l.id),
    dataMedicao: texto(l.data_medicao),
    valorApurado: texto(l.valor_apurado),
    valorNumerico: numeroOpcional(l.valor_numerico),
    emAlerta: booleano(l.em_alerta),
    observacao: textoOpcional(l.observacao),
    // Carimbo de quando a leitura entrou no sistema (D-5: "comunicado" vale até a próxima leitura).
    registradoEm: textoOpcional(l.criado_em),
  };
}

/**
 * Linha de `indicadores_kri` -> `IndicadorKri`.
 *
 * LAC-03: o KRI é do OBJETO (`objeto_id`) e pode servir a vários riscos do mesmo
 * objeto (tabela `kri_riscos`); `riscoIds` traz os riscos ligados que a pessoa
 * VÊ (a RLS esconde os demais) e `totalRiscos`, quando informado, o total real.
 * Os campos de texto e a periodicidade aceitam NULL no banco: aqui NULL (ou texto
 * vazio) vira `undefined`, nunca "" nem uma periodicidade inventada.
 * Ex.: { limite_alerta: null } -> limiteAlerta: undefined
 */
function kriDoBanco(l: LinhaBanco, medicoes: LinhaBanco[], riscoIds: string[], totalRiscos?: number): IndicadorKri {
  const opcional = (v: unknown): string | undefined => {
    const t = textoOpcional(v);
    return t === undefined || t === '' ? undefined : t;
  };
  return {
    id: texto(l.id),
    objetoId: texto(l.objeto_id),
    riscoIds,
    ...(totalRiscos !== undefined ? { totalRiscos } : {}),
    nomeIndicador: texto(l.nome_indicador),
    formulaCalculo: opcional(l.formula_calculo),
    fonteDados: opcional(l.fonte_dados),
    periodicidade: opcional(l.periodicidade) as IndicadorKri['periodicidade'],
    metaAlvo: opcional(l.meta_alvo),
    limiteAlerta: opcional(l.limite_alerta),
    // LAC-03: limite numérico (operador + valor + unidade). NULL no banco = "a converter".
    limiteOperador: opcional(l.limite_operador) as IndicadorKri['limiteOperador'],
    limiteValor: numeroOpcional(l.limite_valor),
    limiteUnidade: opcional(l.limite_unidade),
    responsavelMedicao: opcional(l.responsavel_medicao),
    // Só as medições DESTE KRI, da mais recente para a mais antiga.
    medicoes: medicoes
      .filter((m) => texto(m.kri_id) === texto(l.id))
      .map(medicaoDoBanco)
      .sort((a, b) => b.dataMedicao.localeCompare(a.dataMedicao)),
  };
}

/**
 * Linha da visão `alertas_kri_situacao` -> `AlertaKri`. Os prazos (vence_em,
 * dia_atual, vencido, dias_uteis_vencido) já vêm calculados pelo banco.
 * Ex.: { ciencia_em: '2026-11-19', vence_em: '2026-12-04', dia_atual: 3 } -> diaAtual: 3
 */
export function alertaKriDoBanco(l: LinhaBanco): AlertaKri {
  return {
    id: texto(l.id),
    kriId: texto(l.kri_id),
    cienciaEm: texto(l.ciencia_em),
    venceEm: texto(l.vence_em),
    diaAtual: Number(l.dia_atual),
    vencido: booleano(l.vencido),
    diasUteisVencido: Number(l.dias_uteis_vencido),
    encerradoEm: textoOpcional(l.encerrado_em),
    comunicacaoId: textoOpcional(l.comunicacao_id),
  };
}

/**
 * Linha da visão `comunicacoes_cgov_situacao` (+ ids dos riscos de `comunicacoes_riscos`)
 * -> `ComunicacaoCgov`. O prazo, o `vence_em` e a situação já vêm calculados pelo banco.
 * Ex.: { hipotese: 'V', data_ciencia: '2026-11-19', prazo_dias_uteis: 1, situacao: 'nova' }
 *      -> { hipotese: 'V', dataCiencia: '2026-11-19', prazoDiasUteis: 1, situacao: 'nova' }
 */
export function comunicacaoDoBanco(l: LinhaBanco, riscoIds: string[]): ComunicacaoCgov {
  return {
    id: texto(l.id),
    unidadeId: texto(l.unidade_id),
    hipotese: texto(l.hipotese) as ComunicacaoCgov['hipotese'],
    supre: (Array.isArray(l.supre) ? l.supre.map(texto) : []) as ComunicacaoCgov['supre'],
    dataCiencia: texto(l.data_ciencia),
    comunicadaEm: texto(l.comunicada_em),
    descricao: texto(l.descricao),
    providencias: textoOpcional(l.providencias),
    documentoSei: textoOpcional(l.documento_sei),
    alertaId: textoOpcional(l.alerta_id),
    riscoIds,
    prazoDiasUteis: Number(l.prazo_dias_uteis),
    noPrazo: booleano(l.no_prazo),
    venceEm: texto(l.vence_em),
    situacao: texto(l.situacao) === 'ciencia_registrada' ? 'ciencia_registrada' : 'nova',
    cienciaCgovEm: textoOpcional(l.ciencia_cgov_em),
    observacaoCgov: textoOpcional(l.observacao_cgov),
  };
}

/**
 * KRI sem nenhum risco ligado à vista da pessoa (P-02: o Monitoramento ainda
 * mostra o alerta dele). Mesma conversão do KRI ligado, com `riscoIds` vazio.
 * Ex.: kriSemRiscoDoBanco({ id: 'k2', ... }, medicoes, 0) -> { id: 'k2', riscoIds: [], totalRiscos: 0, ... }
 */
export function kriSemRiscoDoBanco(l: LinhaBanco, medicoes: LinhaBanco[], totalRiscos?: number): IndicadorKri {
  return kriDoBanco(l, medicoes, [], totalRiscos);
}

/** Linha de `historico_fluxo` -> `HistoricoFluxoItem`. */
export function historicoDoBanco(l: LinhaBanco): HistoricoFluxoItem {
  return {
    id: texto(l.id),
    etapa: texto(l.etapa) as HistoricoFluxoItem['etapa'],
    acao: texto(l.acao) as HistoricoFluxoItem['acao'],
    usuarioNome: texto(l.usuario_nome),
    usuarioPapel: texto(l.usuario_papel),
    despachoTexto: textoOpcional(l.despacho_texto),
    criadoEm: texto(l.criado_em),
  };
}

/** Linha de `historico_fluxo` + código do risco -> `EventoFluxo` ("atividade recente"). */
export function eventoFluxoDoBanco(l: LinhaBanco, codigoRadar: string): EventoFluxo {
  return { ...historicoDoBanco(l), riscoId: texto(l.risco_id), codigoRadar };
}

/**
 * Ordem do histórico: pela coluna `sequencia` (dada pelo banco; dentro de uma
 * transação, `criado_em` empata). Sem `sequencia`, usa `criado_em`.
 */
function compararHistorico(a: LinhaBanco, b: LinhaBanco): number {
  if (a.sequencia !== undefined && a.sequencia !== null && b.sequencia !== undefined && b.sequencia !== null) {
    return numero(a.sequencia) - numero(b.sequencia);
  }
  return texto(a.criado_em).localeCompare(texto(b.criado_em));
}

// ---------------------------------------------------------------------------
// O RISCO COMPLETO
// ---------------------------------------------------------------------------

/**
 * Os "filhos" e o apoio que acompanham uma linha de `riscos`.
 * A fonte Supabase lê cada tabela separadamente (paginada) e passa aqui só as
 * linhas deste risco — mas, por segurança, filtramos de novo por `risco_id`.
 */
export interface FilhosRiscoBanco {
  /** Objeto já convertido (dá a unidade dona e o nome do objeto). */
  objeto?: ObjetoContexto | null;
  /** Categoria já convertida (dá o nome e o apetite da DAR). */
  categoria?: CategoriaRisco | null;
  controles?: LinhaBanco[];
  respostas?: LinhaBanco[];
  /** KRIs (linhas de `indicadores_kri`) que podem ser deste risco; quem decide é `kriRiscos`. */
  kris?: LinhaBanco[];
  /** Ligações KRI <-> risco (`kri_riscos`): as que a pessoa vê, para montar `riscoIds`. */
  kriRiscos?: LinhaBanco[];
  /** Total real de riscos de cada KRI (função `kri_total_riscos`), para `totalRiscos`. */
  totaisKri?: Map<string, number>;
  /** Medições de qualquer KRI deste risco (agrupadas por `kri_id`). */
  medicoes?: LinhaBanco[];
  historico?: LinhaBanco[];
}

/**
 * Frase "Mostre a Conta" montada com os valores GRAVADOS (sem refazer a conta).
 * O banco não guarda a memória de cálculo; a tela precisa dela para explicar.
 * Ex.: "P=4 e I=5 → Inerente = 24 (Extremo, Quadro 7) × Fator 0.5 (Forte, com
 *       evidência comprovada, Quadro 6) = Residual 12 (Alto, Quadro 8) → Crítico
 *       frente à DAR (baixo): SIM"
 */
function memoriaDosValoresGravados(f: Omit<FichaRisco, 'memoriaCalculo'>, apetite: string): string {
  const evidencia = f.possuiEvidenciaControle ? 'com evidência comprovada' : 'sem evidência comprovada';
  return (
    `P=${f.probabilidade} e I=${f.impacto} → Inerente = ${f.nivelInerente} (${f.classificacaoInerente}, Quadro 7)` +
    ` × Fator ${f.fatorControle} (${f.nivelEficaciaControle}, ${evidencia}, Quadro 6)` +
    ` = Residual ${f.nivelResidual} (${f.classificacaoResidual}, Quadro 8)` +
    ` → Crítico frente à DAR (${apetite}): ${f.statusCritico.toUpperCase()}`
  );
}

/** Linha de `riscos` + filhos -> `FichaRisco` completa. */
export function riscoDoBanco(l: LinhaBanco, filhos: FilhosRiscoBanco): FichaRisco {
  const id = texto(l.id);
  const doRisco = (linhas?: LinhaBanco[]) => (linhas ?? []).filter((x) => x.risco_id === undefined || texto(x.risco_id) === id);

  // KRIs ligados a ESTE risco (via `kri_riscos`). O mesmo KRI aparece em cada risco ligado,
  // com o mesmo id e a lista completa de riscos (`riscoIds`).
  const ligacoes = filhos.kriRiscos ?? [];
  const idsDosKrisDoRisco = new Set(ligacoes.filter((x) => texto(x.risco_id) === id).map((x) => texto(x.kri_id)));
  const krisDoRisco = (filhos.kris ?? [])
    .filter((k) => idsDosKrisDoRisco.has(texto(k.id)))
    .map((k) =>
      kriDoBanco(
        k,
        filhos.medicoes ?? [],
        ligacoes
          .filter((x) => texto(x.kri_id) === texto(k.id))
          .map((x) => texto(x.risco_id))
          .sort(),
        filhos.totaisKri?.get(texto(k.id)),
      ),
    );

  const base: Omit<FichaRisco, 'memoriaCalculo'> = {
    id,
    codigoRadar: texto(l.codigo_radar),
    objetoId: texto(l.objeto_id),
    unidadeId: filhos.objeto?.unidadeId ?? '',
    atualizadoEm: textoOuNulo(l.atualizado_em),
    nomeObjetoCache: filhos.objeto?.nomeObjeto,
    responsavelRiscoNome: texto(l.responsavel_risco_nome),

    causas: texto(l.causas),
    eventoRisco: texto(l.evento_risco),
    consequencias: texto(l.consequencias),
    objetivoAfetado: texto(l.objetivo_afetado),
    descricaoPadrao: texto(l.descricao_padrao),

    categoriaId: numero(l.categoria_id),
    categoriaNome: filhos.categoria?.nome ?? '',
    subcategoriaIntegridade: textoOpcional(l.subcategoria_integridade),
    testeIntegridadeAplicavel: booleano(l.teste_integridade_aplicavel),
    justificativaNaoIntegridade: textoOpcional(l.justificativa_nao_integridade),

    probabilidade: numero(l.probabilidade) as FichaRisco['probabilidade'],
    justificativaProbabilidade: textoOpcional(l.justificativa_probabilidade),
    impacto: numero(l.impacto) as FichaRisco['impacto'],
    justificativaImpacto: textoOpcional(l.justificativa_impacto),
    nivelInerente: numero(l.nivel_inerente),
    classificacaoInerente: texto(l.classificacao_inerente) as FichaRisco['classificacaoInerente'],

    possuiEvidenciaControle: booleano(l.possui_evidencia_controle),
    nivelEficaciaControle: texto(l.nivel_eficacia_controle) as FichaRisco['nivelEficaciaControle'],
    fatorControle: numero(l.fator_controle) as FichaRisco['fatorControle'],
    nivelResidual: numero(l.nivel_residual),
    classificacaoResidual: texto(l.classificacao_residual) as FichaRisco['classificacaoResidual'],
    statusCritico: texto(l.status_critico) as FichaRisco['statusCritico'],
    isCritico: booleano(l.is_critico),

    origemPreliminarCgov: booleano(l.origem_preliminar_cgov),
    statusFluxo: texto(l.status_fluxo) as FichaRisco['statusFluxo'],
    estrategiaPrincipal: texto(l.estrategia_principal) as FichaRisco['estrategiaPrincipal'],

    controlesExistentes: doRisco(filhos.controles).map(controleDoBanco),
    respostasTratamento: doRisco(filhos.respostas).map(respostaDoBanco),
    kris: krisDoRisco,
    historicoFluxo: [...doRisco(filhos.historico)].sort(compararHistorico).map(historicoDoBanco),
  };

  return { ...base, memoriaCalculo: memoriaDosValoresGravados(base, filhos.categoria?.apetiteDeclarado ?? '—') };
}

// ---------------------------------------------------------------------------
// RPCs DE LEITURA (acoes_no_fluxo, ler_auditoria)
// ---------------------------------------------------------------------------

/** Linha de `acoes_no_fluxo` -> `AcoesFluxo`. */
export function acoesDoBanco(l: LinhaBanco): AcoesFluxo {
  return {
    riscoId: texto(l.risco_id),
    podeEnviar: booleano(l.pode_enviar),
    podeAssumir: booleano(l.pode_assumir),
    podeValidar: booleano(l.pode_validar),
    podeHomologar: booleano(l.pode_homologar),
    podeDevolver: booleano(l.pode_devolver),
    devolucaoCgov: booleano(l.devolucao_cgov),
    podeEditar: booleano(l.pode_editar),
    podeExcluir: booleano(l.pode_excluir),
    motivo: textoOuNulo(l.motivo),
  };
}

const comoObjeto = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Linha de `ler_auditoria` -> `EventoAuditoria`. */
export function eventoAuditoriaDoBanco(l: LinhaBanco): EventoAuditoria {
  return {
    id: texto(l.id),
    realizadoEm: texto(l.realizado_em),
    tabela: texto(l.tabela_afetada),
    operacao: texto(l.operacao).toUpperCase() as EventoAuditoria['operacao'],
    quemNome: textoOuNulo(l.quem_nome),
    quemPapel: textoOuNulo(l.quem_papel),
    codigoRadar: textoOuNulo(l.codigo_radar),
    anteriores: comoObjeto(l.dados_anteriores),
    novos: comoObjeto(l.dados_novos),
  };
}

/**
 * Colunas de `riscos` que o BANCO calcula (spec §5.3, "Recalculado pela DAR").
 * `memoria_calculo` e `descricao_padrao` entram porque também são derivadas
 * (a descrição padrão é montada pelo gatilho a partir das causas/evento/...).
 */
const COLUNAS_CALCULADAS = new Set([
  'nivel_inerente',
  'classificacao_inerente',
  'fator_controle',
  'nivel_eficacia_controle',
  'nivel_residual',
  'classificacao_residual',
  'status_critico',
  'is_critico',
  'atualizado_em',
  'memoria_calculo',
  'descricao_padrao',
]);

/**
 * Uma alteração em `riscos` em que SÓ mudaram colunas calculadas não pode ter
 * vindo da ficha (nenhum campo de entrada mudou): foi o banco recalculando,
 * por exemplo depois de a CGOV mudar a DAR. A Auditoria mostra "recalculado
 * pela DAR", nunca "ficha editada".
 *
 * Ex.: só status_critico 'sim'→'nao' e atualizado_em mudaram -> true
 *      causas mudou (mesmo junto com status_critico)          -> false
 *      nada mudou, ou falta um dos lados                       -> false
 */
export function soCamposCalculadosMudaram(
  anteriores: Record<string, unknown> | null | undefined,
  novos: Record<string, unknown> | null | undefined
): boolean {
  if (!anteriores || !novos) return false;
  const chaves = new Set([...Object.keys(anteriores), ...Object.keys(novos)]);
  let algumaMudou = false;
  for (const chave of chaves) {
    // JSON.stringify compara também listas e objetos (ex.: jsonb).
    if (JSON.stringify(anteriores[chave]) === JSON.stringify(novos[chave])) continue;
    if (!COLUNAS_CALCULADAS.has(chave)) return false;
    algumaMudou = true;
  }
  return algumaMudou;
}

// ---------------------------------------------------------------------------
// DO FRONT PARA O BANCO (gravação da ficha)
// ---------------------------------------------------------------------------

/**
 * Copia para `destino[coluna]` só quando o valor NÃO é undefined.
 * (undefined = "não mexer"; null = "apagar"; os dois são diferentes!)
 */
function copiarSeDefinido(destino: Record<string, unknown>, coluna: string, valor: unknown): void {
  if (valor !== undefined) destino[coluna] = valor;
}

/**
 * `FichaParaSalvar` (camelCase) -> JSON da função `salvar_ficha_risco`
 * (chaves = nomes das colunas; migração 20261117001, seção 2).
 *
 * NUNCA inclui campos calculados (`nivel_residual`, `fator_controle`,
 * `descricao_padrao`...), nem `status_fluxo`, nem `codigo_radar`: quem decide
 * é o banco. Grupo de filhos ausente = chave omitida (o banco não mexe).
 *
 * Ex.: { objetoId: 'o1', causas: 'x', controles: [] }
 *   -> { objeto_id: 'o1', causas: 'x', controles: [] }
 */
export function fichaParaJson(f: FichaParaSalvar): Record<string, unknown> {
  const json: Record<string, unknown> = {};
  copiarSeDefinido(json, 'id', f.id);
  json.objeto_id = f.objetoId;
  copiarSeDefinido(json, 'preliminar_cgov', f.preliminarCgov);
  copiarSeDefinido(json, 'responsavel_risco_nome', f.responsavelRiscoNome);
  copiarSeDefinido(json, 'causas', f.causas);
  copiarSeDefinido(json, 'evento_risco', f.eventoRisco);
  copiarSeDefinido(json, 'consequencias', f.consequencias);
  copiarSeDefinido(json, 'objetivo_afetado', f.objetivoAfetado);
  copiarSeDefinido(json, 'categoria_id', f.categoriaId);
  // Subcategoria em branco ('' ou só espaços) vai como null ("sem
  // subcategoria"). Ex.: '' -> null; 'Nepotismo' -> 'Nepotismo'; ausente -> omitida.
  const sub = f.subcategoriaIntegridade;
  copiarSeDefinido(json, 'subcategoria_integridade', typeof sub === 'string' && !sub.trim() ? null : sub);
  copiarSeDefinido(json, 'teste_integridade_aplicavel', f.testeIntegridadeAplicavel);
  copiarSeDefinido(json, 'justificativa_nao_integridade', f.justificativaNaoIntegridade);
  copiarSeDefinido(json, 'probabilidade', f.probabilidade);
  copiarSeDefinido(json, 'justificativa_probabilidade', f.justificativaProbabilidade);
  copiarSeDefinido(json, 'impacto', f.impacto);
  copiarSeDefinido(json, 'justificativa_impacto', f.justificativaImpacto);
  copiarSeDefinido(json, 'possui_evidencia_controle', f.possuiEvidenciaControle);
  copiarSeDefinido(json, 'nivel_eficacia_controle', f.nivelEficaciaControle);
  copiarSeDefinido(json, 'estrategia_principal', f.estrategiaPrincipal);

  if (f.controles !== undefined) {
    json.controles = f.controles.map((c) => {
      const item: Record<string, unknown> = {};
      copiarSeDefinido(item, 'id', c.id);
      item.descricao_controle = c.descricaoControle;
      item.evidencia_funcionamento = c.evidenciaFuncionamento;
      item.possui_evidencia_comprovada = c.possuiEvidenciaComprovada;
      item.desenho_adequado = c.desenhoAdequado;
      item.operacao_comprovada = c.operacaoComprovada;
      return item;
    });
  }

  if (f.respostas !== undefined) {
    json.respostas = f.respostas.map((r) => {
      const item: Record<string, unknown> = {};
      copiarSeDefinido(item, 'id', r.id);
      item.estrategia = r.estrategia;
      item.acao_o_que = r.acaoOQue;
      copiarSeDefinido(item, 'justificativa_por_que', r.justificativaPorQue);
      copiarSeDefinido(item, 'local_onde', r.localOnde);
      item.responsavel_quem = r.responsavelQuem;
      item.prazo_quando = r.prazoQuando;
      item.procedimento_como = r.procedimentoComo;
      copiarSeDefinido(item, 'custo_quanto', r.custoQuanto);
      item.status_execucao = r.statusExecucao;
      return item;
    });
  }

  if (f.kris !== undefined) {
    // Vazio ou só espaços vira null: o banco guarda "sem valor" (nunca "A definir").
    const ouNulo = (v: string | undefined) => (v && v.trim() ? v : null);
    json.kris = f.kris.map((k) => {
      // KRI já definido neste objeto, só ligado a este risco: vai só { id, apenasLigar: true }
      // (booleano de verdade, não texto; o banco recusa "true" entre aspas).
      if (k.apenasLigar === true && k.id) return { id: k.id, apenasLigar: true };
      const item: Record<string, unknown> = {};
      copiarSeDefinido(item, 'id', k.id);
      item.nome_indicador = k.nomeIndicador;
      item.formula_calculo = ouNulo(k.formulaCalculo);
      item.fonte_dados = ouNulo(k.fonteDados);
      item.periodicidade = ouNulo(k.periodicidade);
      item.meta_alvo = ouNulo(k.metaAlvo);
      // LAC-03: limite numérico. Só vai quando a ficha o traz (número, nunca ""):
      // sem ele, o banco mantém o que já tem. KRI NOVO com limite numérico omite
      // o texto antigo `limite_alerta` (ele só existe para os KRIs antigos).
      const temLimiteNumerico = k.limiteOperador !== undefined && Number.isFinite(k.limiteValor);
      if (temLimiteNumerico) {
        item.limite_operador = k.limiteOperador;
        item.limite_valor = k.limiteValor;
        item.limite_unidade = ouNulo(k.limiteUnidade);
      }
      if (!(temLimiteNumerico && !k.id)) item.limite_alerta = ouNulo(k.limiteAlerta);
      item.responsavel_medicao = ouNulo(k.responsavelMedicao);
      return item; // medições ficam de fora (são do Monitoramento)
    });
  }

  return json;
}

/**
 * `FichaRisco` já existente -> `FichaParaSalvar` com TODOS os campos de entrada
 * e os filhos (com id). Útil para "Reavaliar": parte-se da ficha atual e
 * troca-se só o que mudou.
 * Ex.: { ...fichaParaSalvarDeRisco(risco, krisDoObjeto), probabilidade: 5 }
 */
export function fichaParaSalvarDeRisco(r: FichaRisco, kriOriginais: IndicadorKri[]): FichaParaSalvar {
  // Opcional ausente no front (undefined) vira null: "sem valor" no banco.
  // (A subcategoria pode já vir null: "sem subcategoria" dito de propósito.)
  const ouNulo = (v: string | null | undefined) => v ?? null;
  // Nos FILHOS (ação 5W2H), texto opcional ausente OU em branco também vira
  // null: assim o banco APAGA o valor antigo (chave omitida = "manter").
  // Ex.: '   ' -> null; 'Reduzir fraudes' -> 'Reduzir fraudes'.
  const vazioViraNulo = (v: string | undefined) => (v && v.trim() ? v : null);
  return {
    id: r.id,
    objetoId: r.objetoId,
    responsavelRiscoNome: r.responsavelRiscoNome,
    causas: r.causas,
    eventoRisco: r.eventoRisco,
    consequencias: r.consequencias,
    objetivoAfetado: r.objetivoAfetado,
    categoriaId: r.categoriaId,
    subcategoriaIntegridade: ouNulo(r.subcategoriaIntegridade),
    testeIntegridadeAplicavel: r.testeIntegridadeAplicavel,
    justificativaNaoIntegridade: ouNulo(r.justificativaNaoIntegridade),
    probabilidade: r.probabilidade,
    justificativaProbabilidade: ouNulo(r.justificativaProbabilidade),
    impacto: r.impacto,
    justificativaImpacto: ouNulo(r.justificativaImpacto),
    possuiEvidenciaControle: r.possuiEvidenciaControle,
    nivelEficaciaControle: r.nivelEficaciaControle,
    estrategiaPrincipal: r.estrategiaPrincipal,
    // Filho com id VAZIO ('') é filho NOVO (criado na edição da ficha): vai
    // sem id, e a fonte cria um. Ex.: { id: '', descricaoControle: 'X' } → { descricaoControle: 'X' }.
    controles: r.controlesExistentes.map((c) => ({ ...c, id: c.id || undefined })),
    respostas: r.respostasTratamento.map((x) => ({
      ...x,
      id: x.id || undefined,
      justificativaPorQue: vazioViraNulo(x.justificativaPorQue),
      localOnde: vazioViraNulo(x.localOnde),
      custoQuanto: vazioViraNulo(x.custoQuanto),
    })),
    // Tira as medições (não passam pela gravação da ficha) e a ligação (objetoId/riscoIds:
    // quem liga é a própria ficha). O KRI com id é "editar a definição" — a menos que
    // seja só uma LIGAÇÃO (`apenasLigar`): marcada pelo formulário, ou deduzida aqui
    // quando a definição não mudou em relação ao original (parâmetro `kriOriginais`).
    // Ex.: KRI c/ id, igual ao original → { id, apenasLigar: true, nomeIndicador, ... }
    //      (a fonte não faz UPDATE: nada de falso "sem permissão" nem de sobrescrever
    //      uma edição simultânea de quem divide o KRI).
    kris: r.kris.map(({ medicoes: _medicoes, objetoId: _objetoId, riscoIds: _riscoIds, apenasLigar, ...k }) => {
      const original = k.id ? kriOriginais.find((o) => o.id === k.id) : undefined;
      const soLigar = apenasLigar === true || (original !== undefined && mesmaDefinicaoKri(original, k));
      return { ...k, id: k.id || undefined, ...(soLigar ? { apenasLigar: true } : {}) };
    }),
  };
}

/**
 * Importação (Passo 0 da CGOV): uma linha da tabela da skill
 * `cgov-gestao-riscos-v4` -> `FichaParaSalvar` preliminar.
 *
 * O código RADAR da skill é DESCARTADO: quem gera o código é a fonte (banco ou
 * demonstração). Os valores calculados da skill também são descartados — a
 * fonte recalcula a partir de P, I, eficácia e evidência.
 *
 * Categoria que não existe no banco: LANÇA erro (nunca troca por outra).
 *
 * Causa, consequência e objetivo seguem como vieram, inclusive em branco (frase fora da
 * sintaxe do item 4.2.1): a ficha é preliminar e a unidade completa depois.
 * A evidência vem do marcador lido da célula de controles (`possuiEvidenciaControle`).
 *
 * Ex.: fichaDaSkillParaSalvar(linha, categorias, 'obj-1', 'Ponto Focal')
 *   -> { objetoId: 'obj-1', preliminarCgov: true, probabilidade: 3, ... }
 */
export function fichaDaSkillParaSalvar(
  item: LinhaImportadaSkill,
  categorias: CategoriaRisco[],
  objetoId: string,
  responsavelNome = 'Ponto Focal 1ª Linha (A validar)'
): FichaParaSalvar {
  const categoria = categorias.find((c) => c.nome.toLowerCase() === item.categoriaNome.toLowerCase());
  // Sem conversão silenciosa: categoria que o banco não tem NÃO vira "Operacional".
  // O erro "RADAR: ..." aparece na lista de erros da linha na tela de importação.
  if (!categoria) {
    throw new Error(`RADAR: a categoria "${item.categoriaNome}" não existe no banco.`);
  }
  // Sem marcador de evidência; vazio ou "Inexistente" = nenhum controle (não cria controle falso).
  const temControle = existeControleNoTexto(item.controlesTexto);
  const descricaoControle = textoDoControleSemMarcador(item.controlesTexto);
  return {
    objetoId,
    preliminarCgov: true,
    responsavelRiscoNome: responsavelNome,
    causas: item.causas,
    eventoRisco: item.eventoRisco,
    consequencias: item.consequencias,
    objetivoAfetado: item.objetivoAfetado,
    categoriaId: categoria.id,
    subcategoriaIntegridade: item.subcategoriaIntegridade,
    // Teste de Integridade lido da col. 17 (formato de 18 colunas; no de 16 vem false) e a
    // justificativa da col. 18. Justificativa em branco não é enviada (o banco guarda "sem texto").
    testeIntegridadeAplicavel: item.testeIntegridadeAplicavel,
    ...(item.justificativaNaoIntegridade ? { justificativaNaoIntegridade: item.justificativaNaoIntegridade } : {}),
    probabilidade: item.probabilidade,
    impacto: item.impacto,
    possuiEvidenciaControle: item.possuiEvidenciaControle,
    nivelEficaciaControle: item.nivelEficaciaControle,
    estrategiaPrincipal: item.estrategiaTratamento,
    controles: temControle
      ? [
          {
            descricaoControle,
            evidenciaFuncionamento: item.possuiEvidenciaControle
              ? 'Previsto no ato normativo analisado'
              : 'Sem evidência documental comprovada',
            possuiEvidenciaComprovada: item.possuiEvidenciaControle,
            desenhoAdequado: item.possuiEvidenciaControle,
            operacaoComprovada: item.possuiEvidenciaControle,
          },
        ]
      : [],
    // LAC-03: só o NOME do KRI sugerido. Nenhum outro valor é inventado: a unidade completa
    // fórmula, fonte, periodicidade, limite e responsável na ficha (o risco crítico exige KRI completo).
    kris: item.kriSugerido ? [{ nomeIndicador: item.kriSugerido }] : [],
  };
}

// ---------------------------------------------------------------------------
// Rito da DAR (LAC-08)
// ---------------------------------------------------------------------------
/** antes/depois da retificação (jsonb) → camelCase. Ex.: { data_publicacao: '2026-11-20' } → { dataPublicacao: '2026-11-20' } */
function portariaDoJson(v: unknown): DadosPortariaDar | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as LinhaBanco;
  return { numero: texto(o.numero), dataPublicacao: texto(o.data_publicacao), link: textoOpcional(o.link) };
}

/** Uma linha de `dar_rito_eventos`. */
export function eventoRitoDarDoBanco(l: LinhaBanco): EventoRitoDar {
  return {
    id: Number(l.id),
    tipo: texto(l.tipo) as EventoRitoDar['tipo'],
    dataEvento: texto(l.data_evento),
    resultado: textoOpcional(l.resultado) as EventoRitoDar['resultado'],
    observacao: textoOpcional(l.observacao),
    antes: portariaDoJson(l.antes),
    depois: portariaDoJson(l.depois),
    motivo: textoOpcional(l.motivo),
    registradoPor: textoOpcional(l.registrado_por),
    registradoEm: texto(l.registrado_em),
  };
}

/** Uma linha de `dar_minuta_categorias`. */
export function categoriaMinutaDarDoBanco(l: LinhaBanco): CategoriaMinutaDar {
  return {
    categoriaId: Number(l.categoria_id),
    apetiteProposto: texto(l.apetite_proposto) as CategoriaMinutaDar['apetiteProposto'],
    justificativa: textoOpcional(l.justificativa),
  };
}

/**
 * A linha da visão `dar_situacao` + as categorias da minuta + os eventos.
 * Valores nulos viram `undefined` (a tela testa "tem ou não tem").
 * Ex.: { etapa: 'ressalvas', dia_prazo: 12, dentro_prazo: false } → { etapa: 'ressalvas', diaPrazo: 12, dentroPrazo: false }
 */
export function situacaoDarDoBanco(l: LinhaBanco, categorias: LinhaBanco[], eventos: LinhaBanco[]): SituacaoDar {
  return {
    minutaId: texto(l.minuta_id),
    minutaNumero: Number(l.minuta_numero),
    etapa: texto(l.etapa) as SituacaoDar['etapa'],
    dataEncaminhadaCtgric: textoOpcional(l.data_encaminhada_ctgric),
    dataManifestacaoCtgric: textoOpcional(l.data_manifestacao_ctgric),
    resultadoCtgric: textoOpcional(l.resultado_ctgric) as SituacaoDar['resultadoCtgric'],
    dataEncaminhadaCig: textoOpcional(l.data_encaminhada_cig),
    dataDeliberacaoCig: textoOpcional(l.data_deliberacao_cig),
    resultadoCig: textoOpcional(l.resultado_cig) as SituacaoDar['resultadoCig'],
    dataReprovacaoCig: textoOpcional(l.data_reprovacao_cig),
    observacaoReprovacaoCig: textoOpcional(l.observacao_reprovacao_cig),
    ultimoEventoId: Number(l.ultimo_evento_id ?? 0),
    portariaNumero: textoOpcional(l.portaria_numero),
    portariaData: textoOpcional(l.portaria_data),
    portariaLink: textoOpcional(l.portaria_link),
    diaPrazo: numeroOpcional(l.dia_prazo),
    dentroPrazo: l.dentro_prazo === null || l.dentro_prazo === undefined ? undefined : booleano(l.dentro_prazo),
    portariaVigenteMinuta: numeroOpcional(l.portaria_vigente_minuta),
    portariaVigenteNumero: textoOpcional(l.portaria_vigente_numero),
    portariaVigenteData: textoOpcional(l.portaria_vigente_data),
    portariaVigenteLink: textoOpcional(l.portaria_vigente_link),
    categorias: categorias.map(categoriaMinutaDarDoBanco),
    eventos: eventos.map(eventoRitoDarDoBanco),
  };
}
