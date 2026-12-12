# UC-18 — Registrar a manifestação do CTGRIC e a deliberação do CIG sobre a DAR e o Plano

> Origem: F3.08 a F3.10, F3.13 e F3.14 ([[F3-aprovacao-dar-plano]]); Metodologia 4.6.4 a 4.6.9; Política arts. 12, XI, e 13, §§ 1º a 3º; decisões F5-11 e F5-13 (não aplicadas ao texto) · RF: RF-124, RF-125, RF-126, RF-127, RF-128, RF-129, RF-133, RF-134, RF-135, RF-121, RF-195 · RN: RN-057, RN-058, RN-059, RN-061, RN-066, RN-068, RN-069, RN-070, RN-071, RN-072, RN-073, RN-074, RN-107, RN-108
>
> Situação: parcial (a parte da DAR está no banco e na tela P-05, `/plano/rito`, desde 2026-12-02 (LAC-08); o Plano continua proposto, LAC-02)

## Título

Registrar a manifestação do CTGRIC e a deliberação do CIG sobre a DAR e o Plano de Gestão de Riscos.

## Ator principal

CGOV, como Secretaria-Executiva do CTGRIC. O CTGRIC e o CIG **não usam o sistema**: decidem nas suas reuniões, e a CGOV registra no RADAR o que foi decidido.

## Pré-condições

- A minuta da DAR e o Plano consolidado foram encaminhados ao CTGRIC ([[UC-17-verificar-e-consolidar-plano]], passo 6; [[UC-14-propor-declaracao-de-apetite-a-riscos]], passo 5).

## Pós-condições

- Cada manifestação e deliberação fica registrada com a data e o resultado; nenhuma é apagada.
- As votações acontecem fora do sistema; o RADAR não registra votos.

## Fluxo principal de sucesso

1. A CGOV registra a manifestação do CTGRIC sobre a minuta da DAR: favorável, com ressalvas ou desfavorável (RN-061). A AUDIT se absteve de votar (RN-070).
2. A CGOV registra a manifestação do CTGRIC sobre o Plano. A CGOV e a AUDIT se abstiveram de votar (RN-069, RN-070).
3. A CGOV incorpora as ressalvas do CTGRIC em até 10 dias úteis (RN-068, RN-066); o sistema guarda as ressalvas com os instrumentos encaminhados ao CIG.
4. A CGOV registra a deliberação do CIG sobre a DAR (RN-057).
5. A DAR foi aprovada: a CGOV registra a deliberação do CIG sobre o Plano, tomada na mesma reunião, em votação sucessiva (RN-057).
6. Os dois foram aprovados: segue para o registro da publicação ([[UC-25-registrar-publicacao-da-dar-e-do-plano]]).

## Fluxos alternativos e de exceção

- 1a. Não há DAR vigente: o Plano é apreciado quanto à conformidade com a Política (RN-059).
- 2a. **Manifestação desfavorável à integralidade.** O CTGRIC se manifestou contra os instrumentos por inteiro: a CGOV os encaminha ao CIG assim mesmo, com o parecer (RN-107); o sistema guarda o parecer junto com os instrumentos. Segue no passo 4.
- 4a. **DAR reprovada.** O Plano não é votado: o sistema impede o registro de deliberação do Plano nessa reunião, e a DAR e o Plano voltam juntos à CGOV, para serem reapresentados juntos (RN-058; decisão F5-13, não aplicada ao texto). Segue no 5a, aplicado à DAR e ao Plano.
- 5a. **Plano reprovado (ou DAR reprovada, 4a).** A CGOV ajusta o instrumento reprovado (na 4a, a DAR e o Plano) conforme a deliberação e o reapresenta ao CIG em até 30 dias, para a primeira reunião subsequente, ordinária ou extraordinária (RN-071); o sistema mostra o prazo de 30 dias e guarda a versão reapresentada.
- 5a.1. O sistema indica se a mudança é substancial pelos critérios do item 4.6.9 (altera o apetite de uma categoria, inclui ou exclui risco crítico, ou altera a resposta ao risco crítico) (RN-073, RN-074). Substancial: volta ao CTGRIC (passo 1) (RN-072). Não substancial: vai direto ao CIG (passo 4). **Hoje o sistema não oferece o atalho:** toda minuta reprovada volta pelo CTGRIC (cartão no Backlog).
- 5a.2. O CIG reclassifica a mudança, de substancial para não substancial ou o contrário: a CGOV registra a reclassificação (RN-108).
- 5b. **O rito mudou desde que a tela foi aberta** (outra pessoa registrou um passo, inclusive uma rodada inteira): o sistema recusa a gravação e pede que a pessoa confira a situação atual e registre de novo (`fn_dar_exigir_sem_mudanca`; `130` §2.6b).
- 6a. **Hoje:** a manifestação do CTGRIC e a deliberação do CIG sobre a **DAR** são registradas no banco (`registrar_manifestacao_ctgric_dar` e `registrar_deliberacao_cig_dar`, RF-124 e RF-127; `130` §2.7 a §2.10), e a tela P-05 (`/plano/rito`, `RitoDarView.vue`) os chama; a CGOV registra, os outros perfis só leem. O que diz respeito ao **Plano** não é registrado e o rito do Plano acontece fora do sistema (LAC-02; não tratado pelo sistema; cartões LAC-02 e "P-05 Rito dos colegiados" no Kanban).

## Pós-condição de sucesso

- As manifestações do CTGRIC e as deliberações do CIG estão registradas; a DAR e o Plano aprovados seguem para publicação, ou a versão reapresentada está em tramitação, com o prazo de 30 dias.
