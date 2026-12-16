# 0058. Mover notas para espaços compartilhados

Data: 2026-12-16

Status: aceito

## Contexto

A área pessoal grava notas em arquivos Markdown no desktop. O servidor já aceita notas e imagens cifradas em espaços, mas a tela de Espaços só permitia gerenciar membros e convites. A escrita pessoal e a escrita no espaço são operações independentes.

## Decisão

A ação **Mover para um espaço** envia o conteúdo e as imagens ao espaço com a chave do destino. A origem só vai para a lixeira pessoal depois que o servidor confirma a revisão e que o app verifica que nome e conteúdo continuam iguais. A nota original e o histórico pessoal ficam no armazenamento pessoal. Uma nova tentativa reconhece a mesma nota pelo identificador e confere conteúdo e imagens antes de aceitar uma revisão já existente. Se o destino contém outro conteúdo com o mesmo identificador, a ação é interrompida.

A interface lê as notas na tela Espaços e apresenta as imagens sem gravá-las na biblioteca pessoal. Esta entrega não inclui edição de notas compartilhadas nem transferência de volta para a área pessoal.

Ao remover um membro, a versão nova conserva as chaves anteriores em um arquivo cifrado com a nova chave do espaço. A referência vai junto da chave distribuída aos membros restantes. Assim, notas antigas continuam legíveis e o membro removido não recebe a chave nova. Convites novos recebem acesso ao mesmo histórico. O servidor atualizado bloqueia a troca de chave sem esse histórico quando o espaço tem notas.

## Alternativas

- Gravar subpastas na pasta pessoal por espaço. Isso exigiria separar permissões, sincronização e observação de arquivos para evitar misturar documentos do espaço com as notas pessoais.
- Apagar a origem imediatamente. Uma falha de rede ou de permissão poderia fazer a nota desaparecer antes de existir no destino.
- Sobrescrever uma nota do espaço com o mesmo identificador. Isso poderia descartar mudanças de outro membro.

## Consequências

A transferência requer conexão e permissão de Dono ou Editor. Se o servidor grava a nota e a confirmação se perde, a origem pode continuar pessoal até a próxima tentativa. Em caso de edição concorrente na origem, a versão enviada pode ficar no espaço e a versão alterada permanece pessoal. O servidor continua validando a permissão em cada requisição.
