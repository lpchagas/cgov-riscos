# P-05 — Rito da DAR: manifestação do CTGRIC e deliberação do CIG (desenho no Figma)

> **Data:** 2026-12-02 · **Cartão:** "Modelagem — P-05 (parte da DAR)" no [[quadro]] · **IDs:** UC-18, LAC-08 (RF-124, RF-127), RF-122, RF-195, RN-061, RN-070, RN-057
> **Fontes lidas:** [[mapa-telas]] §2 (linhas P-01, P-05 e P-10); [[2026-11-23-p01-dar-proposta-e-rito-design]] (aprovada); [[2026-11-27-p10-publicacao-dar-plano-design]] (aprovada); [[2026-11-27-lac08-rito-dar-design]] §4.2 (as RPCs); migração `20261127001_lac08_rito_dar.sql`.
> **Entrega deste cartão:** só o desenho no Figma, para a CGOV aprovar. Nenhum código, nenhuma migração.

## 1. Por que

O CTGRIC e o CIG não usam o RADAR: a CGOV, como Secretaria-Executiva, registra o que eles decidiram. O banco já
tem as RPCs dessas etapas (RF-124 e RF-127), mas não há tela: hoje a manifestação e a deliberação só entram por
SQL, e os links "Registrar na tela do rito" da P-01 estão desabilitados. Além disso, quando o CIG **reprova**, a
minuta volta à etapa 1 e a tela não diz por quê, embora a visão `dar_situacao` já traga a data e a observação.

## 2. Objetivos, não-objetivos e o que seria fracasso

- **Objetivos:** a CGOV registra a manifestação do CTGRIC (favorável, com ressalvas ou desfavorável), encaminha
  a minuta ao CIG e registra a deliberação do CIG (aprovada ou reprovada), cada uma com a data e uma observação;
  a CGOV e os outros perfis veem a reprovação do CIG com a data e o motivo.
- **Não-objetivos:** montar a minuta e encaminhá-la ao CTGRIC (P-01); registrar a portaria (P-10); o Plano de
  Gestão de Riscos (P-04, LAC-02); qualquer mudança nas regras do banco.
- **Fracasso, mesmo que funcione:** a tela permitir mudar o apetite vigente; uma etapa registrada poder ser
  apagada ou editada (o histórico é imutável); o mesmo dado com duas portas de entrada; chamar o nível 18–25 de
  "Crítico"; dados que pareçam uma ata real.

## 3. Abordagens consideradas

| | Como seria | Troca |
| --- | --- | --- |
| **A. Página própria `/plano/rito`, só com a DAR por ora** (escolhida) | Duas cartas empilhadas (CTGRIC, CIG), cada uma com a situação e o formulário da etapa atual; o histórico do rito embaixo | Segue o mapa de telas e os links da P-01; o Plano de Gestão de Riscos ganha seu bloco, travado, quando a P-04 existir |
| B. Dentro da aba "Proposta e rito" da `/dar` | Formulários na própria aba | Tela única, mas pesada, e o Plano precisaria de outra página depois |
| C. Painéis laterais abertos pelas etapas da P-01 | Clicar na etapa abre um painel | Menos telas, mas altera a P-01 aprovada |

**Decisão do responsável (2026-12-02):** A.

## 4. O desenho

### 4.1 A página `/plano/rito`

```
Rito da DAR: CTGRIC e CIG
ⓘ O CTGRIC e o CIG decidem fora do RADAR. A CGOV registra aqui o que eles decidiram.

(1) Minuta ── (2) CTGRIC ── (3) CIG ── (4) Portaria ── (5) Vigente      ← as mesmas etapas da P-01

┌ 1. Manifestação do CTGRIC ───────────────────── [Aguardando registro] ┐
│ Minuta nº 3 encaminhada em 10/12/2026 · ver a minuta em Apetite (DAR)  │
│ Resultado   (•) Favorável  ( ) Com ressalvas  ( ) Desfavorável         │
│ Data da manifestação [__/__/____]   Observação (opcional) [_________]  │
│                                          [Registrar manifestação]      │
└────────────────────────────────────────────────────────────────────────┘
┌ 2. Deliberação do CIG ─────────────────────────── [Aguardando o CTGRIC] ┐
│ (travada até o CTGRIC se manifestar)                                    │
└─────────────────────────────────────────────────────────────────────────┘
┌ 3. Plano de Gestão de Riscos ─────────────────── [Depende da P-04] ┐
Histórico do rito (imutável): data · etapa · resultado · observação
```

- **Quem vê:** os 10 perfis leem; só a CGOV registra *(chamada do Claude: a mesma regra da P-01 e da P-10)*.
- **Como se chega:** pelos links das etapas 2 e 3 da P-01 (hoje desabilitados) e por um item no menu, ao lado de
  "Publicação (DAR e Plano)" *(chamada do Claude)*.
- **Uma carta ativa por vez**, conforme a etapa da minuta. As outras mostram a situação e ficam travadas.
- **Sem minuta em andamento:** estado vazio, com link para a aba "Proposta e rito" da `/dar`.

### 4.2 Carta 1 — Manifestação do CTGRIC (etapa `no_ctgric`)

- Campos: resultado (`SegmentedControl` de 3 opções), data (obrigatória, não anterior ao encaminhamento nem
  futura *(chamada do Claude: a RPC só impõe a primeira; a segunda é a regra das outras datas)*), observação
  (opcional, `FormField`).
- "Registrar manifestação" (`BrButton` primário) → `Dialog` de confirmação que repete os dados e diz o que vem
  depois: **favorável ou desfavorável** → "a minuta segue para o CIG"; **com ressalvas** → "a minuta volta à CGOV,
  que tem 10 dias úteis para incorporar as ressalvas".
- **Ressalvas (etapa `ressalvas`):** a carta mostra a observação do CTGRIC, o prazo "dia N de 10 dias úteis" (aviso
  fora do prazo, sem bloquear), um link para editar a minuta na P-01 e o botão **"Encaminhar ao CIG"** com a data.
- **Desfavorável:** o banco manda a minuta ao CIG do mesmo jeito; o aviso do `Dialog` diz isso com clareza, para
  ninguém achar que a minuta foi arquivada *(chamada do Claude, conforme o banco)*.

### 4.3 Carta 2 — Deliberação do CIG (etapa `no_cig`)

- Campos: resultado (**Aprovada** ou **Reprovada**), data (nem futura nem anterior ao encaminhamento ao CIG),
  observação (opcional; **recomendada** quando reprovada, porque é o texto que a CGOV vai ver ao ajustar).
- `Dialog` de confirmação: **aprovada** → "a DAR segue para a portaria do Presidente; registre-a em Publicação";
  **reprovada** → "a minuta volta à etapa 1, para ajuste em 30 dias (F3.13). O apetite vigente não muda."
- Depois de aprovada, um `BrMessage` leva à P-10 ("Registrar portaria").

### 4.4 Aviso de reprovação do CIG

Quando o CIG reprova, a minuta volta à etapa `minuta` e a visão `dar_situacao` traz `data_reprovacao_cig` e
`observacao_reprovacao_cig`. O aviso é um `BrMessage` de alerta *(chamada do Claude)*:

> **O CIG reprovou a minuta anterior em 20/12/2026.** Motivo registrado: "texto de exemplo". Ajuste a minuta em
> 30 dias (F3.13) e encaminhe de novo ao CTGRIC.

Aparece em **dois lugares**: no topo da aba "Proposta e rito" da `/dar` (onde a CGOV vai ajustar; muda a P-01, que
já está aprovada e travada, então vai como nova seção na página ✏️ Trabalho — Apetite (DAR)) e no histórico da
`/plano/rito`. O prazo de 30 dias é só informativo (sem contador, como na migração). Some quando a minuta é
encaminhada de novo ao CTGRIC.

### 4.5 Histórico do rito

Tabela só de leitura (`DataTable`) com os eventos de `dar_rito_eventos` da minuta e das anteriores: data, etapa
(encaminhada ao CTGRIC, manifestação, encaminhada ao CIG, deliberação), resultado e observação. Sem nome de
pessoa. Não há editar nem apagar.

### 4.6 Quadros a desenhar

Página nova, então a 📌 Original só nasce depois do código (mesmo caminho da P-03 e da P-10). Página **✏️ Trabalho
— Rito da DAR (CTGRIC e CIG)**:

1. "P-05 · Aguardando o CTGRIC": computador 1440 e celular 390;
2. "P-05 · Confirmar a manifestação" (diálogo): 1440, com as 2 variantes de texto (com ressalvas e favorável);
3. "P-05 · Com ressalvas: incorporar e encaminhar ao CIG": 1440;
4. "P-05 · Aguardando o CIG, com o diálogo de reprovação": 1440 e celular 390;
5. "P-05 · CIG reprovou (histórico)": 1440;
6. na página ✏️ Trabalho — Apetite (DAR): "P-01 · Aviso de reprovação do CIG" (aba Proposta e rito, 1440).

Só componentes da biblioteca RADAR — Painel (skills `figma:figma-use` e `figma:figma-generate-design`). Se faltar
componente, o quadro usa texto e a falta vira nota, sem criar componente novo. Dados fictícios ("exemplo"), sem
nome de pessoa nem cara de ata real.

## 5. Regras que o desenho respeita

Risco Crítico é o residual fora do apetite da DAR, nunca o nível Extremo (> 17 a 25); Quadros 7 e 8 intactos;
"Plano de Gestão de Riscos" por extenso; apetite só Baixo ou Moderado, ou pendente de DAR; só a CGOV grava.

## 6. O que fica para o código

Telas e store ligados às RPCs que já existem (`registrar_manifestacao_ctgric_dar`, `encaminhar_minuta_dar_cig`,
`registrar_deliberacao_cig_dar`) e leitura de `dar_rito_eventos`; sem migração nova. Atualizar RF-124, RF-127,
mapa de telas e matriz de acesso quando for implementado.

## 7. Desenho feito (2026-12-02) — aguardando a aprovação da CGOV

Página ✏️ Trabalho — Rito da DAR (CTGRIC e CIG), seção `146:3224`: quatro quadros de computador (aguardando o CTGRIC `144:2584`, com ressalvas `146:768`, aguardando o CIG `146:1223`, CIG reprovou `146:1713`), quatro diálogos de confirmação (`146:2286`, `146:2307`, `146:2324`, `146:2341`) e dois de celular (`146:2433` e `146:2798`), mais a nota para a apresentação. O aviso de reprovação na aba Proposta e rito está na página ✏️ Trabalho — Apetite (DAR), quadro `146:5138`.

Chamadas feitas no desenho, para a CGOV conferir: a etapa 5 do rito ficou como na P-01; o histórico é uma tabela só de leitura com 4 colunas; a tabela do histórico foi montada com quadros (não com o componente DataTable); o estado "travado" usa opacidade 50%; nos diálogos, o botão da reprovação do CIG usa a variante de alerta. Nenhum componente da biblioteca foi criado ou alterado, então não há passo no Figma (publicar a biblioteca nem Code Connect).

## 8. Implementado (2026-12-02)

A CGOV aprovou o desenho. A 📌 Original ganhou a cópia fiel (`147:390` e `147:3095`) e o código foi feito pelo plano `docs/superpowers/plans/2026-12-02-p05-rito-dar-plan.md`: página `/plano/rito` (`RitoDarView.vue`), aviso de reprovação na aba Proposta e rito (`AvisoReprovacaoCig.vue`), métodos novos na fonte de dados e na store, sem migração. O histórico mostra só os eventos da minuta atual (chamada do Claude); o das minutas anteriores fica para depois.
