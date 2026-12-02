# UC-25 — Registrar a publicação da DAR e do Plano

> Origem: F3.11 e F3.12 ([[F3-aprovacao-dar-plano]]); Metodologia 4.6.7; decisão F5-11 (não aplicada ao texto) · RF: RF-130, RF-131, RF-132, RF-093, RF-121, RF-091 · RN: RN-060, RN-075, RN-066, RN-054
>
> Situação: parcial (a portaria da DAR está implementada desde 2026-12-02 (LAC-08), tela P-10; o ato do Plano e a divulgação seguem propostos, LAC-02)

## Título

Registrar a publicação da DAR e do Plano de Gestão de Riscos.

## Ator principal

CGOV, como Secretaria-Executiva. O Presidente do ICMBio **não usa o sistema**: publica os atos, e a CGOV registra a publicação no RADAR.

## Pré-condições

- O CIG aprovou a DAR e o Plano ([[UC-18-registrar-manifestacao-ctgric-e-deliberacao-cig]]).

## Pós-condições

- O apetite da DAR nova só passa a valer no cálculo depois de registrada a portaria.
- O registro da publicação não é apagado.

## Fluxo principal de sucesso

1. O Presidente publica a DAR por portaria e o ato de aprovação do Plano (fora do sistema) (RN-060).
2. A CGOV registra o número, a data e o link da portaria que publica a DAR, na página `/plano/publicacao` (P-10; RF-130; `130` §3.3).
3. O sistema passa a aplicar o apetite da DAR publicada ao cálculo da criticidade e reavalia os riscos aprovados das categorias que mudaram (RN-054), **já nesse registro da portaria**, sem esperar o ato do Plano (`registrar_portaria_dar`).
4. A CGOV registra o número e a data do ato que aprova o Plano.
5. O sistema marca a versão aprovada do Plano como vigente.
6. A CGOV divulga o Plano na intranet e em transparência ativa, resguardadas as informações com restrição de acesso da Lei nº 12.527/2011, em até 10 dias úteis (RN-075, RN-066); o sistema registra a divulgação.

## Fluxos alternativos e de exceção

- 1a. O Presidente não tem prazo para publicar (alerta F5-11, prazo do Presidente aberto): enquanto não há registro da portaria, o apetite vigente continua o anterior.
- 3a. Um risco aprovado passa a ser crítico com o novo apetite: se passa na trava do risco crítico, volta à homologação ([[UC-10-homologar-risco]], exceção 1a); se não passa (sem tratamento ou sem KRI completo), volta à unidade (`devolvido_mudanca_dar`); sem homologador efetivo, só a CGOV o devolve ([[UC-11-devolver-risco-para-ajuste]], exceção 3d).
- 4a. Falta o modelo de portaria que aprova o Plano no Anexo III (alerta F5-08b, aberto): a CGOV registra o ato que tiver sido publicado.
- 6a. Há informações com restrição de acesso no Plano: elas não são divulgadas (RN-075).
- 2a. Número ou data inválidos (vazio, data futura ou anterior à deliberação do CIG) ou link sem endereço depois de `http(s)://`: o registro é recusado, com o motivo em português no campo (`130` §3.2). Clique duplo: o 2º registro acha a minuta já publicada e é recusado (`130` §3.4).
- 2b. A CGOV errou um dado da portaria: **Retificar**, com o motivo obrigatório. A retificação corrige o registro, guarda o antes e o depois no histórico e **não** muda o apetite nem a criticidade (`130` §3.5). A portaria anterior fica intacta (`130` §3.6); a retificação diz de qual minuta é, e, se a vigente já for outra, o banco recusa (`publicacaoPagina.spec.ts` "a retificação guarda a minuta que a pessoa viu: se a vigente mudar, o banco recusa"); a data não pode passar para depois do primeiro passo de uma minuta posterior (`130` §3.7).
- 6b. **Hoje:** o RADAR registra a portaria da DAR (blocos 2 e 3 da P-10 ainda não): o ato que aprova o Plano de Gestão de Riscos e a divulgação ficam travados até a P-04 (LAC-02; não tratado pelo sistema; cartão LAC-02 no Kanban).

## Pós-condição de sucesso

- A portaria da DAR (já) e o ato de aprovação do Plano (ainda não) estão registrados, o apetite publicado vale no cálculo, o Plano aprovado é o vigente e a divulgação está registrada.
