# Pasta local para documentos de contexto — design

## Intenção

Oferecer um local simples para documentos de apoio usados durante o desenvolvimento, sem publicá-los no GitHub. O repositório `lpchagas/cgov-riscos` é público; `_temp/` já é ignorada pelo Git e não aparece na branch pública, mas é reservada a importações e nunca deve ser aberta, listada ou lida.

## Objetivos

- Criar `contexto-local/` para materiais de referência locais.
- Manter no Git somente um `README.md` curto com as instruções de uso; ignorar os demais arquivos no Git e no contexto de build do Docker.
- Orientar agentes a consultar esses materiais quando forem pertinentes à tarefa.
- Alertar que ignorar arquivos no Git impede sua publicação pelo repositório, mas não os torna seguros para enviar a ferramentas de IA.

## Fora do escopo

- Mover, abrir, listar ou alterar o conteúdo de `_temp/`.
- Versionar documentos de contexto, sincronizá-los entre computadores ou alterar o fluxo de importação existente.
- Armazenar dados pessoais, dados reais do piloto, segredos ou documentos sem autorização para uso em ferramentas de IA.

## Restrições

- O conteúdo do projeto continua em português do Brasil.
- O repositório é público; nenhum arquivo de contexto local pode entrar em commits ou imagens Docker.
- O guia deve ser versionado para explicar a finalidade e o uso seguro da pasta.

## Abordagens consideradas

1. **`contexto-local/` com guia versionado e arquivos restantes ignorados (escolhida):** separa materiais de apoio de `_temp/`, explica o uso aos agentes e preserva os arquivos apenas na máquina. O responsável escolheu esta opção.
2. **Reutilizar `_temp/`:** evita nova pasta, mas mistura documentos de apoio com dados de importação e contraria a regra operacional de nunca consultar `_temp/`.
3. **Usar `docs/01-normativos/`:** aproveita a documentação existente, mas os arquivos são versionados e poderiam ser publicados no repositório público.

## Solução proposta

Adicionar regras ao `.gitignore` para ignorar o conteúdo de `contexto-local/`, liberando apenas `README.md`; adicionar a pasta ao `.dockerignore`; documentar no `README.md` principal e em `AGENTS.md` quando e como os agentes podem consultar os materiais. O guia da pasta explicará limites de privacidade, segurança e que a pasta não sincroniza pelo Git.

## Validação

Confirmar com `git check-ignore` que um arquivo de exemplo dentro da pasta é ignorado, que `README.md` permanece rastreável, e revisar o diff para verificar que nenhum conteúdo de `_temp/` foi acessado ou incluído.
