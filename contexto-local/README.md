# Documentos locais de contexto

Use esta pasta para documentos de apoio que o responsável queira disponibilizar localmente durante o desenvolvimento do RADAR. Quando uma tarefa depender desse material, indique o arquivo pelo nome no pedido; o agente também poderá consultar somente os documentos claramente pertinentes à tarefa.

## Como usar

1. Coloque nesta pasta apenas documentos cujo conteúdo esteja autorizado para leitura e processamento pelas ferramentas de IA usadas no desenvolvimento.
2. Se a tarefa depender de um documento específico, informe o nome do arquivo junto com o pedido.
3. Mantenha os materiais fora de commits. O Git ignora o conteúdo desta pasta; somente este `README.md` é versionado.

## Privacidade e limites

As regras de exclusão do Git e do Docker evitam que os documentos locais sejam publicados pelo repositório ou enviados no contexto de build da imagem. Elas **não** impedem que uma ferramenta de IA com acesso ao workspace leia os arquivos quando eles forem usados como contexto.

Não coloque aqui dados pessoais, dados reais do piloto, credenciais, segredos ou documentos restritos/confidenciais sem autorização explícita para uso nas ferramentas de IA. Esta pasta não é armazenamento cifrado nem um canal de sincronização: seus arquivos permanecem apenas neste computador e não viajam pelo Git.

Esta pasta é diferente de `_temp/`, que continua reservada às importações previstas pelo projeto. A regra operacional permanece: nunca abra, liste ou leia `_temp/`.
