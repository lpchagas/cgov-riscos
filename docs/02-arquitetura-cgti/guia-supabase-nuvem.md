# Guia de Migração e Integração com o Supabase na Nuvem (etapa D1)

> Este guia orienta, passo a passo, a levar o banco do RADAR do **computador local** para o **Supabase na
> nuvem**, onde vai rodar o piloto da Sede. Foi escrito para quem está começando: cada comando vem com uma
> frase dizendo o que faz e o que deve aparecer na tela. É um **guia vivo**: a cada passo feito, ele é
> atualizado com o que aconteceu de verdade.
>
> Base: Task 6 de [[2026-11-17-etapa-d1-ambiente-piloto-plan]] · desenho §6.1 de
> [[2026-11-17-etapa-d0-d1-piloto-sede-design]] · decisões em [[decisoes-tecnicas-d]] · banco local em
> [[guia-supabase-local]] · cópias em [[guia-copia-restauracao]].
>
> Documentação oficial consultada em **2026-11-20**: "Local development workflow", "Database migrations"
> e a referência da CLI (`supabase login`, `supabase link`, `supabase db push`), em
> <https://supabase.com/docs>. **Antes de repetir um passo, confira se a documentação mudou**: o painel da
> Supabase muda de layout com frequência.

---

## 1. Ideias básicas (leia uma vez)

| Termo | O que é, em uma frase |
| --- | --- |
| **Projeto Supabase** | Um "servidor" completo na nuvem: banco PostgreSQL, login (Auth), arquivos (Storage) e funções. |
| **Ref do projeto** | O identificador técnico do projeto, que aparece no endereço do painel (`.../dashboard/project/<ref>`). O nome pode mudar; o ref nunca muda. |
| **Supabase local** | O mesmo Supabase rodando no seu computador, em Docker (`npm run db:start`). É onde desenvolvemos e testamos. |
| **CLI** | O programa de linha de comando `supabase`, usado aqui por `npx supabase ...` (versão fixada no `package.json`: **2.122.0**). |
| **Migração** | Um arquivo `.sql` em `supabase/migrations/` que cria ou altera tabelas, regras e funções. Elas rodam **em ordem** pelo número no início do nome. |
| **Semente (seed)** | Dados iniciais. No RADAR há duas: `seed.sql` (dados de **referência**: as 8 categorias e o apetite padrão da DAR) e `seed-demonstracao.sql` (usuários e riscos **fictícios**). |
| **RLS** | *Row Level Security*: as regras do próprio banco que decidem quem vê e grava cada linha. É a segurança de verdade do RADAR. |
| **Token de acesso pessoal** | Chave que deixa a CLI agir na sua conta Supabase. Dá acesso a **todos** os seus projetos. |
| **Senha do banco** | Senha do usuário `postgres` do projeto. Pedida pelo `link` e pelo `db push`. |
| **Chave publicável (anon)** | Chave que pode ir para o navegador: sozinha, não abre nada; quem protege os dados é a RLS. |
| **Chave `service_role` / secreta** | Chave que **ignora a RLS**. Nunca vai para o front, para o repositório nem para a conversa. |

### Local × nuvem: quem age onde

| Comando | Onde age |
| --- | --- |
| `npm run db:start`, `npm run db:reset`, `npm run test:db` | Só no **computador** (Docker). |
| `npx supabase db push --remote` | Na **nuvem** (projeto ligado pelo `link`). Desde a CLI 3.3.0, o `db push` é **local por padrão** (conferido em `db push --help`: "Local by default. Pass --remote for the linked project"); sem `--remote`, ele age no banco do computador. `--linked` ainda é aceito, mas saiu da ajuda (obsoleto). |
| `npx supabase db push` (sem flag) | No **computador** (padrão local). |
| `npx supabase db reset` | No **computador** (padrão `--local`). **Nunca** use `--remote` nem `--linked`: apagaria a nuvem. |

> [!tip] Regra de ouro
> Na CLI 3.3.0, `db reset`, `db push`, `db pull` e `db dump` são todos **locais por padrão**; só
> `--remote` leva o comando ao projeto ligado. **Na dúvida, escreva o alvo**: `--local` ou `--remote`.
> (Na CLI 2.122.0, `db push`, `db pull` e `db dump` iam ao projeto ligado por padrão; o histórico da
> seção 4 foi escrito nesse tempo e fica como foi.)

---

## 2. O projeto do piloto

| Item | Valor |
| --- | --- |
| Nome no painel | `cgov-riscos-v3.0` (antes `cgov-riscos-v2.1`) |
| Ref | `bekqcwaolpbhpxzcdyhx` |
| Endereço da API | `https://bekqcwaolpbhpxzcdyhx.supabase.co` |
| Região | São Paulo (`sa-east-1`) |
| Plano | Gratuito (limite: 2 projetos ativos por organização) |
| Postgres | 17 |
| Quem administra o painel | Só o responsável pelo projeto (decisão D0-6) |

### Onde fica cada segredo (nada disso vai para o Git)

| Segredo | Onde fica |
| --- | --- |
| Senha do banco | Gerenciador de senhas do responsável |
| Token da CLI | `~/.supabase/access-token` (ou o cofre do sistema), fora do repositório |
| Ligação com o projeto | `supabase/.temp/` (ignorada pelo Git) |
| Chave `service_role` / secreta | Só no painel da Supabase; nunca copiada para arquivo |

---

## 3. Regras do projeto para a nuvem

1. **Autorização a cada passo.** Nada é feito na nuvem sem o "sim" do responsável para **aquele** passo
   (`AGENTS.md`, "Regras do piloto da Sede").
2. **Nunca** aplicar `seed-demonstracao.sql` nem rodar `sync:estrutura -- --sim` na nuvem.
3. **Nunca** usar `npx supabase db push --include-seed` (a documentação desaconselha em produção).
4. **Nunca** usar `npx supabase db reset` com `--remote` ou `--linked`.
5. A Edge Function `gerenciar-acesso` **não** é publicada na D1 (ela envia e-mail; vai na D2, com trava).
6. Nenhum dado real antes do **Registro de Decisão** assinado ([[registro-decisao-piloto-sede]]).
7. Mudança de banco (campo, tabela, regra) **só por migração nova**, testada no local antes
   (seção 8 deste guia), e nunca pelo editor do painel.

---

## 4. Histórico do que já foi feito

| Data | Passo | Resultado |
| --- | --- | --- |
| 2026-11-20 | Escolha do projeto | O responsável decidiu **reaproveitar** o `cgov-riscos-v2.1` (zerado) em vez de criar `radar-piloto-sede`. O desenho §6.1 previa essa troca. |
| 2026-11-20 | Conferência antes de apagar (só leitura) | 14 tabelas antigas, **todas vazias**; 5 funções antigas; 1 conta de login de teste (abril/2026, sem uso); nenhuma Edge Function, arquivo ou histórico de migrações. |
| 2026-11-20 | Zerar o banco antigo | Feito pelo responsável no SQL Editor (comando na seção 5.1). Conferido depois: `public` sem tabelas, `auth.users` = 0. |
| 2026-11-20 | Renomear | `cgov-riscos-v3.0`. O ref não mudou. |
| 2026-11-20 | Senha do banco | Redefinida pelo responsável e guardada no gerenciador de senhas. |
| 2026-11-20 | Login da CLI (computador de casa) | Ok: token criado com o nome `cli_<usuário>@<computador>_<número>`. |
| 2026-11-20 | `link` com o ref `bekqcwaolpbhpxzcdyhx` | Ok (`Finished supabase link.`); **não pediu a senha**. |
| 2026-11-20 | Prévia (`db push --dry-run`) | Ok: as 12 migrações listadas, na ordem; nada aplicado. |
| 2026-11-20 | `db push --linked` | Ok: 12 migrações aplicadas (`Finished supabase db push.`). Conferido pelo MCP: histórico com as 12, na ordem; 12 tabelas no `public`, todas com RLS ligada e com políticas; 0 linhas em todas e em `auth.users`. |
| 2026-11-20 | Dados de referência (`seed.sql`) | Ok, aplicado pelo Claude via MCP (`execute_sql`, numa transação), com autorização. 8 categorias (ids 1 a 8; Integridade com 6 subcategorias); contador em 8; `auditoria_log` = 8 (a trilha registra as inclusões da DAR, como no local). |
| 2026-11-20 | Auth | Cadastro avulso **desligado** pelo responsável (estava ligado); login anônimo já estava desligado. Conferido pelo endereço público `/auth/v1/settings` (seção 7.4). Detalhe: a mudança só vale depois de clicar em **Save changes**. |
| 2026-11-20 | Conferência final (Task 6) | Ok. Nuvem igual ao local: 12 tabelas com as mesmas colunas, 49 políticas de RLS; 1 função a mais (`rls_auto_enable`, da Supabase). *Advisors*: nenhuma tabela sem RLS; avisos registrados na seção 7.5. |
| 2026-11-22 | Conferência antes da migração `20261122001` (só leitura, LAC-14 e LAC-15) | Ok, pelo Claude via MCP, com autorização: 0 riscos; categorias ids 1 a 8 antigas; coluna JSONB presente; `subcategorias_risco` ausente; `auditoria_log` = 8; 12 migrações, a última `20261117001`. |
| 2026-11-22 | `db push --linked` (1ª tentativa) | **Recusado no primeiro comando**, sem gravar nada: `LOCK TABLE can only be used in transaction blocks` (25P01). O `db push` manda o arquivo num lote só, sem `BEGIN`, e o `LOCK TABLE` solto não é aceito assim. Conferido por leitura: nuvem igual a antes. Corrigido no commit `cbbe8c3` (trava dentro de um bloco `DO`). |
| 2026-11-22 | `db push --linked` (2ª tentativa) | Ok, rodado pelo responsável: só a `20261122001` listada e aplicada (`Finished supabase db push.`). |
| 2026-11-22 | Conferência depois da migração (só leitura) | Ok: 8 categorias (2 Operacional, 3 Financeiro/Orçamentário, 4 Legal, 5 Integridade, 6 Reputação, com o apetite de antes; 9, 10 e 11 com `pendente_dar`); 6 subcategorias da Integridade; coluna JSONB ausente; `CHECK` dos nomes, chave estrangeira e gatilho `trg_riscos_exige_subcategoria` presentes; contador em 11; 0 riscos; `auditoria_log` = 19 (11 novas de `categorias_risco`: 3 exclusões, 3 inclusões e 5 alterações, todas sem usuário). |
| 2026-11-22 | Conferência antes da migração `20261122002` (só leitura, LAC-13) | Ok, pelo Claude via MCP, com autorização: 0 riscos na nuvem, logo nenhum risco crítico (ou Pendente de DAR) com "Aceitar" ou sem ação, em nenhuma situação do fluxo. Nada a decidir caso a caso. |
| 2026-11-22 | `db push --linked` (LAC-13) | Ok, pelo Claude, com autorização: prévia (`--dry-run`) listou só a `20261122002`; aplicada (`Finished supabase db push.`). |
| 2026-11-22 | Conferência depois da migração (só leitura) | Ok: 14 migrações, a última `20261122002`; as 4 funções novas presentes (`fn_trava_risco_critico` e as 3 `fn_base_*`); `authenticated` **não** executa `fn_base_validar_risco`, mas executa `validar_risco`; `salvar_ficha_risco` continua `SECURITY INVOKER`. |
| 2026-11-22 | `db push --linked` (LAC-13, 2ª migração) | Ok, pelo Claude, com autorização: prévia listou só a `20261122003` (gatilho `trg_riscos_trava_aceitar_critico`, achado da revisão final); aplicada (`Finished supabase db push.`). Conferido por leitura: 15 migrações, a última `20261122003`; gatilho presente em `riscos`; 0 riscos. |
| 2026-11-23 | Conferência antes da migração `20261122004` (só leitura, LAC-03) | Ok, pelo Claude via MCP, com autorização: 0 riscos, 0 KRIs (`indicadores_kri`), 0 medições, 0 riscos com KRI; 15 migrações, a última `20261122003`; `auditoria_log` = 19. Não há dado para mover nem aprovado antigo fora da regra. |
| 2026-11-23 | `db push --linked` (LAC-03) | Ok, pelo Claude, com autorização: prévia (`--dry-run`) listou só a `20261122004`; aplicada (`Finished supabase db push.`). |
| 2026-11-23 | Conferência depois da migração (só leitura) | Ok: 16 migrações, a última `20261122004`; `kri_riscos` presente, com RLS ligada e sem `UPDATE` para `authenticated`; `indicadores_kri` com `objeto_id` e sem `risco_id`; `fn_kri_completo` e `kri_total_riscos` presentes (`authenticated` executa, `anon` não); 0 riscos, 0 KRIs, 0 medições, 0 ligações; `auditoria_log` = 19 (igual a antes). Aprovados antigos fora da regra: nenhum (0 riscos). |
| 2026-11-23 | `db push --linked` (LAC-03, 2ª migração) | Ok, pelo Claude, com autorização: prévia listou só a `20261123001` (travas de linha nos gatilhos de `kri_riscos`, achados do CodeRabbit na PR #17); aplicada. Conferido por leitura: 17 migrações, a última `20261123001`; `fn_kri_riscos_mesmo_objeto` com `FOR SHARE` no KRI e `FOR NO KEY UPDATE` no risco, `fn_kri_grupo_mesmo_objeto` com `FOR SHARE`, `fn_kri_riscos_apaga_orfao` com `FOR UPDATE`; 0 riscos, 0 KRIs, `auditoria_log` = 19. |
| 2026-11-24 | Conferência antes de atualizar o Postgres (só leitura, seção 5.4) | Ok, pelo Claude via MCP, com autorização: versão `17.6.1.104`; 0 riscos, 0 KRIs, 0 contas em `auth.users` (sem dados reais, cópia dispensada); 17 migrações, a última `20261123001`; banco com 13 MB; nenhum *slot* de replicação; nenhuma das extensões de cuidado (`timescaledb`, `plv8`, `pgjwt`). |
| 2026-11-24 | Atualizar o Postgres (seção 5.4) | Ok, feito pelo responsável no painel (**Upgrade project**), com autorização: de `17.6.1.104` para `17.12.0.000`. |
| 2026-11-24 | Conferência depois da atualização (só leitura, seção 5.4) | Ok, pelo Claude via MCP: `get_project` mostra `17.12.0.000` e `ACTIVE_HEALTHY` (`version()` = PostgreSQL 17.12); 17 migrações, a última `20261123001` (igual a antes); 14 tabelas em `public`, todas com RLS; 0 riscos, 0 KRIs, 0 contas; 8 categorias e 6 subcategorias; extensões sem mudança de risco. *Advisors* sem aviso novo por causa da atualização: SECURITY DEFINER para `authenticated` 23 (eram 21 em 2026-11-20; as 2 a mais são `kri_total_riscos` e `cgov_grava_no_kri_preliminar`, da LAC-03), `anon` 1 (`rls_auto_enable`, D1-P1), *search_path* mutável 3 (D1-P2), chave estrangeira sem índice 11, índice não usado 9 e várias políticas permissivas 15 (os acréscimos vêm de `indicadores_kri` e `kri_riscos`, da LAC-03). As `20261123002` e `20261123003` continuam esperando o fim da Fase 2. |
| 2026-11-25 | Conferência antes da migração `20261123002` (só leitura, LAC-03, alerta do KRI) | Ok, pelo Claude via MCP, com autorização: 17 migrações, a última `20261123001`; 0 riscos, 0 KRIs, 0 medições, 0 contas; `feriados` e `alertas_kri` ausentes; 14 tabelas; `auditoria_log` = 19. |
| 2026-11-25 | `db push --remote` (LAC-03, alerta do KRI) | Ok, pelo Claude, com autorização. Para aplicar **uma migração por vez** (o `db push` leva todas as pendentes), a `20261123003` saiu da pasta `supabase/migrations/` durante o comando e voltou logo depois (git sem mudança). Prévia (`--dry-run`) listou só a `20261123002`; aplicada (`Finished supabase db push.`). |
| 2026-11-25 | Conferência depois da migração (só leitura) | Ok: 18 migrações, a última `20261123002`; 16 tabelas; `feriados` (26 feriados) e `alertas_kri` (0) com RLS ligada; gatilhos novos em `medicoes_kri` e `indicadores_kri` (`trg_medicao_calcula_alerta`, `trg_medicao_abre_alerta`, `trg_medicao_abre_alerta_update`, `trg_medicao_protege_alerta`, `trg_medicao_trava_troca_kri`, `trg_kri_reconverte_limite`, `trg_kri_protege_alerta_comunicado`, `trg_auditoria_alertas_kri`); `fn_somar_dias_uteis`, `fn_dias_uteis_entre` e `fn_hoje` presentes; 0 riscos; `auditoria_log` = 45 (as 26 linhas novas são a carga dos feriados). *Advisors* de segurança sem aviso novo. |
| 2026-11-25 | Conferência antes da migração `20261123003` (só leitura, LAC-04) | Ok, pelo Claude via MCP, com autorização: 18 migrações, a última `20261123002`; 0 riscos, 0 alertas; `comunicacoes_cgov` e `comunicacoes_riscos` ausentes; 16 tabelas; `auditoria_log` = 45. |
| 2026-11-25 | `db push --remote` (LAC-04) | Ok, pelo Claude, com autorização: prévia listou só a `20261123003`; aplicada (`Finished supabase db push.`). |
| 2026-11-25 | Conferência depois da migração (só leitura) | Ok: 19 migrações, a última `20261123003`; 18 tabelas; `comunicacoes_cgov` e `comunicacoes_riscos` com RLS ligada; visões `alertas_kri_situacao` e `comunicacoes_cgov_situacao`; `enviar_comunicacao` e `registrar_ciencia_comunicacao` executáveis por `authenticated` e não por `anon`; as funções dos gatilhos não são executáveis por ninguém; 0 comunicações, 0 riscos; `auditoria_log` = 45 (igual). *Advisors* de segurança: **1 aviso novo, esperado** — `registrar_ciencia_comunicacao` é `SECURITY DEFINER` executável por `authenticated` (mesmo caso de `validar_risco` e `homologar_risco`): tem `search_path` vazio e recusa quem não é CGOV ("Somente a CGOV registra a ciência da comunicação"). |
| 2026-11-27 | Site URL e URL de retorno (seção 7.3, Task 7) | Ok, feito pelo responsável no painel, com autorização, depois da publicação do front no Cloudflare Pages ([[guia-ambiente-piloto]]): Site URL `https://radar-icmbio.pages.dev`; URL de retorno `https://radar-icmbio.pages.dev/entrar/retorno`. |
| 2026-12-12 | Religar o projeto (estava **pausado**, `INACTIVE`, por falta de uso no plano gratuito) | Ok, pelo Claude via MCP (`restore_project`), com autorização: `ACTIVE_HEALTHY` em poucos minutos. |
| 2026-12-12 | Conferência antes da `20261127001` (só leitura, seção 8.1, passo 1) | Ok, com autorização: 0 riscos (0 aprovados), 0 perfis, sem tabelas `dar_*`; apetites gravados: Operacional `moderado`; Financeiro, Legal, Integridade e Reputação `baixo`; as outras 3 `pendente_dar`. |
| 2026-12-12 | Prévia e `db push --linked` (rito da DAR, passos 2 e 4) | Ok, pelo Claude, com autorização: prévia listou só a `20261127001`; aplicada (`Finished supabase db push.`). |
| 2026-12-12 | Publicação do front (passo 5) | Ok, pelo Claude, com autorização, a partir da `main` (`332164f`): `wrangler pages deploy`, logo depois da migração. |
| 2026-12-12 | Conferência depois (só leitura, passo 6) | Ok: 4 tabelas `dar_*` e a visão `dar_situacao` (com `ultimo_evento_id`); 7 RPCs; 17 gatilhos `trg_auditoria_%`; as 8 categorias `pendente_dar`, com os valores antigos na minuta nº 1; `UPDATE` direto em `categorias_risco` sem permissão; `conferir:csp` sem violações; `/entrar` sem a faixa de demonstração. *Advisors* de segurança: só os avisos já conhecidos (`search_path` de 3 funções do cálculo, `rls_auto_enable`) e as RPCs `SECURITY DEFINER` para quem tem login, que conferem o perfil por dentro. |
| *(próximo)* | Contas e Edge Function `gerenciar-acesso` | D2. |

> [!note] Proteção da própria Supabase
> O projeto tem um gatilho da plataforma chamado `ensure_rls` (função `rls_auto_enable`) que **liga a RLS
> sozinho** em toda tabela nova. O Supabase local não tem esse gatilho. Isso não atrapalha: todas as
> tabelas das nossas migrações já ligam a RLS. Ele foi mantido.

---

## 5. Usar o painel da Supabase

### 5.1 Rodar SQL no painel (SQL Editor)

**Para que serve:** escrever um comando SQL e executá-lo direto no banco da nuvem. Use só para
conferências ou para passos autorizados; **mudança de estrutura vai por migração**.

1. Abra o link direto (funciona mesmo que o menu mude de nome):
   `https://supabase.com/dashboard/project/bekqcwaolpbhpxzcdyhx/sql/new`
   No painel novo (novembro/2026), o item do menu com o ícone `>_` aparece como **Explorer**; a
   documentação ainda chama a tela de **SQL Editor**.
2. Cole o comando e clique em **Run** (ou **Ctrl + Enter**).
3. Se o comando apagar algo, o painel pede confirmação de **consulta destrutiva**: leia antes de confirmar.
4. Esperado: `Success. No rows returned` (ou a tabela com o resultado). Erro em vermelho: **não repita**,
   copie a mensagem e peça ajuda.

Comando usado para zerar o projeto antigo, em 2026-11-20 (registro histórico; **não rode de novo**):

```sql
begin;  -- tudo entre begin e commit é aplicado de uma vez, ou nada
drop table if exists public.estrutura_organizacional, public.processos, public.categorias_risco,
  public.perfil_usuario, public.riscos, public.controles, public.avaliacoes_risco,
  public.planos_tratamento, public.acoes_tratamento, public.evidencias, public.revisoes_risco,
  public.eventos_risco, public.comentarios, public.auditoria cascade;
drop function if exists public.auth_email(), public.fn_set_atualizado_em(), public.auth_perfil(),
  public.auth_unidade_id(), public.fn_auditoria() cascade;
delete from auth.users;
commit;
```

### 5.2 Renomear o projeto

`https://supabase.com/dashboard/project/bekqcwaolpbhpxzcdyhx/settings/general` → campo
**Project name** → **Save**. Só o nome muda; o ref e os endereços continuam iguais.

### 5.3 Redefinir a senha do banco

`https://supabase.com/dashboard/project/bekqcwaolpbhpxzcdyhx/database/settings` → **Database password**
→ **Reset database password** → **Generate a password** → copie para o gerenciador de senhas →
**Reset password**. A documentação avisa: a senha nova **pode levar alguns minutos** para valer.

### 5.4 Atualizar a versão do Postgres **[AUTORIZAÇÃO]**

**Por quê (2026-11-24):** a imagem **17.6.1.104** tem um defeito na extensão `supautils`: quando o papel
`anon` ou `authenticated` chama uma função sem permissão, o servidor cai (*segmentation fault*) em vez de
responder "permission denied". No banco local isso derrubava 5 arquivos de teste; na nuvem, um visitante
que chamasse pela API uma função sem permissão poderia derrubar as conexões do banco. As versões 17.11 e
17.12 respondem certo. O responsável autorizou a atualização em 2026-11-24.

**Como (documentação da Supabase, "Upgrading", atualização no lugar com `pg_upgrade`):**

1. **Antes:** confira se há dados reais. Se houver, faça a cópia cifrada do [[guia-copia-restauracao]]
   antes de tudo. Se a atualização falhar, a Supabase volta o banco original sozinha, mas a cópia é a rede
   de segurança.
2. Escolha um horário sem uso: o banco e a API **ficam fora do ar** durante a atualização (minutos, num
   banco pequeno; a regra da Supabase é cerca de 100 MB por segundo).
3. Abra `https://supabase.com/dashboard/project/bekqcwaolpbhpxzcdyhx/settings/infrastructure`.
4. Na seção do Postgres, veja a versão atual (`17.6.1.104`) e a oferecida. Clique em **Upgrade project**
   e confirme. Se o botão não aparecer, o projeto ainda não tem versão nova liberada: avise o Claude e
   não faça "pausar e restaurar" (só vale para o plano gratuito e tem outros efeitos).
5. Espere o painel mostrar o projeto saudável de novo (*Healthy*).
6. **Depois:** peça ao Claude a conferência só de leitura: versão nova pelo MCP (`get_project`), lista de
   migrações igual à de antes, tabelas com RLS e o *Advisors* sem aviso novo. Registre na tabela da seção 4.

**Feito em 2026-11-24:** `17.6.1.104` → `17.12.0.000`, conferido por leitura no mesmo dia (seção 4).

Observações: a atualização não aplica migração nenhuma (as `20261123002` e `20261123003` continuam
esperando o front da Fase 2); as senhas dos papéis da Supabase são migradas sozinhas para `scram-sha-256`;
o projeto não usa replicação lógica nem `timescaledb`/`plv8`, que a documentação lista como cuidados.

---

## 6. Aplicar as migrações na nuvem (CLI)

Abra o terminal do VS Code (**Terminal → New Terminal**) e confira que a linha termina em
`~/projetos/cgov-riscos$` (se não, `cd ~/projetos/cgov-riscos`).

### 6.1 Entrar na conta pela CLI (uma vez por computador)

```bash
npx supabase login
```
- A CLI diz `Press Enter to open browser and login automatically`: tecle **Enter**. Se o navegador não
  abrir (comum no WSL), ela mostra `Here is your login link...`: copie o link e abra no navegador.
- No navegador, entre na conta Supabase e autorize. A página mostra um **código de verificação** curto
  (8 caracteres): copie e cole no terminal em `Enter your verification code`.
- Esperado: `Token cli_... created successfully.` e `You are now logged in. Happy coding!`
- O código de verificação vale **uma vez só**; depois de usado, não serve para mais nada.
- Para ver ou apagar os tokens criados: `https://supabase.com/dashboard/account/tokens` (apague o token
  de um computador que você não usa mais).
- O aviso "A new version of Supabase CLI is available" pode ser ignorado: o projeto está fixado na
  3.3.0 (desde 2026-11-24) e atualizar é uma decisão separada.

### 6.2 Ligar o repositório ao projeto (uma vez por computador)

```bash
npx supabase link --project-ref bekqcwaolpbhpxzcdyhx
```
- Esperado: `Finished supabase link.`
- Histórico: na CLI 2.122.0 (2026-11-20), o `link` **não pediu a senha do banco**: a CLI usou o token do passo 6.1
  (a linha `Initialising login role...` aparece no comando seguinte). A documentação ainda fala que a
  senha pode ser pedida; se pedir, digite a senha (nada aparece enquanto digita; é normal). A senha
  continua necessária para a cópia cifrada ([[guia-copia-restauracao]]).
- Se mostrar diferenças de configuração ou fizer perguntas, **não aceite**: copie a mensagem e peça ajuda.
- O `link` grava em `supabase/.temp/postgres-version` a versão do Postgres da nuvem. Desde 2026-11-24, o
  `npm run db:start` apaga esse arquivo (`scripts/banco-local-imagem.mjs`) para o banco **local** subir com
  a imagem padrão do CLI 3.3.0, sem o defeito da 17.6.1.104 (seção 5.4). A ligação com a nuvem não muda.

### 6.3 Prévia (não muda nada)

```bash
npx supabase db push --remote --dry-run
```
- `--dry-run` = "ensaio": mostra o que **seria** aplicado, sem aplicar. `--remote` = no projeto ligado
  (na CLI 3.3.0 o padrão é o banco local).
- Esperado: `DRY RUN: migrations will *not* be pushed to the database.`, depois `Would push these
  migrations:` com a lista das **12 migrações**, de `20261109001_schema_radar.sql` a
  `20261117001_leitura_acoes_e_gravacao_ficha.sql`.
- Confira a lista antes de seguir.
- Escreva sempre o alvo (`--remote`): sem ele, a CLI 3.3.0 age no banco **local**.

> [!danger] PARE: migrações da Fase 1 do alerta do KRI e das comunicações
> **Não aplique** `20261123002_lac03_alerta_kri.sql` e `20261123003_lac04_comunicacoes_cgov.sql` na nuvem
> antes do front da Fase 2 e de **nova autorização** do responsável. Se a prévia (`--dry-run`) listar essas
> duas migrações, **pare** e não rode o `db push` real.

### 6.4 Aplicar **[AUTORIZAÇÃO]**

```bash
npx supabase db push --remote
```
- Pergunta `Do you want to push these migrations to the remote database? [Y/n]`: responda `Y`.
- Na primeira vez, a CLI cria a tabela `supabase_migrations.schema_migrations`, que guarda **quais
  migrações já rodaram**. Por isso, nas próximas vezes, o `db push` aplica **só as novas**.
- Esperado: uma linha `Applying migration ...` para cada uma das 12 e `Finished supabase db push.`

Resultado real (2026-11-20): a pergunta apareceu com a lista das 12 migrações; resposta `Yes`; uma linha
`Applying migration ...` para cada uma; `Finished supabase db push.` Nenhum erro.

---

## 7. Completar o banco: referência, Auth e conferência

### 7.1 Dados de referência **[AUTORIZAÇÃO]**

Aplicar **só** o `supabase/seed.sql`: as 8 categorias do Quadro 2, com as 6 subcategorias de Integridade do Quadro 3, o apetite padrão da DAR e o acerto do contador (`setval`, para a próxima categoria ser a 12).
**Atenção ao que está na nuvem:** o `seed.sql` foi trocado em 2026-11-22 (LAC-14 e LAC-15). Em 2026-11-20 foi aplicado, na nuvem, o **seed antigo** (categorias 1 a 8, do sistema antigo); o banco do piloto **não** é refeito por este arquivo, e sim alinhado pela migração `20261122001`, na seção 7.1.1. O `seed.sql` novo vale para um banco novo (por exemplo, `db:reset` local). Aquele seed antigo foi aplicado pelo Claude via MCP, numa transação (`begin ... commit`); o seed novo também pode ser
colado no SQL Editor (seção 5.1).

- Resultado de 2026-11-20 (seed antigo): `setval` = 8; 8 linhas em `categorias_risco`; **8 linhas em `auditoria_log`** (a trilha de
  auditoria registra as inclusões da DAR; no local acontece o mesmo). Numa nuvem nova com o seed atual, o esperado é
  `setval` = 11, 8 categorias (ids 2 a 6 e 9 a 11) e 6 subcategorias.
- O comentário no topo do `seed.sql` foi corrigido em 2026-11-22: o arquivo traz só as categorias e as
  subcategorias; as unidades vêm do importador e os dados de demonstração, do `seed-demonstracao.sql`.

### 7.1.1 Alinhar as categorias e subcategorias do piloto ao Quadro 2 e ao Quadro 3 **[AUTORIZAÇÃO]**

> **Situação em 2026-11-22: aplicado na nuvem.** A migração `20261122001` ([[0019-categorias-e-subcategorias-literais-sem-conversao-automatica|ADR-0019]]) foi aplicada no piloto na Fase 2 do plano, passo a passo e com autorização; a 1ª tentativa do `db push` foi recusada sem gravar nada (trava fora de bloco `DO`). Resultado e conferência no histórico da seção 4.

> **Antes, uma ressalva sobre a versão do Postgres.** A nuvem roda o Postgres **17.6.1.104**, o mesmo que o `supabase link` grava em `supabase/.temp/postgres-version`. Com essa imagem no computador local, o teste pgTAP `030_alcance.test.sql` (perto da linha 124) derrubou o Postgres (segmentation fault) e levou junto o resto da rodada. Os testes desta fase rodaram com a versão `17.11.0.006`. A migração em si não depende disso, mas a causa **ainda não foi investigada** (veja a pendência no [[ESTADO-ATUAL]]).

O que a migração faz, em uma transação: (1) **recusa** com erro, listando os `codigo_radar`, se houver risco nas categorias 1, 7 ou 8, com subcategoria fora do Quadro 3, de Integridade sem subcategoria ou com subcategoria fora da Integridade, e também se houver categoria que ela não sabe alinhar (id fora de 1 a 8, ou nome que não é dos 8 antigos nem dos 8 do Quadro 2: a mensagem lista "id - nome"); (2) cria `subcategorias_risco`; (3) alinha as categorias existentes (nome e descrição dos ids 2 a 6, apaga os ids 1, 7 e 8, cria os ids 9 a 11 como `pendente_dar`, cria as 6 subcategorias, `setval` = 11); (4) remove a coluna JSONB e liga o `CHECK`, a chave estrangeira e o gatilho. Não toca no apetite das categorias 2 a 6.

Passos (cada um pede o aval na hora, e o 3 é só leitura):

1. **[AUTORIZAÇÃO]** Conferência de leitura no projeto `cgov-riscos-v3.0`: `select count(*) from riscos;` e `select id, nome from categorias_risco order by id;`. Esperado: 0 riscos e os ids 1 a 8 antigos. Se houver risco, ou categoria com outro id ou outro nome, **parar** e mostrar ao responsável.
2. **[AUTORIZAÇÃO]** `npx supabase db push` (sem `--include-seed`), conferindo na lista que só a `20261122001` vai ser aplicada.
3. Conferir de novo (leitura): 8 categorias com os ids 2 a 6 e 9 a 11; 6 subcategorias; coluna JSONB ausente; linhas novas em `auditoria_log` só de `categorias_risco` (3 exclusões, 3 inclusões e 5 alterações, sem usuário logado; a tabela `subcategorias_risco` não tem gatilho de auditoria, então as 6 inclusões de subcategoria não aparecem na trilha). Registrar o resultado e a data no histórico da seção 4.

### 7.2 Desligar o cadastro avulso **[AUTORIZAÇÃO]**

1. Abra `https://supabase.com/dashboard/project/bekqcwaolpbhpxzcdyhx/auth/providers`
   (*Authentication → Sign In / Providers*, aba **Supabase Auth**).
2. No quadro **User Signups**: desligue **Allow new users to sign up**; confira que **Allow anonymous
   sign-ins** está desligada. Não mexa em **Allow manual linking** (desligada) nem em **Confirm email**
   (ligada).
3. Clique em **Save changes**. **Sem isso, nada muda** (aconteceu em 2026-11-20: a chave aparecia
   desligada na tela, mas o servidor continuava com o cadastro ligado até o clique).

Por que: só contas criadas pela CGOV podem existir (D0-6). Desligar o cadastro **não impede** a criação
de contas pelo servidor na D2.

### 7.3 Site URL e URLs de retorno

Configuradas em 2026-11-27, na Task 7 (*Authentication → URL Configuration*): **Site URL** `https://radar-icmbio.pages.dev` e, em **Redirect URLs**, só `https://radar-icmbio.pages.dev/entrar/retorno` (o caminho para onde o RADAR manda o link de acesso, em `src/stores/authStore.ts`). A documentação da Supabase recomenda o caminho exato em produção, sem `**`. Se o endereço do front mudar, troque os dois aqui. Detalhes do front: [[guia-ambiente-piloto]].

### 7.4 Como conferir o Auth sem entrar no painel (só leitura)

O Auth tem um endereço público que **informa** a configuração e não muda nada. Precisa da chave
publicável (`sb_publishable_...`, que pode ser pública; veja em *Project Settings → API Keys*):

```bash
curl -s https://bekqcwaolpbhpxzcdyhx.supabase.co/auth/v1/settings -H "apikey: <chave publicável>"
```

- `"disable_signup": true` → cadastro avulso **desligado** (o que queremos).
- `"anonymous_users": false` (dentro de `external`) → login anônimo **desligado**.

### 7.5 Conferência final e avisos do *Advisors*

*Advisors* é o "verificador" da Supabase (menu **Advisors**, ou `get_advisors` pelo MCP): aponta riscos
de segurança e de desempenho. Resultado em 2026-11-20:

| Aviso | Quantos | Leitura |
| --- | --- | --- |
| Tabela sem RLS | **0** | ✅ O critério da Task 6. |
| SECURITY DEFINER executável por usuário logado | 21 | **Esperado.** São as funções do fluxo e do alcance (`validar_risco`, `homologar_risco`, `unidades_visiveis`...), que conferem quem chama por dentro. Decisão das etapas B1 e B3. |
| SECURITY DEFINER executável sem login (`anon`) | 1 | É a `rls_auto_enable`, **da própria Supabase** (não é nossa). Pendência D1-P1 em [[decisoes-tecnicas-d]]. |
| *search_path* mutável | 3 | `calcular_nivel_inerente_q7`, `classificar_nivel_q8`, `trigger_calcular_risco_radar`: funções do **cálculo**. Corrigir exige migração e autorização (pendência D1-P2). |
| Chave estrangeira sem índice / índice não usado | 11 / 7 | Informativos; o banco está vazio. Rever com dados reais (pendência D1-P3). |
| Várias políticas permissivas na mesma ação | 13 | **Esperado** pelo desenho (ex.: "CGOV grava no preliminar" + "a unidade grava no próprio"). |

Comparação com o local (contagem de colunas por tabela, políticas e funções): **igual**, com uma função a
mais na nuvem (`rls_auto_enable`).

---

## 8. Como levar uma mudança de banco para a nuvem no futuro

Exemplo: a revisão da interface pede um **campo novo** numa tabela.

1. Decidir e registrar a mudança (plano da etapa; mudança de cálculo, alcance, RLS ou fluxo precisa de
   autorização, conforme o `AGENTS.md`).
2. Criar a migração nova em `supabase/migrations/` (número maior que o último), com comentários
   didáticos.
3. Testar **no local**: `npm run db:reset && npm run test:db` e `npm test`. Não troque o `db:reset` por um teste
   do trecho novo dentro de um `BEGIN`: o `db push` roda o arquivo sem `BEGIN`, e comandos como `LOCK TABLE`
   solto passam num caso e falham no outro (aconteceu em 2026-11-22, seção 4).
4. Commit na branch de trabalho.
5. Na nuvem **[AUTORIZAÇÃO]**: `npx supabase db push --remote --dry-run` (deve listar **só** a migração
   nova) e depois `npx supabase db push --remote`.

> [!warning] Antes e depois dos dados reais
> Enquanto a nuvem está **vazia** (até a carga da D3), uma migração nova é só mais um `db push`. Depois que
> existirem dados reais, faça antes uma **cópia cifrada** ([[guia-copia-restauracao]]) e teste a migração
> numa restauração local dessa cópia.

### 8.1 Roteiro: migração `20261127001` (rito da DAR) e front, juntos **[AUTORIZAÇÃO a cada passo]**

**Executado em 2026-12-12** (registro na seção 4). O texto abaixo fica como modelo. **Estado em 2026-12-02:** a `20261127001_lac08_rito_dar.sql` existia só no banco **local** (LAC-08, [[0022-apetite-so-muda-pela-portaria-da-dar|ADR-0022]]). O front publicado hoje em <https://radar-icmbio.pages.dev> ainda grava o apetite direto em `categorias_risco`; depois da migração isso é recusado (`42501`). Por isso os passos 4 e 5 saem **um logo depois do outro**, sem pausa. Hoje ninguém entra no piloto (sem contas), então a janela entre os dois não afeta usuários.

**O que a migração faz na nuvem** (é lá que a conversão tem efeito): cria 4 tabelas, a visão `dar_situacao` (com a última reprovação do CIG) e 7 RPCs; liga a trilha de auditoria às 4 tabelas (passa a haver 17 gatilhos `trg_auditoria_%`, e a função `fn_registrar_auditoria` é substituída por uma versão com os ramos novos); fecha o `INSERT`, `UPDATE` e `DELETE` direto em `categorias_risco`; e, se alguma categoria tiver apetite sem portaria, devolve **todas** a "Pendente de DAR" e guarda os valores antigos como a **minuta nº 1** (`fn_dar_converter_sem_portaria`). A reavaliação dos riscos aprovados aplica a trava do risco crítico (LAC-13 e LAC-03): o aprovado sem tratamento ou sem KRI completo volta à **unidade**, mesmo que já fosse crítico (Alto e Extremo também). Por isso, no passo 1, conte também os aprovados que não têm KRI completo.

| Passo | O que fazer | Onde | Autorização |
| --- | --- | --- | --- |
| 0 | Pré-condições: a PR da Fase 4 mesclada na `main`; `git status` limpo; `git switch main && git pull --ff-only && npm ci`; Docker e banco local no ar. | Computador | não |
| 1 | Conferir o estado da nuvem **por leitura**: `select id, nome, apetite_declarado from public.categorias_risco order by id;` e a contagem de riscos aprovados (`select count(*) from public.riscos where status_fluxo = 'aprovado';`). Anotar o resultado aqui (seção 4). | SQL Editor (seção 5.1) | **sim** |
| 2 | Prévia: `npx supabase db push --remote --dry-run`. Deve listar **só** a `20261127001_lac08_rito_dar.sql`. Se listar outra, **pare** (seção 9). | Terminal | **sim** |
| 3 | Preparar o front **sem publicar**: `npm run build` em modo real, `npm run conferir:dist`, `npm run preparar:publicacao -- --destino cloudflare --origem https://bekqcwaolpbhpxzcdyhx.supabase.co` (comandos completos em [[guia-ambiente-piloto]], seção 3). | Terminal | não (só local) |
| 4 | Aplicar a migração: `npx supabase db push --remote` (resposta `Y`). Esperado: `Applying migration 20261127001_lac08_rito_dar.sql...` e `Finished supabase db push.`; o aviso `NOTICE` da conversão diz quantas categorias voltaram a Pendente de DAR. | Terminal | **sim** |
| 5 | **Logo em seguida**, publicar o front preparado no passo 3: `npx wrangler whoami` e `npx wrangler pages deploy dist --project-name radar-icmbio --branch main`. | Terminal | **sim** |
| 6 | Conferir por leitura: as 4 tabelas `dar_*` e a visão `dar_situacao` existem; `categorias_risco` com todas em `pendente_dar` (se havia apetite antes, a minuta nº 1 guarda os valores); o `UPDATE` direto recusado; *Advisors* (seção 7.5); `npm run conferir:csp -- https://radar-icmbio.pages.dev/entrar`; abrir `/entrar` sem a faixa "Modo demonstração". | SQL Editor e navegador | **sim** (leitura) |
| 7 | Registrar na seção 4 (histórico) e no `ESTADO-ATUAL.md`; marcar o cartão da LAC-08. | Repositório | não |

> [!warning] Sem volta automática
> A migração roda inteira ou não roda, mas **não há desfazer**. Se o passo 4 falhar, nada muda e o front
> antigo continua certo. Se o passo 5 falhar **depois** do 4, não volte o front para a versão antiga (ela
> quebra com o banco novo): corrija e publique de novo. Antes dos dados reais da D3, como a nuvem está
> vazia, o risco é baixo; depois deles, faça antes a cópia cifrada ([[guia-copia-restauracao]]).

---

## 9. Se der errado

| Sintoma | O que fazer |
| --- | --- |
| `password authentication failed` | Senha errada ou recém-trocada: espere alguns minutos (seção 5.3) e tente de novo. Se persistir, redefina a senha. |
| `Cannot find project ref` / pede para ligar | Rode a seção 6.2 (`link`) neste computador. |
| O `--dry-run` lista migrações que já deveriam estar na nuvem, ou acusa histórico diferente | **Pare.** Não use `migration repair` sozinho: peça ajuda ao Claude com a saída completa. |
| Erro no meio do `db push` | Cada migração roda inteira ou não roda. Copie a mensagem e peça ajuda; não edite migração que já foi aplicada. |
| Não acha uma tela no painel | Use os links diretos deste guia (seção 5) e confira a documentação atual. |
