# ADR-0022: O apetite da DAR só muda pelo registro da portaria

## Status

Accepted

Data: 2026-12-02 (decisões do responsável pelo projeto, pela CGOV, de 2026-11-23 a 2026-11-27).

Origem: [[2026-11-27-lac08-rito-dar-design]]; [[2026-11-27-lac08-rito-dar-plan]];
[[2026-11-27-p10-publicacao-dar-plano-design]]; [[UC-14-propor-declaracao-de-apetite-a-riscos]];
[[UC-18-registrar-manifestacao-ctgric-e-deliberacao-cig]]; [[UC-25-registrar-publicacao-da-dar-e-do-plano]];
[[lacunas-norma-sistema]] (LAC-08); [[0005-usar-postgresql-supabase-com-rls]];
[[0012-mudanca-da-dar-recalcula-e-reabre-aprovados]];
[[0017-lacunas-que-bloqueiam-homologacao-antes-da-cgti|ADR-0017]].

## Contexto

Pela Política (SEI `024241420`) e pela Metodologia (SEI `024421455`, itens 4.6.4 a 4.6.7), a **DAR** (Declaração de
Apetite a Riscos) é elaborada pela CGOV, passa pela manifestação do CTGRIC, é aprovada pelo CIG e só vale depois da
**portaria do Presidente**. O RADAR deixava a CGOV gravar o apetite de uma categoria direto, na tela `/dar`, e a
mudança alterava na hora a criticidade dos riscos aprovados (ADR-0012). Isso contradizia a norma (LAC-08, que bloqueava
a homologação): o apetite valia sem CTGRIC, sem CIG e sem portaria, e nada ficava registrado do rito.

## Decisão

1. **O apetite só muda pela RPC da portaria.** `registrar_portaria_dar(número, data, link)` é o **único lugar**
   que grava `categorias_risco.apetite_declarado`: ela copia o apetite da minuta aprovada pelo CIG e o gatilho de
   reavaliação de hoje (`trg_categorias_dar_reavalia_aprovados`, ADR-0012) faz o resto. O cálculo dos Quadros 6, 7
   e 8, `calculadoraRiscoRadar.ts` e o gatilho **não mudam**.
2. **O `UPDATE` direto foi fechado.** A migração `20261127001_lac08_rito_dar.sql` faz
   `REVOKE INSERT, UPDATE, DELETE ON public.categorias_risco` para `anon` e `authenticated` e remove as três políticas
   de RLS que deixavam a CGOV criar, alterar e apagar categorias (`INSERT` e `DELETE` também saem, para não virarem
   atalho em volta da portaria): gestor e CGOV, pela API, recebem `42501` (`130` §1.4). Só as RPCs, que rodam como dono (`SECURITY DEFINER`), gravam.
3. **O rito mora no banco**, em 4 tabelas, 1 visão e 7 RPCs só da CGOV: `dar_minutas` (uma rodada; só uma fora de
   `publicada` por vez), `dar_minuta_categorias` (o apetite **proposto**, separado do vigente), `dar_rito_eventos`
   (histórico imutável) e `dar_portarias`; a visão `dar_situacao` (com a portaria vigente); as RPCs `salvar_minuta_dar`,
   `encaminhar_minuta_dar_ctgric`, `registrar_manifestacao_ctgric_dar`, `encaminhar_minuta_dar_cig`,
   `registrar_deliberacao_cig_dar`, `registrar_portaria_dar` e `retificar_portaria_dar`. Etapas: `minuta` → `no_ctgric`
   → (`ressalvas` →) `no_cig` → `aprovada_cig` → `publicada`; cada RPC exige a etapa certa (`FOR UPDATE` na minuta), de
   modo que o CIG só recebe a minuta depois do CTGRIC e a portaria só vem depois do CIG. Datas nunca futuras e nunca
   anteriores à do passo anterior.
4. **Retificar não é apagar.** `retificar_portaria_dar(minuta, número, data, link, motivo)` corrige o registro, com o
   motivo obrigatório, e guarda o antes e o depois em `dar_rito_eventos`; **não** muda o apetite nem recalcula a
   criticidade. A função recebe a minuta que a pessoa viu e recusa se a portaria vigente já for outra, ou se a nova
   data ficar depois do primeiro passo de uma minuta posterior. Os eventos e as tabelas do rito não se apagam
   (gatilhos contra `DELETE`, `UPDATE` e `TRUNCATE`).
5. **Os apetites sem portaria voltaram a "Pendente de DAR"** (decisão do responsável de 2026-11-27). Os valores que
   estavam gravados viram a **minuta nº 1**, para a CGOV não perder o trabalho e seguir o rito a partir dela
   (`fn_dar_converter_sem_portaria`, só do dono do banco, chamada uma vez no fim da migração). No banco local, a
   semente grava uma DAR de exemplo já com portaria ("000/2025 (exemplo)"). **Na nuvem do piloto isso só tem efeito
   quando a migração for aplicada**, com **[AUTORIZAÇÃO]** a cada passo.
6. **Telas.** `/dar` (P-01): aba **Vigente** (só leitura para todos) e aba **Proposta e rito** (a CGOV propõe e
   encaminha ao CTGRIC). `/plano/publicacao` (P-10, menu "Publicação (DAR e Plano)", grupo Deliberação): os 10 perfis
   leem, só a CGOV registra e retifica. As telas do CTGRIC e do CIG (P-05) **ainda não existem**: o rito avança nessas
   duas etapas só por SQL/RPC.
7. **Fora do escopo (fica para depois):** o gatilho de auditoria nas tabelas novas; a reprovação do CIG na visão
   `dar_situacao`; impedir a repetição do número da portaria (decisão da CGOV: o sistema não impede); os blocos do
   Plano de Gestão de Riscos da P-10 (LAC-02, depois da P-04); o prazo de 10 du dos passos de consolidar e encaminhar
   (RF-195, em parte).

## Consequências

**Positivas**
- O apetite vale como a norma manda: nada muda sem minuta, CTGRIC, CIG e portaria, e cada passo fica registrado,
  imutável, com data e autor.
- A regra vale para toda porta de gravação (API direta, importador), não só para a tela.
- A retificação não mexe no apetite: corrigir um erro de digitação da portaria não reabre riscos.

**Negativas**
- **O front publicado hoje ainda grava o apetite direto e quebraria com a migração sozinha.** Na nuvem do piloto, a
  migração e a republicação do front têm de sair **juntas**, com autorização a cada passo.
- A CGOV perde o atalho de mudar o apetite na hora: até a P-05, a manifestação do CTGRIC e a deliberação do CIG
  entram por SQL/RPC.
- Os apetites gravados antes voltam a "Pendente de DAR" até a primeira portaria. A reavaliação dos aprovados (na
  conversão e na portaria) aplica antes a trava da LAC-13 e da LAC-03: o risco que não passa nela (sem tratamento ou
  sem KRI completo, e crítico ou com DAR pendente) volta à **unidade** (`devolvido_mudanca_dar`), mesmo que já fosse
  crítico, e isso vale também para Alto e Extremo; só o que passa na trava e passa a ser crítico volta à homologação.

## Alternativas consideradas

- **Manter o `UPDATE` direto e só avisar na tela.** Recusada: outra porta de gravação passaria sem o rito.
- **Gravar o apetite ao encaminhar ou ao aprovar no CIG.** Recusada: a norma dá o efeito à portaria do Presidente.
- **Deixar os apetites antigos valendo sem portaria.** Recusada pelo responsável (2026-11-27): seria apetite sem DAR
  publicada; o trabalho já feito não se perde, vira a minuta nº 1.
- **Apagar a portaria errada e registrar outra.** Recusada: a retificação com motivo preserva o histórico.
