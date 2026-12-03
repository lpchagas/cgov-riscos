# P-05 — Rito da DAR (CTGRIC e CIG) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A CGOV registra no RADAR a manifestação do CTGRIC e a deliberação do CIG sobre a minuta da DAR (página `/plano/rito`) e todos veem o aviso de reprovação do CIG (aba "Proposta e rito" da `/dar` e a própria página).

**Architecture:** O banco já tem as RPCs (`registrar_manifestacao_ctgric_dar`, `encaminhar_minuta_dar_cig`, `registrar_deliberacao_cig_dar`) e a visão `dar_situacao` (com `data_reprovacao_cig` e `observacao_reprovacao_cig`). Falta a camada de dados (3 métodos na `FonteDados`, nas duas fontes), a store, a página nova e o aviso. **Sem migração, sem mudança de cálculo, de RLS ou de fluxo.**

**Tech Stack:** Vue 3 + TypeScript + Pinia + Vitest (`@vue/test-utils`), `@govbr-ds/core`, Supabase (só chamadas `rpc`).

**Spec:** `docs/superpowers/specs/2026-12-02-p05-rito-dar-ctgric-cig-design.md`. Desenho aprovado pela CGOV: página Figma ✏️ Trabalho — Rito da DAR (CTGRIC e CIG), seção `146:3224`; cópia fiel travada em 📌 Original — Rito da DAR (CTGRIC e CIG), seção `147:390`; aviso na P-01: quadro `146:5138` (Trabalho) e `147:3095` (Original, na página 📌 Original — Apetite (DAR)). Contexto do rito: `docs/superpowers/specs/2026-11-27-lac08-rito-dar-design.md` §4.2.

## Global Constraints

- Nunca "PGR" para Plano de Gestão de Riscos (escrever por extenso). "Risco Crítico" = residual fora do apetite da DAR, nunca o nível 18–25 (que é "Extremo").
- Só a CGOV grava; os 10 perfis leem. A página **não muda o apetite vigente** (só a portaria, na P-10). O histórico do rito é imutável: sem editar nem apagar.
- Data: obrigatória, nunca futura, nunca anterior ao passo anterior (as regras são do banco; a demonstração as copia). Observação opcional; só espaços vira vazio.
- Desfavorável do CTGRIC: a minuta segue ao CIG do mesmo jeito (regra do banco), e o diálogo avisa. Com ressalvas: 10 dias úteis para a CGOV (RF-195), aviso fora do prazo sem bloquear. Reprovação do CIG: a minuta volta à etapa `minuta`; ajuste em 30 dias (F3.13), **sem contador**.
- Código novo em português do Brasil, didático, com comentários e exemplos (CLAUDE.md). Não rodar `npm test` "só para conferir" antes do commit: o hook já roda. Um commit por tarefa, `tipo(escopo): resumo`, terminando com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Nunca abrir `_temp/`. Dados de demonstração (`@radar.test`).
- Texto dos diálogos de confirmação: exatamente os do quadro Figma (resumo em Task 4).

## Review Focus

1. **Duplo clique** em "Registrar manifestação" / "Registrar deliberação" / "Encaminhar ao CIG": uma única gravação (botão travado por `darStore.gravando`). Teste na Task 4.
2. **Etapa mudou em outra janela** (ex.: o CTGRIC já foi registrado): a recusa do banco ("a minuta está na etapa …") aparece em aviso, nada muda e a tela relê. Teste na Task 4.
3. **Data futura ou anterior ao passo anterior**: a frase do banco chega à pessoa; a etapa não muda. Testes nas Tasks 1 e 4.
4. **Observação só com espaços** vira vazio e não aparece no histórico. Teste na Task 1.
5. **Sem minuta ou última minuta já publicada**: estado vazio com link para a `/dar`, sem erro e sem formulário. Teste na Task 4.

---

### Task 1: Camada de dados — 3 métodos novos nas duas fontes

**Files:**
- Modify: `src/services/dados/tipos.ts` (interface `FonteDados`, bloco "Rito da DAR", ~linha 332-346)
- Modify: `src/services/dados/fonteDemonstracao.ts` (junto de `encaminharMinutaDarCtgric`, ~linha 1260)
- Modify: `src/services/dados/fonteSupabase.ts` (junto de `encaminharMinutaDarCtgric`, ~linha 581)
- Test: `tests/unit/fonteDemonstracao.spec.ts`, `tests/integracao/fonteSupabaseGravacao.spec.ts`

**Interfaces:**
- Produces (em `FonteDados`):
  - `registrarManifestacaoCtgricDar(p: { resultado: ResultadoCtgricDar; data: string; observacao?: string }): Promise<void>` — `no_ctgric` → `ressalvas` (com ressalvas) ou `no_cig`.
  - `encaminharMinutaDarCig(data: string): Promise<void>` — `ressalvas` → `no_cig`.
  - `registrarDeliberacaoCigDar(p: { resultado: ResultadoCigDar; data: string; observacao?: string }): Promise<void>` — `no_cig` → `aprovada_cig`; `reprovada` → volta a `minuta`.
  - `data` = `'aaaa-mm-dd'`.

- [ ] **Step 1: Escrever os testes da demonstração (falham)** em `tests/unit/fonteDemonstracao.spec.ts`, num `describe('rito da DAR: CTGRIC e CIG')`, usando `criarFonteDemonstracao('normal', { quemSou, etapaMinutaDemo })`. Casos, com as frases exatas da demonstração (copiam as do banco):
  - `registrarManifestacaoCtgricDar` com `favoravel` em `etapaMinutaDemo: 'no_ctgric'` → `lerSituacaoDar().etapa === 'no_cig'`, `resultadoCtgric === 'favoravel'`.
  - com `com_ressalvas` → `etapa === 'ressalvas'`; com `desfavoravel` → `etapa === 'no_cig'` (segue ao CIG).
  - resultado fora da lista (`'talvez' as never`) → `ErroRadar` com "resultado do CTGRIC inválido"; etapa errada (`'minuta'`) → mensagem `não é possível registrar a manifestação do CTGRIC: a minuta está na etapa`; perfil `gestor` → código `42501`.
  - data futura → "não pode ser futura"; data anterior ao encaminhamento → "não pode ser anterior".
  - observação `'   '` → o evento fica sem `observacao`.
  - `encaminharMinutaDarCig` em `'ressalvas'` → `etapa === 'no_cig'`, `dataEncaminhadaCig` preenchida; em `'no_ctgric'` → recusa.
  - `registrarDeliberacaoCigDar` `aprovada` em `'no_cig'` → `etapa === 'aprovada_cig'`; `reprovada` com observação → `etapa === 'minuta'`, `dataReprovacaoCig` e `observacaoReprovacaoCig` preenchidas, e o apetite vigente das categorias **não** muda.
- [ ] **Step 2: Rodar e ver falhar:** `npx vitest run tests/unit/fonteDemonstracao.spec.ts` → FAIL (métodos inexistentes).
- [ ] **Step 3: Declarar os 3 métodos em `FonteDados`** (com comentário didático, como os vizinhos) e **implementar na demonstração** reutilizando `exigirCgovDar`, `minutaDarEmAndamento`, `exigirEtapaDar`, `conferirDataDar` e `eventoDar` (mesmas regras de `fn_dar_*`); eventos `manifestacao_ctgric`, `encaminhada_cig`, `deliberacao_cig`; observação com `trim() || undefined`. Mensagem de etapa: ações "registrar a manifestação do CTGRIC", "encaminhar ao CIG", "registrar a deliberação do CIG" (iguais às da migração).
- [ ] **Step 4: Implementar na `fonteSupabase`** com `conferir(await cliente.rpc(...))`: `registrar_manifestacao_ctgric_dar({ p_resultado, p_data, p_observacao: p.observacao ?? null })`, `encaminhar_minuta_dar_cig({ p_data })`, `registrar_deliberacao_cig_dar({ p_resultado, p_data, p_observacao: p.observacao ?? null })`.
- [ ] **Step 5: Teste de integração** em `tests/integracao/fonteSupabaseGravacao.spec.ts`, seguindo o bloco do rito que já existe (~linha 440): CGOV percorre `minuta → no_ctgric → (com ressalvas) ressalvas → no_cig → reprovada → minuta`, conferindo `lerSituacaoDar()` a cada passo e que `gestor` recebe recusa. Rodar `npm run db:reset` e `npm run test:integracao` → PASS.
- [ ] **Step 6: Rodar** `npx vitest run tests/unit/fonteDemonstracao.spec.ts` → PASS. **Commit** `feat(p05): métodos do CTGRIC e do CIG na fonte de dados`.

---

### Task 2: Store do rito e passos compartilhados

**Files:**
- Modify: `src/stores/darStore.ts`
- Create: `src/utils/passosRitoDar.ts`
- Modify: `src/views/DeclaracaoApetiteDarView.vue` (trocar o cálculo local de `passos`/`PASSO_DA_ETAPA`/`ROTULO_*`, linhas ~113-150, pelo util)
- Test: `tests/unit/darStore.spec.ts`, `tests/unit/passosRitoDar.spec.ts` (novo)

**Interfaces:**
- Produces em `useDarStore()`: `registrarManifestacaoCtgric(p: { resultado: ResultadoCtgricDar; data: string; observacao?: string }): Promise<void>`, `encaminharCig(data: string): Promise<void>`, `registrarDeliberacaoCig(p: { resultado: ResultadoCigDar; data: string; observacao?: string }): Promise<void>` — todas via `gravar(...)` (travam `gravando`, relêem a situação, **não** relêem os riscos).
- Produces em `src/utils/passosRitoDar.ts`: `PASSO_DA_ETAPA: Record<EtapaDar, number>`, `ROTULO_CTGRIC`, `ROTULO_CIG`, `montarPassosRitoDar(s: SituacaoDar | null): PassoStep[]` (o mesmo resultado que a `/dar` calcula hoje) — `PassoStep` vem de `src/components/govbr/BrStep.vue`.

- [ ] **Step 1: Testes que falham.** Em `darStore.spec.ts`: `registrarManifestacaoCtgric` em `no_ctgric` → `situacao.etapa === 'no_cig'`; durante a gravação `gravando === true` e uma 2ª chamada simultânea é recusada sem gravar duas vezes (padrão dos testes vizinhos); recusa do banco relança `ErroRadar` e `gravando` volta a `false`; `registrarDeliberacaoCig` `aprovada` **não** relê os riscos (espiar `useRiscosStore().carregar`). Em `passosRitoDar.spec.ts`: `montarPassosRitoDar(null)` devolve 5 passos sem subtítulos de data; com `etapa 'ressalvas'` e `resultadoCtgric 'com_ressalvas'` o passo 2 tem subtítulo `com ressalvas em dd/mm/aaaa`; `PASSO_DA_ETAPA.ressalvas === 2`.
- [ ] **Step 2: Rodar e ver falhar:** `npx vitest run tests/unit/darStore.spec.ts tests/unit/passosRitoDar.spec.ts`.
- [ ] **Step 3: Implementar** as 3 funções da store (exportá-las no `return`) e extrair o util (mover o código, sem mudar o comportamento da `/dar`; `dataBr` já existe como helper local — importar/duplicar conforme o padrão do projeto).
- [ ] **Step 4: Rodar** `npx vitest run tests/unit/darStore.spec.ts tests/unit/passosRitoDar.spec.ts tests/unit/darPagina.spec.ts` → PASS (a `/dar` não pode mudar).
- [ ] **Step 5: Commit** `feat(p05): store do rito com CTGRIC e CIG e passos compartilhados`.

---

### Task 3: Aviso de reprovação do CIG (componente compartilhado) e `/dar`

**Files:**
- Create: `src/components/radar/AvisoReprovacaoCig.vue`
- Modify: `src/views/DeclaracaoApetiteDarView.vue` (aba "Proposta e rito": aviso no topo; botão "Registrar na tela do rito (P-05)" vira `RouterLink` para `/plano/rito`; ao entrar em `ressalvas`/`no_cig`/`aprovada_cig` o link aponta para a página)
- Test: `tests/unit/darPagina.spec.ts` (atualizar o teste "no CTGRIC: minuta travada, P-05 desabilitada e link para a P-10" e acrescentar os do aviso)

**Interfaces:**
- Produces: `AvisoReprovacaoCig.vue` com props `{ minutaNumero: number; data: string; observacao?: string; mostrarLinkRito?: boolean }`. Renderiza `BrMessage` `state="warning"` com o título `O CIG reprovou a minuta nº {n} em dd/mm/aaaa` e o texto `Motivo registrado: «{observacao}». Ajuste a minuta em 30 dias (F3.13) e encaminhe de novo ao CTGRIC. O apetite vigente não mudou.` (sem a frase do motivo se não houver observação). Com `mostrarLinkRito`, acrescenta o link `Ver o histórico no rito` (`RouterLink` para `/plano/rito`).
- Consumes: `SituacaoDar.dataReprovacaoCig`, `observacaoReprovacaoCig`, `etapa`, `minutaNumero`.

- [ ] **Step 1: Testes que falham** em `darPagina.spec.ts`: (a) com a minuta em `etapa 'minuta'` e uma reprovação gravada (`registrarDeliberacaoCigDar` reprovada pela fonte de demonstração), a aba "Proposta e rito" mostra o texto `O CIG reprovou a minuta nº` e o motivo; (b) sem reprovação **não** mostra; (c) quando a minuta volta a `no_ctgric` o aviso some; (d) em `etapa 'no_ctgric'` o link `Registrar na tela do rito (P-05)` existe e tem `href="/plano/rito"` (não é `disabled`); (e) qualquer perfil vê o aviso (leitura).
- [ ] **Step 2: Rodar e ver falhar:** `npx vitest run tests/unit/darPagina.spec.ts`.
- [ ] **Step 3: Criar o componente e usá-lo** na aba, antes do cartão "Rito da DAR", com `v-if="etapa === 'minuta' && situacao?.dataReprovacaoCig"`. Trocar o `BrButton disabled` por `RouterLink` com o mesmo visual de botão secundário já usado (classe do projeto) e atualizar o comentário do cabeçalho do arquivo (a P-05 agora existe).
- [ ] **Step 4: Rodar** `npx vitest run tests/unit/darPagina.spec.ts` → PASS. **Commit** `feat(p05): aviso de reprovação do CIG e link para a tela do rito`.

---

### Task 4: Página `/plano/rito` (P-05)

**Files:**
- Create: `src/views/RitoDarView.vue`
- Modify: `src/router/index.ts` (rota `/plano/rito`, nome `rito-dar`, antes da `publicacao-dar-plano`; `meta.titulo` `Rito da DAR: CTGRIC e CIG`, `descricao` `O CTGRIC e o CIG decidem fora do RADAR. A CGOV registra aqui o que eles decidiram.`, `fundamento` `Política art. 12, V e XI; Metodologia 4.6.4 a 4.6.7 (minutas SEI 024241420 e 024421455).`)
- Modify: `src/components/govbr/BrMenu.vue` (grupo "Deliberação": item `{ nomeRota: 'rito-dar', rotulo: 'Rito da DAR (CTGRIC e CIG)', icone: 'fa-solid fa-gavel' }` antes de "Publicação (DAR e Plano)")
- Test: `tests/unit/ritoPagina.spec.ts` (novo, no molde de `publicacaoPagina.spec.ts`: monta a página como `papel`, com `etapaMinutaDemo`)

**Interfaces:**
- Consumes: `useDarStore()` (Task 2), `montarPassosRitoDar` (Task 2), `AvisoReprovacaoCig` (Task 3), `FormField`, `SegmentedControl`, `Dialog`, `Chip`, `BrButton`, `BrMessage`, `BrStep`, `EstadoCarregamento`, `useToast`.
- Produces: a página. Cabeçalho do arquivo explica o rito e cita a seção `146:3224` do Figma, como a P-10.

**Comportamento (decide o que o implementador não pode adivinhar):**
- `BrMessage` info fixa: título `Esta tela só registra o que foi decidido`, texto `O apetite vigente não muda aqui. Ele só muda quando a portaria do Presidente for registrada em Publicação (DAR e Plano).`; `BrStep` somente leitura (5 passos, `PASSO_DA_ETAPA[etapa]`); se `etapa === 'minuta'` e há `dataReprovacaoCig`, o `AvisoReprovacaoCig` (com `mostrarLinkRito` falso) vem logo depois da mensagem info.
- **Carta 1 — Manifestação do CTGRIC.** Chip: `no_ctgric` → "Aguardando o registro" (info); `ressalvas` → "Com ressalvas · dia N de 10 dias úteis" (aviso; `situacao.diaPrazo`; fora do prazo, `BrMessage` aviso "Prazo passou", sem bloquear); depois do CIG/portaria → "Registrada: {favorável|com ressalvas|desfavorável}" (sucesso/aviso/perigo); `minuta` ou sem minuta → "Sem minuta no CTGRIC" (neutro, carta travada, link para `/dar`). Em `no_ctgric` e para a CGOV: `SegmentedControl` (Favorável · Com ressalvas · Desfavorável, padrão Favorável), data (`FormField`, obrigatória, `max` = `hojeEmBrasilia()`), observação opcional, botão "Registrar manifestação" → `Dialog` de confirmação (título `Confirmar a manifestação do CTGRIC`; texto com os dados e a frase `A minuta volta à CGOV, que tem 10 dias úteis para incorporar as ressalvas. O apetite vigente não muda.` para "com ressalvas", ou `A minuta segue para o CIG. Mesmo com manifestação desfavorável, ela segue para o CIG: não é arquivada. O apetite vigente não muda.` para os outros) → `darStore.registrarManifestacaoCtgric`. Em `ressalvas`, para a CGOV: link "Editar a minuta em Apetite (DAR)" (`/dar`), campo data e botão "Encaminhar ao CIG" → `darStore.encaminharCig`.
- **Carta 2 — Deliberação do CIG.** Travada (opacidade 50%, sem formulário) até `no_cig`: chip "Aguardando o CTGRIC" ou "Aguardando o encaminhamento". Em `no_cig`, CGOV: `SegmentedControl` Aprovada · Reprovada, data, observação (ajuda: recomendada se reprovada), botão "Registrar deliberação" → `Dialog`: aprovada = título `Confirmar a deliberação do CIG` e frase `A DAR segue para a portaria do Presidente. Registre-a em Publicação (DAR e Plano). O apetite vigente só muda com a portaria.`; reprovada = título `Confirmar a reprovação do CIG`, `tipo` de alerta e frase `A minuta volta à etapa 1, para ajuste em 30 dias (F3.13). O registro não pode ser editado nem apagado. O apetite vigente não muda.` → `darStore.registrarDeliberacaoCig`. Depois de aprovada (`aprovada_cig`), `BrMessage` com link para `/plano/publicacao`; reprovada mostra o chip "Reprovada em dd/mm/aaaa" (perigo) com a observação.
- **Carta 3 — Plano de Gestão de Riscos:** travada, chip "Depende da P-04", texto fixo.
- **Histórico do rito:** tabela só de leitura (Data, Etapa, Resultado, Observação) com `situacao.eventos` **sem** os eventos de portaria; etapas legíveis: "Minuta encaminhada ao CTGRIC", "Manifestação do CTGRIC", "Minuta encaminhada ao CIG", "Deliberação do CIG" (**chamada minha:** a store só traz os eventos da minuta atual; as minutas anteriores ficam na P-10/`/dar`).
- Não CGOV: sem formulário nem botões; cartas só com chip e dados. `gravando` trava os botões; erro de gravação → `useToast` tom `perigo` com a frase do banco; sucesso → toast `sucesso` e a store já relê.
- Sem minuta ou `etapa === 'publicada'`: `EmptyState`/texto "Não há minuta em andamento" com link para `/dar`, sem formulário.

- [ ] **Step 1: Escrever `ritoPagina.spec.ts` (falha)**, um `it` por linha: (1) `no_ctgric`+CGOV mostra "Aguardando o registro" e o botão "Registrar manifestação"; carta do CIG travada; (2) escolher "Com ressalvas", digitar a data de hoje, clicar, conferir o diálogo (`Confirmar a manifestação do CTGRIC` + frase das ressalvas), confirmar → chip "Com ressalvas · dia 0 de 10 dias úteis" e botão "Encaminhar ao CIG"; (3) **duplo clique** no botão do diálogo chama `registrarManifestacaoCtgricDar` uma vez (espiar a fonte); (4) data futura → toast com "não pode ser futura" e a etapa não muda; (5) etapa mudou por baixo (gravar na fonte antes de confirmar) → toast com "a minuta está na etapa" e a página relê; (6) `no_cig` → deliberação reprovada com observação `'  '` → minuta volta a `minuta`, aviso `O CIG reprovou a minuta nº` aparece e o histórico tem a linha "Reprovada" sem observação; (7) aprovada → link `Registrar portaria` para `/plano/publicacao`; (8) perfil `gestor` e `auditoria`: nenhum `button` de registro nem campo de data; (9) `aprovada_cig`/publicada/sem minuta: "Não há minuta em andamento" ou carta 2 registrada, sem formulário; (10) o texto da página nunca contém "PGR" nem chama o nível 18–25 de "Crítico".
- [ ] **Step 2: Rodar e ver falhar:** `npx vitest run tests/unit/ritoPagina.spec.ts`.
- [ ] **Step 3: Implementar a view, a rota e o item de menu** (CSS no padrão da `PublicacaoDarPlanoView.vue`: cartões e classes de bloco já existentes; sem estilo novo se der para reaproveitar).
- [ ] **Step 4: Rodar** `npx vitest run tests/unit/ritoPagina.spec.ts tests/unit/darPagina.spec.ts tests/unit/publicacaoPagina.spec.ts` → PASS. **Commit** `feat(p05): página do rito da DAR com CTGRIC e CIG`.

---

### Task 5: Acesso, acessibilidade e documentação

**Files:**
- Modify: `tests/unit/acessoPorPerfil.spec.ts` (acrescentar `'rito-dar'` a `TELAS_ABERTAS`), `tests/unit/guardaRotas.spec.ts` (caso `rito-dar` aberto aos 10 perfis, como `publicacao-dar-plano`), `tests/a11y/telas.ts` (`{ nome: 'rito-dar', rota: '/plano/rito', titulo: 'Rito da DAR: CTGRIC e CIG' }`)
- Modify (docs): `docs/20-nivel2-requisitos/requisitos-funcionais.md` (RF-124 e RF-127: "implementado"; tirar "falta a tela"), `docs/20-nivel2-requisitos/casos-de-uso/UC-18-…md`, `docs/20-nivel2-requisitos/rastreabilidade.md`, `docs/30-nivel3-interface/mapa-telas.md` (linha P-05: implementada; Original `147:390`; aviso `147:3095`), `docs/10-nivel1-negocio/lacunas-norma-sistema.md` (LAC-08), matriz de acesso, `docs/90-kanban/quadro.md` (cartão da P-05 → "Homologação CGOV", WIP), `docs/00-memoria/ESTADO-ATUAL.md` (números da verificação e §4), `docs/superpowers/specs/2026-12-02-p05-rito-dar-ctgric-cig-design.md` (§7: implementado).

- [ ] **Step 1: Atualizar os 3 testes de acesso/varredura** e rodar `npx vitest run tests/unit/acessoPorPerfil.spec.ts tests/unit/guardaRotas.spec.ts` → PASS.
- [ ] **Step 2: Varredura de acessibilidade:** `npm run test:a11y` → 0 violações, incluindo `/plano/rito` (≈10 min; rodar uma vez, no fim).
- [ ] **Step 3: Documentação** conforme a lista acima, sem alterar os identificadores nem as siglas protegidas; rodar `npx vitest run tests/unit/documentacao.spec.ts` → PASS (o hook também roda).
- [ ] **Step 4: Verificação final:** `npm run build` ok; `npm run db:reset` e `npm run test:db` e `npm run test:integracao` → PASS (nada de SQL mudou, serve de prova de que o banco continua igual). **Commit** `docs(p05): rito da DAR implementado; acesso e varredura`.
- [ ] **Step 5 (fim da fase):** `/code-review` nível `medium` no diff da branch; triagem; depois abrir a PR "Fase N: Telas do CTGRIC e do CIG (P-05)" para a `main` (descrição: o que entregou, testes rodados, o que fica: nuvem, Plano de Gestão de Riscos na P-04). O merge só a pedido. Repositório público: conferir o diff antes do push.

**Fora do escopo (fica anotado):** aplicar a migração `20261127001` na nuvem e republicar o front (frente (b), **[AUTORIZAÇÃO]**, juntos); o bloco do Plano de Gestão de Riscos (P-04); o histórico das minutas anteriores na própria página.
