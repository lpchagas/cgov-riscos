/**
 * ============================================================================
 * PASSOS DO RITO DA DAR (`src/utils/passosRitoDar.ts`) — P-01 e P-05
 * ============================================================================
 *
 * EXPLICAÇÃO DIDÁTICA:
 * O rito da DAR tem 5 etapas: (1) minuta da CGOV, (2) manifestação do CTGRIC,
 * (3) deliberação do CIG, (4) portaria do Presidente e (5) vigente. A tela
 * Apetite (DAR) e a tela do rito mostram o MESMO indicador de etapas
 * (`BrStep`), com a data de cada passo já cumprido. Por isso o cálculo mora
 * aqui, num lugar só.
 *
 * Exemplo: minuta nº 3 em "ressalvas", com a manifestação do CTGRIC em
 * 15/12/2026 → o passo 2 diz "com ressalvas em 15/12/2026".
 * ============================================================================
 */
import type { PassoStep } from '../components/govbr/BrStep.vue';
import type { EtapaDar, SituacaoDar } from '../services/dados/tipos';

/** Qual das 5 etapas está ativa. "Com ressalvas" ainda é o passo 2 (a CGOV ajusta a minuta). */
export const PASSO_DA_ETAPA: Record<EtapaDar, number> = {
  minuta: 1, no_ctgric: 2, ressalvas: 2, no_cig: 3, aprovada_cig: 4, publicada: 5,
};

export const ROTULO_CTGRIC = { favoravel: 'favorável', com_ressalvas: 'com ressalvas', desfavoravel: 'desfavorável' } as const;
export const ROTULO_CIG = { aprovada: 'aprovada', reprovada: 'reprovada' } as const;

/** 'aaaa-mm-dd' → 'dd/mm/aaaa'. Ex.: '2026-12-15' → '15/12/2026'. */
export const dataBr = (d?: string) => (d ? d.split('-').reverse().join('/') : '');

/** As 5 etapas do rito, com a data de cada passo já cumprido. `null` = ainda não há minuta. */
export function montarPassosRitoDar(s: SituacaoDar | null): PassoStep[] {
  // Minuta "publicada" já virou apetite vigente: a próxima minuta começa do zero.
  const emAndamento = !!s && s.etapa !== 'publicada';
  const em = (rotulo: string, d?: string) => (d ? `${rotulo} em ${dataBr(d)}` : undefined);
  const ctgric = s?.dataManifestacaoCtgric
    ? `${s.resultadoCtgric ? ROTULO_CTGRIC[s.resultadoCtgric] : 'manifestação'} em ${dataBr(s.dataManifestacaoCtgric)}`
    : em('encaminhada', s?.dataEncaminhadaCtgric);
  return [
    { numero: 1, titulo: 'Minuta da CGOV', subtitulo: emAndamento ? `minuta nº ${s!.minutaNumero}` : 'nova minuta' },
    { numero: 2, titulo: 'Manifestação do CTGRIC', subtitulo: emAndamento ? ctgric : undefined },
    {
      numero: 3,
      titulo: 'Deliberação do CIG',
      subtitulo: emAndamento && s?.dataDeliberacaoCig
        ? `${s.resultadoCig ? ROTULO_CIG[s.resultadoCig] : 'deliberação'} em ${dataBr(s.dataDeliberacaoCig)}`
        : undefined,
    },
    { numero: 4, titulo: 'Portaria do Presidente' },
    { numero: 5, titulo: 'Vigente' },
  ];
}

/**
 * O id do último passo do rito que a tela está mostrando. Vai junto com o registro do CTGRIC e do
 * CIG: se outra pessoa mudou o rito nesse meio-tempo, o banco recusa em vez de gravar na rodada errada.
 * Usa o número que veio junto com a situação, e não a lista de eventos (lida em outra consulta).
 * Ex.: situação com último passo 12 → 12; sem situação → 0 (que o banco também recusa).
 */
export function ultimoEventoDar(situacao: { ultimoEventoId: number } | null | undefined): number {
  return situacao?.ultimoEventoId ?? 0;
}
