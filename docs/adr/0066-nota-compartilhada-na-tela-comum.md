# 0066 — Nota compartilhada na tela das notas comuns

Aceito em 2026-12-23.

## Contexto

A nota compartilhada tinha uma tela própria, com uma barra de botões acima do texto. A barra mudava de altura conforme o estado do salvamento e o papel do membro. Cada recurso das notas comuns (menu, capa, busca, quadro) precisava ser refeito nessa tela, e vários faltavam. O texto aberto também trocava os caminhos das imagens por dados embutidos e desfazia a troca ao salvar.

## Decisão

No desktop, a nota compartilhada aberta é apresentada à tela principal com os mesmos campos de uma nota pessoal, sem entrar no documento salvo no aparelho. Recursos que dependem da pasta pessoal (histórico, mesa, modelos, mostrar nos arquivos) valem só para notas pessoais. No Android, a lista usa os mesmos cartões e a nota usa o cabeçalho comum. O que é próprio do espaço fica em um mostrador de altura fixa; falhas e conflitos flutuam sobre a nota.

As imagens decifradas ficam em memória, associadas ao caminho `assets/...`, e o texto mantém esse caminho. Imagens novas são cifradas e enviadas antes da gravação da nota.

Excluir uma nota do espaço grava uma revisão cifrada com `trashed: true`. As listas e a leitura já ignoravam notas com essa marca. O nome da nota acompanha o título a cada gravação.

O texto ainda não enviado segue o [ADR 0063](0063-rascunhos-compartilhados-no-aparelho.md): fica no aparelho e é reenviado quando a conexão volta.

## Alternativas

- Só fixar a altura da barra e acrescentar opções ao menu. Corrigiria o sintoma, mas manteria duas telas para evoluir em paralelo.
- Copiar as notas do espaço para o documento pessoal. Misturaria conteúdo do espaço com os arquivos, o histórico e a sincronização pessoais, o que o [ADR 0058](0058-mover-notas-para-espacos.md) evita.
- Apagar a nota no servidor. A exclusão não poderia ser desfeita.

## Consequências

Recursos novos da tela de notas passam a valer também para as compartilhadas, salvo exclusão explícita. A nota excluída continua cifrada no servidor, e **Desfazer** só é oferecido no aviso após a exclusão: ainda não há uma lixeira do espaço. As versões anteriores já ignoravam notas com `trashed`, então a exclusão também vale nela. A busca da barra lateral, a seleção múltipla, as pastas e a fixação ainda não incluem notas compartilhadas.
