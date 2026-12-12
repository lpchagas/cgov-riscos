<script setup lang="ts">
/**
 * ============================================================================
 * AVISO DE REPROVAÇÃO DO CIG (`AvisoReprovacaoCig.vue`) — P-05, LAC-08
 * ============================================================================
 *
 * EXPLICAÇÃO DIDÁTICA:
 * Quando o CIG reprova a minuta da DAR, o banco a devolve à etapa 1 (a CGOV
 * ajusta em 30 dias, F3.13, sem contador). A visão `dar_situacao` já guarda a
 * data e o motivo da reprovação, mas nenhuma tela os mostrava. Este aviso mostra
 * os dois, na aba "Proposta e rito" da tela Apetite (DAR) e na tela do rito.
 * Quem o usa decide QUANDO mostrar: só enquanto a minuta está na etapa 1 e há
 * uma reprovação registrada (ao encaminhar de novo ao CTGRIC, ele some).
 *
 * Ele nunca diz que o apetite mudou: o apetite vigente só muda pela portaria.
 *
 * Exemplo:
 *   <AvisoReprovacaoCig :minuta-numero="3" data="2026-12-22" observacao="Rever Operacional." />
 *   → "O CIG reprovou a minuta nº 3 em 22/12/2026" + o motivo + o prazo de 30 dias.
 *
 * Desenho aprovado pela CGOV: P-05, quadro `146:5138` (✏️ Trabalho — Apetite (DAR)).
 * ============================================================================
 */
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import BrMessage from '../govbr/BrMessage.vue';
import { dataBr } from '../../utils/passosRitoDar';

const props = defineProps<{
  /** Número da minuta que o CIG reprovou. */
  minutaNumero: number;
  /** Data da reprovação, 'aaaa-mm-dd'. */
  data: string;
  /** Motivo registrado pela CGOV (opcional). */
  observacao?: string;
  /** Mostra o link para o histórico na tela do rito (na própria tela do rito não faz sentido). */
  mostrarLinkRito?: boolean;
}>();

const titulo = computed(() => `O CIG reprovou a minuta nº ${props.minutaNumero} em ${dataBr(props.data)}`);
</script>

<template>
  <BrMessage state="warning" :titulo="titulo">
    <template v-if="observacao">Motivo registrado: «{{ observacao }}». </template>Ajuste a minuta em 30 dias (F3.13) e
    encaminhe de novo ao CTGRIC. O apetite vigente não mudou.
    <RouterLink v-if="mostrarLinkRito" to="/plano/rito">Ver o histórico no rito</RouterLink>
  </BrMessage>
</template>
