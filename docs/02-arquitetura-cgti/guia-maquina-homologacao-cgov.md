# Guia da máquina de homologação da CGOV (Windows, sem WSL e sem Docker)

> Este guia leva você, passo a passo, de um computador Windows comum da CGOV até uma máquina que
> **roda o RADAR em modo demonstração**, pronta para o [[roteiro-homologacao-cgov]]. Foi escrito para
> quem não programa: cada comando vem com uma frase dizendo o que ele faz.
> Para o ambiente **completo de desenvolvimento** (WSL, Docker, banco local), veja o
> [[guia-computador-de-trabalho]]; este guia **não** o substitui (ver a seção 10).

## 1. O que você vai ter no fim, e o que não precisa

**No fim:** um atalho de dois cliques que liga o RADAR e abre o navegador em
`http://localhost:5173`, com a faixa **"Modo demonstração: dados fictícios, sem login"** no alto.

**Não precisa de:** WSL, Docker, Supabase, banco de dados, conta, senha, e-mail ou internet depois
de instalado. O modo demonstração roda inteiro dentro do computador, com dados inventados.
**Nenhum dado real** entra aqui (regra do projeto): use só textos inventados nos testes.

**Precisa de:** o **Node.js** (o programa que executa o sistema, versão 22 ou mais; usamos a 24) e o
**código do projeto** (baixado do GitHub, que é público). O **Git** é opcional.

### Mapa das etapas

| Etapa | O que é | Tempo |
| --- | --- | --- |
| 1 | Diagnosticar o computador (descobre o Caminho A ou B) | 5 min |
| 2 | Escolher o caminho | 1 min |
| 3 | Instalar o Node.js (e o Git, se quiser) | 10 min |
| 4 | Baixar o projeto | 5 min |
| 5 | Instalar as dependências e ligar | 5 a 15 min |
| 6 | Conferir e rodar o roteiro | — |

Repita as etapas 3 a 5 na **segunda máquina** (a seção 8 traz uma lista de conferência).

## 2. Palavras que aparecem neste guia

- **Terminal / PowerShell / Prompt de Comando:** janelas pretas ou azuis onde você digita comandos.
  Abra o **PowerShell** em Iniciar, digitando `PowerShell`. Nos blocos de código deste guia, as linhas
  que começam com `PS>` são digitadas lá; **não digite o `PS>`**, só o que vem depois.
- **Pasta do projeto:** onde o código fica. Neste guia: `C:\radar\cgov-riscos`.
- **Dependências:** as bibliotecas que o sistema usa. O comando `npm ci` as baixa para a pasta
  `node_modules` (cerca de 320 MB).
- **Servidor de desenvolvimento (`npm run dev`):** o programa que serve o sistema no seu computador.
  Enquanto ele estiver ligado, o sistema funciona; ao desligar, deixa de funcionar.
- **localhost:** "este próprio computador". Ninguém na rede enxerga o que está em `localhost`.

**Regra de ouro:** copie e cole um comando de cada vez e leia a resposta antes do próximo.

## 3. Etapa 1 — Diagnóstico (nada é instalado nesta etapa)

O objetivo é descobrir três coisas: **(1)** você pode instalar programas? **(2)** o computador alcança
os sites de que precisamos? **(3)** o que já está instalado?

### 3.1 Como obter o script de diagnóstico

O script `scripts\homologacao\verificar-maquina.ps1` **só lê** informações: não instala nem altera nada
e não envia nada para fora. Como o projeto ainda não está na máquina, há dois jeitos de obtê-lo:

- **Jeito 1 (mais fácil): pen drive ou e-mail.** No seu notebook, copie a pasta
  `scripts\homologacao\` do projeto para um pen drive (ou para a sua pasta do Drive que a máquina da
  CGOV alcance) e leve até a máquina. Cole-a em `C:\radar-diagnostico\`.
- **Jeito 2: pelo navegador.** Abra <https://github.com/lpchagas/cgov-riscos/blob/claude/icmbio-risk-policy-modeling-q840ho/scripts/homologacao/verificar-maquina.ps1>,
  clique em **Raw**, salve com **Ctrl+S** como `verificar-maquina.ps1` em `C:\radar-diagnostico\`
  (se o navegador acrescentar `.txt` no fim do nome, tire o `.txt`). Se o GitHub nem abrir no
  navegador, isso já é o diagnóstico: veja a seção 11, "Rede bloqueada".

- **Jeito 3: um comando** (se o GitHub abre na máquina). No PowerShell, estas três linhas criam a pasta,
  entram nela e baixam o script:

```powershell
PS> New-Item -ItemType Directory -Force C:\radar-diagnostico | Out-Null
PS> cd C:\radar-diagnostico
PS> Invoke-WebRequest https://raw.githubusercontent.com/lpchagas/cgov-riscos/claude/icmbio-risk-policy-modeling-q840ho/scripts/homologacao/verificar-maquina.ps1 -OutFile verificar-maquina.ps1
```

### 3.2 Como rodar

Abra o PowerShell **comum** (não precisa de administrador) e digite:

```powershell
PS> cd C:\radar-diagnostico
PS> powershell -NoProfile -ExecutionPolicy Bypass -File .\verificar-maquina.ps1
```

- A 1ª linha entra na pasta onde o arquivo está.
- A 2ª roda o script. O trecho `-ExecutionPolicy Bypass` vale **só para esta execução** (o Windows
  costuma recusar scripts por padrão); não muda nenhuma configuração do computador.

Se a 2ª linha der um erro como "a execução de scripts foi desabilitada" mesmo com o `Bypass`, a CGTI
bloqueia scripts. Use o diagnóstico à mão da seção 3.4.

### 3.3 Como ler o resultado

O script mostra linhas `[OK]` (verde), `[AVISO]` (amarelo) e `[FALHA]` (vermelho):

| Linha | Se estiver assim | Significa |
| --- | --- | --- |
| Administrador | `[OK] ... pode seguir o CAMINHO A` | Você pode usar instaladores. |
| Administrador | `[AVISO] ... CAMINHO B` | Use programas portáteis (sem instalar). |
| Node.js | `[AVISO] não encontrado` | Normal: o guia instala. |
| Node.js | `[FALHA] versão ... antiga` | Já existe um Node velho; o guia instala um novo ao lado. |
| npm / GitHub / nodejs.org | `[OK] responde` | A rede está livre. |
| npm / GitHub / nodejs.org | `[FALHA] não alcançado` | A rede bloqueia: veja a seção 11. |
| Porta 5173 | `[FALHA] já está em uso` | Reinicie o computador e rode de novo. |
| Pasta | `[AVISO] ... pasta sincronizada` | Mude a pasta para `C:\radar`. |

**Guarde o resultado:** tire uma foto da tela ou copie o texto e traga para o Claude, que confirma o
caminho. Se o computador reclamar de `npm` ou `GitHub`, **não prossiga** sem resolver (seção 11).

### 3.4 Diagnóstico à mão (se o script não puder rodar)

```powershell
PS> whoami /groups | findstr S-1-5-32-544
PS> node --version
PS> git --version
PS> Invoke-WebRequest https://registry.npmjs.org/vue -UseBasicParsing -Method Head
PS> Invoke-WebRequest https://github.com -UseBasicParsing -Method Head
```

- **Linha 1:** se aparecer uma linha com `S-1-5-32-544`, seu usuário é administrador (Caminho A). Se
  nada aparecer, Caminho B.
- **Linhas 2 e 3:** mostram a versão instalada (ou erro "não reconhecido" se não houver).
- **Linhas 4 e 5:** se aparecer `StatusCode : 200`, o site responde. Erro de conexão ou de proxy
  significa rede bloqueada (seção 11).

Uma segunda prova para saber se você é administrador: clique com o botão direito em **Windows
PowerShell** e escolha **Executar como administrador**. Se o Windows pedir só um "Sim", você é
administrador. Se pedir usuário e senha de outra pessoa, não é.

## 4. Etapa 2 — Escolha do caminho

| | **Caminho A** | **Caminho B** |
| --- | --- | --- |
| Quando | Você é administrador | Você não é administrador |
| Node.js | `winget` ou `.msi`, por comando | Arquivo `.zip` descompactado, sem instalar |
| Git | `winget` ou instalador, por comando | Baixar o projeto em ZIP, sem Git |
| Atualizar o projeto | `git pull --ff-only` | Baixar o ZIP de novo |
| Onde ficam os programas | `C:\Program Files\...` | `%USERPROFILE%\radar-ferramentas` |

Em dúvida, comece pelo **Caminho B**: ele funciona nos dois casos e não mexe no resto do computador.
A única desvantagem é atualizar o projeto, que é um pouco mais manual.

## 5. Etapa 3 — Instalar o Node.js (e o Git)

### Caminho A (administrador): tudo pelo PowerShell

Há duas formas. Use a **A.1** (`winget`, o instalador de programas que já vem no Windows 11). Se o
`winget` não existir ou for bloqueado, use a **A.2**. Se o Windows abrir uma janela pedindo permissão,
clique em **Sim**.

#### A.1 Com o `winget`

```powershell
PS> winget --version
PS> winget install --id OpenJS.NodeJS.24 -e --source winget
PS> winget install --id Git.Git -e --source winget
```

- A 1ª linha confirma que o `winget` existe (aparece algo como `v1.x`).
- A 2ª instala o **Node.js 24**. Use exatamente este identificador: o `OpenJS.NodeJS.LTS` hoje instala
  a versão 26.
- A 3ª instala o **Git**. Pule se o diagnóstico mostrou que ele já existe.
- `-e` pede o identificador exato; `--source winget` evita a loja da Microsoft.
- Na primeira vez, o `winget` pode perguntar se você aceita os termos da fonte: digite `Y` e Enter.

#### A.2 Sem o `winget`: baixar e instalar por comando

**Node.js 24** (cole o bloco inteiro):

```powershell
$base  = 'https://nodejs.org/dist/latest-v24.x'
$lista = (Invoke-WebRequest "$base/SHASUMS256.txt" -UseBasicParsing).Content
$linha = ($lista -split "`n" | Where-Object { $_ -match '-x64\.msi\s*$' } | Select-Object -First 1).Trim()
$hash, $arquivo = $linha -split '\s+'
Invoke-WebRequest "$base/$arquivo" -OutFile "$env:TEMP\$arquivo" -UseBasicParsing
if ((Get-FileHash "$env:TEMP\$arquivo" -Algorithm SHA256).Hash -ne $hash) { throw 'Download corrompido: não instale.' }
Start-Process msiexec.exe -ArgumentList '/i', "`"$env:TEMP\$arquivo`"", '/passive' -Verb RunAs -Wait
```

O bloco descobre o nome do instalador mais novo da versão 24, baixa, **confere a impressão digital**
(SHA-256) publicada pelo nodejs.org e só então instala, mostrando uma barra de progresso.

**Git** (só se faltar):

```powershell
$versao = Invoke-RestMethod 'https://api.github.com/repos/git-for-windows/git/releases/latest'
$item   = $versao.assets | Where-Object { $_.name -match '^Git-.*-64-bit\.exe$' } | Select-Object -First 1
$destino = "$env:TEMP\$($item.name)"
Invoke-WebRequest $item.browser_download_url -OutFile $destino -UseBasicParsing
if ((Get-AuthenticodeSignature $destino).Status -ne 'Valid') { throw 'Assinatura inválida: não instale.' }
Start-Process $destino -ArgumentList '/VERYSILENT', '/NORESTART' -Verb RunAs -Wait
```

O bloco baixa o instalador mais novo do projeto Git para Windows, confere a assinatura digital e
instala com as opções padrão, sem telas.

#### Conferir

**Feche todas as janelas do PowerShell e abra uma nova** (o Windows só enxerga programas novos em
janelas abertas depois da instalação).

```powershell
PS> node --version
PS> npm.cmd --version
PS> git --version
```

Deve aparecer `v24.x.y`, depois `10.x.y` ou mais e depois `git version 2.x`. O uso de `npm.cmd` (e não
só `npm`) evita um erro comum do PowerShell, descrito na seção 11. Se você já instalou uma versão mais
nova do Node (ex.: `v26`), **não precisa reinstalar**: o projeto aceita 22 ou mais (ver o Registro).

### Caminho B (sem administrador)

Vamos colocar tudo em `%USERPROFILE%\radar-ferramentas` (algo como `C:\Users\seunome\radar-ferramentas`),
uma pasta sua, que não pede permissão.

1. Abra <https://nodejs.org/dist/latest-v24.x/> e baixe o arquivo que termina em
   **`-win-x64.zip`** (por exemplo, `node-v24.24.0-win-x64.zip`).
2. Clique com o botão direito no arquivo baixado, **Extrair tudo...**, e extraia dentro de
   `radar-ferramentas` (crie a pasta). Vai nascer uma subpasta com o nome do arquivo.
3. **Renomeie** essa subpasta para apenas `node`. O arquivo `node.exe` deve ficar em
   `%USERPROFILE%\radar-ferramentas\node\node.exe`.
4. Faça o Windows enxergar o Node **só nesta janela** do PowerShell (o atalho de dois cliques da
   Etapa 5 faz isso sozinho):

```powershell
PS> $env:PATH = "$env:USERPROFILE\radar-ferramentas\node;$env:PATH"
PS> node --version
PS> npm.cmd --version
```

- A 1ª linha coloca a pasta do Node na frente da lista de lugares onde o Windows procura programas.
  Ela vale só até você fechar a janela.
- As outras duas confirmam as versões.

**Git no Caminho B:** não instale. Na Etapa 4 você baixa o projeto em ZIP.

## 6. Etapa 4 — Baixar o projeto

O projeto fica **em `C:\radar\cgov-riscos`** (caminho curto, sem acentos, sem espaços, fora de
OneDrive e de Drive). Crie a pasta:

```powershell
PS> New-Item -ItemType Directory -Force C:\radar | Out-Null
PS> cd C:\radar
```

Se `C:\` não aceitar gravação, use `$env:USERPROFILE\radar` no lugar de `C:\radar` neste guia.

### Com Git (Caminho A com Git instalado)

```powershell
PS> git config --global core.longpaths true
PS> git clone --branch claude/icmbio-risk-policy-modeling-q840ho https://github.com/lpchagas/cgov-riscos.git
PS> cd cgov-riscos
PS> git log --oneline -1
```

- A 1ª linha deixa o Git aceitar nomes de arquivo compridos.
- A 2ª baixa o projeto **na branch de trabalho**, que é a que tem o roteiro de homologação (a `main`
  ainda não o tem). O repositório é público: não pede senha.
- A última mostra o commit baixado, que deve começar com `ccf1bd9` ou ser mais novo.

### Sem Git (Caminho B)

1. No navegador, abra
   <https://github.com/lpchagas/cgov-riscos/archive/refs/heads/claude/icmbio-risk-policy-modeling-q840ho.zip>
   (o download começa sozinho).
2. Extraia o ZIP em `C:\radar`. Vai nascer uma pasta com um nome comprido, tipo
   `cgov-riscos-claude-icmbio-risk-policy-modeling-q840ho`.
3. **Renomeie** essa pasta para `cgov-riscos`.
4. Confira que existe o arquivo `C:\radar\cgov-riscos\package.json` (e **não** uma pasta extra no meio,
   como `cgov-riscos\cgov-riscos\package.json`; se houver, mova o conteúdo para cima).

## 7. Etapa 5 — Instalar as dependências e ligar o sistema

### 7.1 O jeito fácil: dois cliques

1. Abra a pasta `C:\radar\cgov-riscos\scripts\homologacao\` no Explorador de Arquivos.
2. Dê **dois cliques** em **`iniciar-demonstracao.cmd`**.
3. Se o Windows mostrar "O Windows protegeu o computador" (SmartScreen): clique em **Mais informações**
   e depois em **Executar assim mesmo**. O arquivo é só um texto com comandos; você pode abri-lo no
   Bloco de Notas para ler.
4. Uma janela preta se abre. Na **primeira vez**, ela instala as dependências (leva alguns minutos e
   mostra linhas rolando). Depois, liga o servidor e o navegador abre sozinho em
   `http://localhost:5173`.
5. **Não feche a janela preta durante os testes.** Para desligar, aperte **Ctrl+C** nela e confirme com `S`.

O que o script faz, em ordem, está explicado dentro dele (abra-o no Bloco de Notas): entra na pasta do
projeto, procura o Node (inclusive o portátil do Caminho B), instala as dependências se
`node_modules` não existir, abre o navegador e liga o servidor.

### 7.2 O jeito manual (equivalente)

```powershell
PS> cd C:\radar\cgov-riscos
PS> $env:PATH = "$env:USERPROFILE\radar-ferramentas\node;$env:PATH"
PS> npm.cmd ci --ignore-scripts --no-audit --no-fund
PS> npm.cmd run dev -- --port 5173 --strictPort
```

- A 2ª linha só é necessária no Caminho B.
- A 3ª baixa as dependências **exatamente nas versões travadas** do projeto. `--ignore-scripts` não
  deixa o npm rodar programas extras de instalação: o projeto tem um (do Supabase) que tenta baixar
  um arquivo do GitHub e costuma falhar atrás de proxy; na demonstração ele não faz falta.
- A 4ª liga o servidor. `--strictPort` faz parar com erro se a porta 5173 estiver ocupada, em vez de
  trocar de porta em silêncio.
- Aparecendo `Local: http://localhost:5173/`, está pronto. Abra esse endereço no **Edge** ou no **Chrome**.

## 8. Etapa 6 — Conferir e rodar o roteiro

### 8.1 Conferência (2 minutos)

Faça estas quatro conferências antes de chamar a CGOV:

| # | Conferir | Deve aparecer |
| --- | --- | --- |
| 1 | Alto da página | A faixa **"Modo demonstração: dados fictícios, sem login"**. **Sem ela, pare:** o sistema não está em demonstração. |
| 2 | Painel | Os números e cartões do Painel carregam, sem mensagem de erro. |
| 3 | Campo **Ver como** (no Painel) | A lista com os 10 perfis. Escolha **Analista de governança (CGOV)**. |
| 4 | Menu | Os itens **Monitoramento**, **Comunicações à CGOV**, **Importar riscos** e **Rito da DAR (CTGRIC e CIG)**. |

### 8.2 O arquivo do Teste 7

O Teste 7 (importador) pede o arquivo `docs\90-kanban\homologacao\exemplo-18-colunas.md`. Ele está dentro
da pasta do projeto: `C:\radar\cgov-riscos\docs\90-kanban\homologacao\exemplo-18-colunas.md`. Na janela
**Enviar arquivo**, cole esse caminho no campo "Nome do arquivo".

### 8.3 Como rodar o roteiro

Use o [[roteiro-homologacao-cgov]] (versão em Markdown, ou o `.docx` da mesma pasta, para imprimir).
Os lembretes que mais pegam:

1. **Antes de cada teste, vá ao Painel e aperte F5**: os dados voltam ao começo.
2. **No meio de um teste, não aperte F5 nem digite endereços**: recarregar apaga o que foi feito.
3. **Confira o perfil** no **Ver como** no começo de cada teste.
4. **Use só textos inventados.** Nada de nomes, processos ou dados reais.
5. Guarde a via preenchida **fora do repositório do projeto** (que é público).

## 9. Atualizar, desligar e repetir na segunda máquina

### Atualizar o projeto (quando eu avisar que há mudança)

- **Com Git:**

```powershell
PS> cd C:\radar\cgov-riscos
PS> git pull --ff-only
```

Se o `package-lock.json` mudou, rode também `npm.cmd ci --ignore-scripts`. Se o `git pull` disser que
**não é "fast-forward"**, **pare e me chame**: nunca force.

- **Sem Git:** baixe o ZIP de novo (seção 6), extraia em outra pasta (`C:\radar\cgov-riscos-novo`), copie
  a pasta `node_modules` da antiga para dentro dela (economiza o download) e rode o `.cmd` da nova.

### Desligar

Na janela preta: **Ctrl+C**. Fechar só o navegador **não** desliga o servidor.

### Segunda máquina: lista de conferência

- [ ] Diagnóstico da seção 3 rodado e guardado (o resultado pode ser diferente do da primeira máquina).
- [ ] Caminho escolhido de novo (A ou B), conforme **aquela** máquina.
- [ ] Node 22 ou mais (`node --version`).
- [ ] Projeto em `C:\radar\cgov-riscos`, no mesmo commit da primeira (`git log --oneline -1`, ou o ZIP baixado no mesmo dia).
- [ ] `iniciar-demonstracao.cmd` abre o navegador com a faixa "Modo demonstração".
- [ ] Teste 1 do roteiro (5 minutos) feito até o passo 4, como prova.

## 10. E a Task 8 da D1, que precisa do ambiente completo?

Você respondeu que a **Task 8** (cópia agendada e ensaio local) também será feita nestas máquinas. Ela é
**outra instalação**, mais pesada: WSL (Ubuntu), Docker Engine **dentro do WSL**, Supabase local e
Node 24 via `nvm`, descritos no [[guia-computador-de-trabalho]] e no plano
`docs/superpowers/plans/2026-11-17-etapa-d1-fase0-computador-institucional-plan.md`. Ela:

- **exige administrador** (habilitar o WSL) e a virtualização ligada na BIOS;
- tem regra do projeto: **Docker Desktop não deve ser usado** neste desktop (licença paga para o porte
  do ICMBio): só Docker Engine no WSL;
- mexe com **dados reais** (cópia cifrada, `_temp/`), que só podem existir nos computadores que o
  responsável definiu no AGENTS.md (computador de casa e **desktop institucional**).

**Por isso, faça a homologação primeiro**, com este guia. Antes da Task 8, diga qual das duas máquinas
da CGOV será o "desktop institucional" do projeto: os dados reais só poderão ir para ele. Se a
Etapa 1 mostrou que você **não é administrador**, a Task 8 precisará do chamado à CGTI do texto pronto
na seção 1 do [[guia-computador-de-trabalho]]. Abra-o cedo, porque costuma demorar.

## 11. Erros comuns

| O que aparece | Causa provável | O que fazer |
| --- | --- | --- |
| `npm : O arquivo ...npm.ps1 não pode ser carregado porque a execução de scripts foi desabilitada` | O PowerShell bloqueia o `npm.ps1` | Troque `npm` por **`npm.cmd`** (ex.: `npm.cmd ci`). Ou use o Prompt de Comando (`cmd`). O `.cmd` de dois cliques já evita isso. |
| `O argumento '.\verificar-maquina.ps1' para o parâmetro -File não existe` | O arquivo não está na pasta atual, ou foi salvo com outro nome | Rode `dir` e confira se `verificar-maquina.ps1` aparece (sem `.txt` no fim). Copie-o para a pasta e repita o comando. |
| `winget : O termo 'winget' não é reconhecido` ou o `winget` é bloqueado | Sem o "Instalador de Aplicativo" ou política da instituição | Use a forma **A.2** da seção 5. |
| `'node' não é reconhecido como um comando` | Janela aberta antes da instalação, ou Caminho B sem o PATH | Feche e abra o PowerShell. No Caminho B, rode de novo a linha `$env:PATH = ...` da seção 5. |
| `npm ERR! code ETIMEDOUT` / `ECONNRESET` / `ENOTFOUND` | Rede ou **proxy** da instituição bloqueando o npm | Veja "Rede bloqueada" abaixo. |
| `npm ERR! code SELF_SIGNED_CERT_IN_CHAIN` ou `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` | A rede troca o certificado (inspeção de TLS) | Peça à CGTI o arquivo do certificado da instituição (`.pem`) e rode `npm.cmd config set cafile C:\caminho\certificado.pem`. **Não** desligue a verificação de segurança (`strict-ssl=false`). |
| `npm ERR! EPERM` / `EBUSY` / `EACCES` | Antivírus ou permissão na pasta | Apague a pasta `node_modules`, feche outros programas, rode de novo. Se persistir, mude o projeto para `%USERPROFILE%\radar`. |
| `Error: listen EADDRINUSE` / `Port 5173 is already in use` | Outro programa (ou outra janela do sistema) usa a porta | Feche a outra janela preta do RADAR ou reinicie o computador. |
| O navegador abre, mas a página fica **em branco** ou com "Não é possível acessar o site" | O servidor ainda ligava, ou foi desligado | Espere 10 segundos e aperte F5. Veja se a janela preta continua aberta e mostra `Local: http://localhost:5173/`. |
| Sem a faixa **"Modo demonstração"** | Existe um arquivo `.env` com endereço de banco (modo real) | Apague `C:\radar\cgov-riscos\.env` (se existir) e religue. Não foi você que o criou: me avise. |
| Os dados voltaram ao começo no meio do teste | F5 ou endereço digitado | É o esperado: veja a regra 2 da seção 8.3 e recomece o teste. |
| `git : O termo 'git' não é reconhecido` | Git não instalado | Use o download em ZIP (Caminho B da Etapa 4). |
| `error: ... Filename too long` no `git clone` | Windows limita nomes compridos | Rode `git config --global core.longpaths true` e tente de novo, em uma pasta mais curta. |
| O `.cmd` abre e fecha rápido | Erro antes do `pause` (raro) | Abra o Prompt de Comando, entre na pasta `scripts\homologacao` e rode `iniciar-demonstracao.cmd` para ver a mensagem. |
| Texto cheio de caracteres estranhos no script de diagnóstico | Arquivo salvo sem a marca de codificação | Baixe de novo do GitHub sem abrir e salvar no Bloco de Notas; ou ignore: não afeta o resultado. |

### Rede bloqueada (o que pedir à CGTI)

Se o diagnóstico mostrou `[FALHA]` em npm, GitHub ou nodejs.org, abra um chamado com o texto abaixo
(ou descubra se há um endereço de **proxy**, em *Configurações → Rede e Internet → Proxy*, e informe-o
ao Claude: ele passa a configuração do npm).

> **Assunto:** Liberação de acesso para homologação do sistema RADAR (CGOV)
>
> Solicito liberar, neste computador, o acesso HTTPS (porta 443) a `registry.npmjs.org`, `github.com`,
> `codeload.github.com` e `nodejs.org`, e a execução do Node.js (versão 24) a partir de uma pasta do
> próprio usuário.
>
> **Justificativa:** homologação, pela CGOV, das telas do sistema RADAR (Rede de Avaliação, Diagnóstico
> e Ação em Riscos), em modo demonstração, com dados fictícios, sem banco e sem tráfego de dados reais.
> O sistema só responde em `localhost` e não fica acessível pela rede.

**Plano de contingência (se o acesso não for liberado a tempo):** eu preparo, no meu notebook, uma
**pasta pronta** (o projeto com `node_modules` já instalado e o Node portátil), que você leva em um pen
drive e só descompacta em `C:\radar`. Funciona sem internet nenhuma. Avise-me se for o caso.

## 12. Resumo das regras de segurança

- **Dados:** só dados fictícios. Nunca digite ou importe dados reais nestas máquinas durante a homologação.
- **Nuvem:** nenhum passo deste guia toca a nuvem (Supabase, Cloudflare). Nada de **[AUTORIZAÇÃO]**.
- **E-mail:** o sistema não envia e-mail em modo demonstração.
- **Rede:** o servidor só atende em `localhost`; ninguém mais na rede o enxerga.
- **Permissões:** nenhuma etapa pede desativar antivírus, firewall ou verificação de certificados.
- **Registro:** a via preenchida do roteiro fica **fora** do repositório, que é público.

## Registro

- 2026-12-15: guia criado. A parte "só Node, sem WSL/Docker" foi conferida num clone limpo
  (`npm ci --ignore-scripts` e `vite` respondendo HTTP 200) em Linux; os passos de Windows
  (instalação do Node, `.cmd`, script de diagnóstico) ainda **não** foram executados num Windows
  real e serão corrigidos aqui conforme a primeira instalação.
- 2026-12-16: 1ª máquina diagnosticada (Windows 11 Enterprise, administrador, Git 2.53.0, sem Node, npm,
  GitHub e nodejs.org acessíveis, porta 5173 livre): **Caminho A**. O script de diagnóstico rodou no
  Windows real.
- 2026-12-16: 1ª máquina com Node 26.15.0 e npm 11.21.3. O servidor da demonstração foi conferido com o
  Node 26.15.0 em Linux (páginas respondendo HTTP 200); os testes automáticos não foram rodados nessa
  versão. Se algo falhar, o plano B é trocar pelo Node 24.
- 2026-12-16: **1ª máquina pronta.** Clone em `C:\radar\cgov-riscos` (commit `168c429`), o
  `iniciar-demonstracao.cmd` ligou o sistema com a faixa "Modo demonstração" e os 8 passos do Teste 1 do
  [[roteiro-homologacao-cgov]] passaram. É a prova da instalação; o resultado da homologação é o que a CGOV
  marcar na via preenchida.
- 2026-12-16: 2ª máquina diagnosticada (Windows 11 Enterprise, administrador, sem Node e sem Git, npm,
  GitHub e nodejs.org acessíveis, porta 5173 livre): **Caminho A**, instalando Node 24 e Git.
- 2026-12-16: 2ª máquina com Node 24.22.3, npm 11.19.1 e Git 2.56.1, instalados pela seção 5 (Caminho A)
  no PowerShell.
- 2026-12-16: **2ª máquina pronta.** `git clone` em `C:\radar\cgov-riscos` e `iniciar-demonstracao.cmd` sem
  erros; os 8 passos do Teste 1 passaram. A conferência da faixa "Modo demonstração" não foi informada:
  conferir ao abrir, antes da homologação.
- 2026-12-16: faixa "Modo demonstração" conferida na 2ª máquina. **As duas máquinas estão prontas para a
  homologação.**
