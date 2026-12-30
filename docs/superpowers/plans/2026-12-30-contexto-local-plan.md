# Pasta local para documentos de contexto — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Disponibilizar `contexto-local/` para materiais de apoio ao desenvolvimento sem versionar nem incluir esses materiais em imagens Docker.

**Architecture:** Ignorar todo o conteúdo local, exceto o README instrutivo versionado. Documentar o uso para a pessoa responsável no README da pasta e no README principal; orientar agentes em `AGENTS.md` a consultar esses documentos quando forem pertinentes à tarefa.

**Tech Stack:** Git, Docker, Markdown, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-contexto-local-design.md`

## Global Constraints

- O repositório `lpchagas/cgov-riscos` é público.
- `_temp/` é reservada a importações e nunca deve ser aberta, listada ou lida.
- Não armazenar dados pessoais, dados reais do piloto, segredos ou documentos sem autorização para uso em ferramentas de IA.
- `contexto-local/` não será sincronizada pelo Git.
- `STATUS.md` permanece local: o arquivo é excluído pelo `.git/info/exclude`, deve ser atualizado e copiado ao espelho, mas não adicionado ao commit.
- Escrever documentação em português do Brasil.

## Review Focus

- Arquivos além do README da pasta não podem ser rastreados pelo Git, inclusive em subpastas; validar `git check-ignore -v --no-index contexto-local/arquivo-exemplo.pdf` e `git check-ignore -v --no-index contexto-local/subpasta/arquivo-exemplo.pdf`.
- O README instrutivo deve continuar fora da exclusão do Git; validar que `git check-ignore --no-index contexto-local/README.md` retorna código 1.
- Nenhum documento local deve entrar no contexto de build Docker; conferir a regra para `contexto-local/` em `.dockerignore`.
- As orientações não podem sugerir que arquivos ignorados pelo Git ficam automaticamente seguros para ferramentas de IA; conferir o alerta no guia local.
- A documentação não pode alterar nem enfraquecer a proibição de consultar `_temp/`; conferir a nova orientação em `AGENTS.md`.

---

### Task 1: Criar e documentar a pasta de contexto local

**Files:**
- Modify: `.gitignore` — ignorar o conteúdo de `contexto-local/`, mantendo `contexto-local/README.md` versionável.
- Modify: `.dockerignore` — excluir `contexto-local/` do contexto de build.
- Create: `contexto-local/README.md` — explicar finalidade, como adicionar documentos e limites de privacidade/sincronização.
- Modify: `AGENTS.md` — orientar a consulta dos documentos locais quando forem pertinentes à tarefa, mantendo a regra absoluta sobre `_temp/`.
- Modify: `README.md` — apontar para `contexto-local/README.md` como local de referência não versionada.
- Modify (local only): `STATUS.md` — atualizar o ponto de parada, a data e a decisão ao encerrar a sessão; copiar ao espelho, sem versionar.

**Interfaces:**
- Consome: a regra existente em `AGENTS.md` que proíbe abrir, listar ou ler `_temp/`.
- Produz: uma pasta local cujo README é rastreável, enquanto os demais caminhos sob `contexto-local/` são ignorados pelo Git e pelo Docker.

- [x] **Step 1: Aplicar as regras de exclusão e as orientações documentais** nos cinco arquivos versionáveis de configuração e orientação; no guia local, distinguir explicitamente exclusão do Git de privacidade perante ferramentas de IA.
- [x] **Step 2: Verificar as regras do Git** usando `git check-ignore -v --no-index contexto-local/arquivo-exemplo.pdf` e `git check-ignore -v --no-index contexto-local/subpasta/arquivo-exemplo.pdf` (ambos devem indicar a regra de exclusão) e `git check-ignore --no-index contexto-local/README.md` (deve retornar código 1).
- [x] **Step 3: Confirmar a exclusão do Docker e a preservação da regra de `_temp/`** lendo as alterações em `.dockerignore` e `AGENTS.md`.
- [x] **Step 4: Rodar `npm test`**; esperado: todos os testes passam, inclusive `tests/unit/documentacao.spec.ts`.
- [x] **Step 5: Revisar o diff** e confirmar que nenhuma listagem, leitura ou alteração em `_temp/` ocorreu e que nenhum documento local entrou no diff.
- [x] **Step 6: Atualizar a passagem de bastão** em `STATUS.md` sem apagar decisões anteriores e copiar o arquivo atualizado para `/mnt/c/Projetos/organizador-pessoal/espelho-wsl/radar.md`.
- [x] **Step 7: Fazer commit somente dos arquivos versionáveis desta tarefa**; deixar `STATUS.md` fora do commit por estar excluído localmente. Usar mensagem em português no padrão `docs(contexto-local): adicionar pasta local de contexto` e o trailer `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.
