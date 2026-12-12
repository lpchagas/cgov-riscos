# Roteiro de homologação da CGOV — Sistema RADAR

Versão do sistema testada: commit `e30687b` (12/12/2026). Roteiro dos 7 cartões em "Homologação CGOV" do [[quadro]].

## Como preencher

- Em cada passo, faça o que está em **O que fazer** e compare com **O que deve aparecer**.
- Na coluna **OK?**, escreva **S** (apareceu como descrito) ou **N** (não apareceu). Se for **N**, anote o que viu nas observações do teste.
- No fim de cada teste, marque o resultado: **Aprovado**, **Aprovado com ressalvas** ou **Reprovado**.
- As perguntas marcadas como **Pergunta à CGOV** pedem uma decisão, não uma conferência.

## Antes de começar (quem prepara o computador)

1. Abra o terminal na pasta do projeto e rode `git pull --ff-only`. Se o arquivo `package-lock.json` mudou, rode `npm ci`.
2. Rode `npm run dev` e deixe o terminal aberto.
3. Abra no navegador o endereço `http://localhost:5173`.
4. Confira a faixa **"Modo demonstração: dados fictícios, sem login"** no alto. Sem essa faixa, pare: o sistema não está em demonstração.

## Três regras durante os testes

1. **Antes de cada teste, vá ao Painel e aperte F5.** Os dados voltam ao começo, e um teste não atrapalha o outro.
2. **No meio de um teste, não aperte F5 nem digite endereços.** Use só o menu e os botões: recarregar apaga o que você fez.
3. **Troque de perfil** no campo **Ver como**, no Painel. O perfil continua o mesmo depois do F5, então confira-o no começo de cada teste.

Onde o roteiro pedir uma data, use a data de hoje, salvo aviso em contrário. Use só textos inventados: **não digite nomes, processos ou dados reais**.

## O que a demonstração não testa

Login, permissão por unidade no banco, trilha de auditoria do rito da DAR e os gatilhos do banco não funcionam na demonstração. Eles têm testes automáticos, mas esta homologação aprova as **telas e as regras que elas mostram**.

## Teste 1 — Telas do CTGRIC e do CIG (cartão P-05, parte da DAR)

Perfil: **Analista de governança (CGOV)**.

| Nº | O que fazer | O que deve aparecer | OK? |
|---|---|---|---|
| 1 | Menu **Rito da DAR (CTGRIC e CIG)**. | Minuta nº 2 ainda com a CGOV e o link **Encaminhar ao CTGRIC em Apetite (DAR)**. Nenhum formulário. | |
| 2 | Clique no link, abra a aba **Proposta e rito**, clique em **Encaminhar ao CTGRIC** e confirme em **Encaminhar**. | Aviso "Minuta encaminhada ao CTGRIC". A minuta fica só para leitura. | |
| 3 | Volte ao menu **Rito da DAR**. Escolha **Com ressalvas**, preencha a data e clique em **Registrar manifestação**. | Janela de confirmação dizendo que a minuta volta à CGOV, com 10 dias úteis para incorporar as ressalvas. | |
| 4 | **Confirmar**. | "Com ressalvas · dia 0 de 10 dias úteis" e o botão **Encaminhar ao CIG**. O histórico ganha a linha da manifestação. | |
| 5 | Preencha a data e clique em **Encaminhar ao CIG**. | O quadro do CIG passa a pedir **Aprovada** ou **Reprovada**. | |
| 6 | Escolha **Reprovada**, escreva a observação "Teste: ajustar Operacional", preencha a data, **Registrar deliberação** e **Confirmar**. | Aviso "O CIG reprovou a minuta nº 2", com a data e o motivo. A minuta volta à etapa 1 e o apetite não muda. | |
| 7 | Menu **Apetite a riscos (DAR)**, aba **Proposta e rito**. | O mesmo aviso de reprovação, com o motivo. | |
| 8 | No Painel, mude **Ver como** para **Gestor da unidade** e volte ao **Rito da DAR**. | O gestor lê o rito, mas não vê campos nem botões de registro. | |

**Resultado:** ( ) Aprovado  ( ) Aprovado com ressalvas  ( ) Reprovado

**Observações:**

## Teste 2 — O apetite só muda pela portaria (cartão do Rito da DAR, LAC-08)

Perfil: **Analista de governança (CGOV)**.

| Nº | O que fazer | O que deve aparecer | OK? |
|---|---|---|---|
| 1 | Menu **Apetite a riscos (DAR)**, aba **Vigente**. | Portaria "000/2025 (exemplo)", Operacional com apetite **Moderado**, 3 Riscos Críticos e nenhum botão para mudar o apetite. | |
| 2 | Aba **Proposta e rito**: **Encaminhar ao CTGRIC** e **Encaminhar**. | Minuta encaminhada. | |
| 3 | No **Rito da DAR**: **Favorável**, data, **Registrar manifestação**, **Confirmar**. | "Registrada: favorável". | |
| 4 | Ainda no rito: **Aprovada**, data, **Registrar deliberação**, **Confirmar**. | "Aprovada pelo CIG", com o link para registrar a portaria. | |
| 5 | Volte à aba **Vigente** do Apetite (DAR). | Operacional continua **Moderado**: a aprovação do CIG, sozinha, não muda nada. | |
| 6 | Menu **Publicação (DAR e Plano)**. | "Operacional: Moderado para Baixo" e "1 risco passa a ser Crítico". | |
| 7 | Preencha o número "999/2026 (teste)" e a data, clique em **Registrar portaria** e em **Confirmar registro**. | "Portaria registrada. O apetite da minuta passou a valer." | |
| 8 | Volte ao **Apetite (DAR)**, aba **Vigente**. | Portaria 999/2026 (teste), Operacional **Baixo** e 4 Riscos Críticos. | |
| 9 | Em **Publicação**, clique em **Retificar** e em **Salvar retificação** sem escrever o motivo. | "Informe o motivo da retificação." | |
| 10 | Mude o número para "998/2026 (teste)", escreva um motivo e salve. | Número novo, e o histórico guarda o antigo, o novo e o motivo. O apetite não muda. | |

**Resultado:** ( ) Aprovado  ( ) Aprovado com ressalvas  ( ) Reprovado

**Observações:**

## Teste 3 — Alerta do indicador (KRI)

Perfil: **Analista de governança (CGOV)**.

| Nº | O que fazer | O que deve aparecer | OK? |
|---|---|---|---|
| 1 | Menu **Monitoramento**. | 2 alertas abertos: um com "Prazo vencido" (atividades documentadas em POP) e um em "dia 3 de 10 dias úteis" (processos sancionadores). | |
| 2 | No indicador **atividades críticas documentadas em POP**, **Registrar leitura**: data de hoje, valor "85%", **Salvar leitura**. | A leitura é gravada e o alerta **continua aberto**: uma leitura boa não dispensa a reavaliação e a comunicação. | |
| 3 | No indicador **processos críticos com substituto capacitado ativo** (sem leitura, limite menor que 80 %), registre "50%". | Aviso "passou do limite" e um alerta novo, em "dia 0 de 10 dias úteis". | |
| 4 | No indicador **processos sancionadores**, clique em **Comunicar à CGOV**. | Janela já preenchida com o indicador, o risco RADAR-2026-002 e o prazo "dia 3 de 10". | |
| 5 | Escreva a descrição do fato e clique em **Enviar à CGOV**. | "Comunicação enviada à CGOV." | |
| 6 | Volte ao **Monitoramento**. | Esse indicador aparece como **Alerta comunicado**, com a data. | |
| 7 | No indicador das **atividades em POP**, clique em **Reavaliar**. | Abre a ficha do risco RADAR-2026-001. | |

**Pergunta à CGOV:** no passo 2, está certo o alerta continuar aberto mesmo com a leitura de volta ao limite?  ( ) Sim  ( ) Não

**Resultado:** ( ) Aprovado  ( ) Aprovado com ressalvas  ( ) Reprovado

**Observações:**

## Teste 4 — Comunicação à CGOV (LAC-04)

Perfil: **Analista de governança (CGOV)**.

| Nº | O que fazer | O que deve aparecer | OK? |
|---|---|---|---|
| 1 | Menu **Comunicações à CGOV**, **Nova comunicação**, e clique em **Enviar à CGOV** sem preencher. | A tela pede a hipótese, a data da ciência e a descrição. Nada é enviado. | |
| 2 | Abra a lista **Hipótese**. | As 6 hipóteses do item 4.7.2 (I a VI). | |
| 3 | Escolha **IV - Risco emergente**, data da ciência de 60 dias atrás, sem risco ligado. | Aviso "Comunicação fora do prazo de 10 dias úteis. Envie mesmo assim e explique o atraso na descrição." | |
| 4 | Escreva a descrição e envie. | A comunicação é aceita e aparece como **fora do prazo** e **Nova**. | |
| 5 | Clique na linha **III - Materialização de Risco Crítico** e depois em **Registrar ciência**. | "Ciência registrada." A situação da linha muda. | |
| 6 | No Painel, mude para **Auditoria Interna (AUDIT)** e abra **Comunicações à CGOV**. | A auditoria lê a lista e o detalhe, mas não tem **Nova comunicação** nem **Registrar ciência**. | |

**Resultado:** ( ) Aprovado  ( ) Aprovado com ressalvas  ( ) Reprovado

**Observações:**

## Teste 5 — Risco crítico não pode ser "Aceito" (LAC-13)

Perfil: **Analista de governança (CGOV)**. "Crítico" aqui é o risco **fora do apetite da DAR**, e não a faixa Extremo.

| Nº | O que fazer | O que deve aparecer | OK? |
|---|---|---|---|
| 1 | Botão **Novo risco**, **Preencher com exemplo (demonstração)** e **Continuar** até a etapa 3. | A conta mostra inerente 18, residual 18 (Extremo) e "Risco Crítico". | |
| 2 | **Continuar** até a etapa 4. | **Aceitar** está indisponível, e há a explicação de que o risco precisa de tratamento e de um KRI completo. | |
| 3 | **Voltar** até a etapa 3 e escolha probabilidade **1 — Raro** e impacto **1 — Muito baixo**. Avance. | "Dentro do apetite da DAR", e **Aceitar** fica disponível. | |
| 4 | **Voltar** até a etapa 2 e escolha a categoria **Riscos da visitação** (apetite pendente). Na etapa 3, probabilidade **1 — Raro** e impacto **4 — Alto**. Avance. | Inerente e residual 10 (Médio), "Apetite não definido na DAR", e **Aceitar** indisponível. | |

**Pergunta à CGOV:** o sistema trava o "Aceitar" também quando a categoria ainda não tem apetite e o residual é Médio. Essa regra é do sistema, sem base na minuta. Deve continuar?  ( ) Sim  ( ) Não

**Resultado:** ( ) Aprovado  ( ) Aprovado com ressalvas  ( ) Reprovado

**Observações:**

## Teste 6 — KRI obrigatório no risco crítico (LAC-03)

Perfil: **Analista de governança (CGOV)**.

| Nº | O que fazer | O que deve aparecer | OK? |
|---|---|---|---|
| 1 | **Novo risco**, **Preencher com exemplo**, avance até a etapa 4, **apague a Fórmula de cálculo** e clique em **Salvar e enviar**. | O envio é recusado: "precisa de um KRI completo". | |
| 2 | Escreva "A definir" na fórmula e tente de novo. | Continua recusado: "A definir" não conta como preenchido. | |
| 3 | Clique em **Salvar rascunho**. | O rascunho é salvo (a ficha abre com o código RADAR-2026-005). | |
| 4 | Na ficha, clique em **Enviar para validação**. | O envio é recusado com a mesma mensagem. | |
| 5 | **Editar ficha**, vá à etapa 4 e, em **Usar um KRI já definido neste objeto**, escolha o das atividades documentadas em POP. **Salvar e enviar**. | "Enviado para validação da Coordenação-Geral." | |
| 6 | Menu **Monitoramento**. | Um só indicador ligado aos dois riscos (RADAR-2026-001 e RADAR-2026-005). | |

**Resultado:** ( ) Aprovado  ( ) Aprovado com ressalvas  ( ) Reprovado

**Observações:**

## Teste 7 — Importador da tabela da skill

Perfil: **Analista de governança (CGOV)**.

| Nº | O que fazer | O que deve aparecer | OK? |
|---|---|---|---|
| 1 | Menu **Importar riscos**, **Enviar arquivo**, escolha `docs/90-kanban/homologacao/exemplo-18-colunas.md` (na pasta do projeto) e **Ver prévia**. | "3 riscos lidos · 0 erros · 3 avisos", formato de 18 colunas. | |
| 2 | Leia os avisos. | R-01 e R-02 sem KRI completo; R-03 com a descrição fora da sintaxe do item 4.2.1. | |
| 3 | Clique em **Usar tabela de exemplo**. Na caixa, na primeira linha de risco, troque "Fraco (0,9)" por "Forte (0,5)" e **Ver prévia**. | Aviso de que a eficácia foi reduzida a Fraco por falta de evidência (Quadro 6). | |
| 4 | Na mesma linha, troque "Operacional" por "Operacional com interface de Integridade" e **Ver prévia**. | Erro "Categoria inválida": categoria mista é proibida. A linha fica de fora. | |
| 5 | Clique em **Usar tabela de exemplo** (volta ao original), **Ver prévia**, escolha um **Objeto de destino** e **Importar 2 riscos**. | 2 riscos importados como **Preliminar (CGOV)**, com código do RADAR. | |
| 6 | No Painel, mude para **Gestor da unidade** e procure **Importar riscos** no menu. | O item **Importar riscos** não aparece no menu (tela exclusiva da CGOV). | |

**Resultado:** ( ) Aprovado  ( ) Aprovado com ressalvas  ( ) Reprovado

**Observações:**

## Resumo

| Teste | Cartão | Aprovado | Com ressalvas | Reprovado |
|---|---|---|---|---|
| 1 | P-05: telas do CTGRIC e do CIG | | | |
| 2 | Rito da DAR (LAC-08) | | | |
| 3 | Alerta do KRI | | | |
| 4 | Comunicação à CGOV (LAC-04) | | | |
| 5 | Risco crítico sem "Aceitar" (LAC-13) | | | |
| 6 | KRI obrigatório (LAC-03) | | | |
| 7 | Importador da skill | | | |

Homologado por (função na CGOV): ______________________________

Data: ____/____/______

Guarde a via preenchida **fora do repositório do projeto**, que é público.
