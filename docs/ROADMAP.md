# Roteiro

A [fila central de prioridades](plans/prioridades.md) define a frente ativa e o que retomar.
Os planos específicos guardam escopo e critérios; as ideias deste roteiro não alteram essa fila.

## Contrato de produto

- **Um bloco de notas com Markdown.** O fluxo do Notepad (criar, escrever, fechar sem salvar) com Markdown de verdade. É o critério para aceitar ou recusar qualquer recurso: ele precisa tornar a nota mais rápida de criar, de achar ou de fechar.
- Editor pequeno e confiável: texto primeiro, poucas preferências, arquivos portáveis.
- Tarefas são uma evolução opcional: listas dedicadas, recorrência e lembretes devem preservar a rapidez de criar e editar notas comuns.
- Texto denso: títulos com pouca diferença de tamanho e corpo de 16 px por padrão, para caber mais texto na tela, como num editor de texto simples.
- Desktop: os `.md` UTF-8 da pasta escolhida são a fonte de verdade. Abas, preferências, revisões, conflitos e lixeira são estado auxiliar versionado, no diretório de dados do app, sem alterar os `.md` silenciosamente.
- Componentes React não chamam APIs nativas de arquivo: tudo passa pelo contrato de persistência (`src/persistence*.js`), com implementação web e desktop testadas pela mesma suíte.
- O webview não recebe acesso global ao filesystem; comandos e capabilities são mínimos.
- Uso local e sem conta continua sendo o padrão. Android está em implementação e funciona sem sincronização. A sincronização opcional por servidor próprio está decidida no [ADR 0009](adr/0009-sincronizacao-por-servidor-proprio.md); IA permanece proposta em [IA e sync](IA-E-SYNC.md).
- Fora de escopo: colaboração em tempo real, plugins, grafo, renderizadores pesados e conta obrigatória para usar o app localmente.
- Orçamento de leveza: nenhuma requisição externa obrigatória. O JavaScript já excede a meta antiga de 80 kB gzip por causa do editor visual (CodeMirror) e do realce de sintaxe; novas dependências precisam resolver um problema demonstrado (o `sonner` entrou porque quatro avisos fixos empilhavam sobre o editor).

## Concluído

- **MVP web:** persistência versionada (v1→v3) com migração, bloqueio em dados corrompidos e fila de gravação; importação/exportação, backup, lixeira, busca, leitura, editor visual.
- **Desktop, base:** projeto Tauri V2 com versões fixadas; estado em arquivo com gravação temporária e cópia `.previous`; capability sem plugin de filesystem.
- **Pasta de notas:** `.md` como fonte de verdade, estado auxiliar no diretório de dados, comandos restritos à pasta escolhida no diálogo nativo, importação de alterações externas com resolução de conflitos.
- **Abrir arquivos pelo sistema:** associações para `.md`, `.markdown` e `.txt`; argumentos encaminhados à janela existente. `.md`, `.markdown` e `.txt` abertos ou soltados na janela são editados no próprio arquivo, inclusive fora da pasta de notas; soltá-los sobre o texto pergunta se o original deve ser editado ou se uma cópia deve ser importada.
- **Interface:** Configurações (Ctrl+,), paleta de comandos (Ctrl+Shift+P) separada da busca de notas (Ctrl+P), toasts, biblioteca com prévia e busca no texto, tipografia de interface sem monoespaçada, atalhos sem colisão com ferramentas do navegador (ver `docs/RECURSOS.md`).
- **Erros de disco:** pasta ausente, permissão negada, somente leitura e disco cheio têm mensagens próprias (código estável vindo do Rust, texto no idioma da interface). Uma instância por vez cobre o caso de duas janelas na mesma pasta.
- **Interface:** pt-BR por padrão, English opcional; confirmações e renomeação em diálogos próprios do app.
- **Edição:** substituir na busca da nota (Ctrl+H) e contador de palavras/caracteres e seleção.
- **Histórico de versões desktop:** captura opcional, retenção, alertas e restauração local conforme [ADR 0002](adr/0002-historico-de-alteracoes.md). Não é histórico de conclusão de tarefas e não é sincronizado.

## Em andamento

- **Android offline:** casca por plataforma, lista/busca, criação, leitura, edição inicial, fixadas,
  lixeira com desfazer, Tarefas, imagens referenciadas e Novidades. A prioridade é a paridade com o
  desktop; ideias novas vêm depois. Os [requisitos mobile](plano-mobile.md) definem o escopo e a
  matriz de paridade; o [plano de execução](plans/mobile-interface.md) define a ordem interna
  das etapas Android, subordinada à fila central. Compartilhar dados entre as cascas significa
  reutilizar modelo e persistência, não sincronizar dispositivos. Validação nativa/IME e recursos
  restantes continuam pendentes; não tratar a versão Android como concluída.

## Pendente

### Pasta local: complementos

- Decidir se subpastas entram.
- Trocar a verificação periódica por eventos do sistema de arquivos, se o custo de ler o carimbo da pasta a cada poucos segundos incomodar em pastas muito grandes.

### Distribuição

- CI/CD gera instalador NSIS `.exe` por usuário no Windows e `.AppImage` no Linux (feito). Falta: política de atualização e validação manual de upgrade/desinstalação preservando as notas.
- Aprimorar o aviso de nova versão e prototipar uma animação de refração ao iniciar o download.
  O [plano de atualizações](plans/experiencia-de-atualizacao.md) também acompanha a validação
  nativa da consulta periódica.
- **Decisão:** os artefatos não serão assinados (fora de escopo, sem previsão de mudar).
- Rodada de uso real: edição longa, IME, zoom 200%, teclado, leitor de tela, nomes Unicode, pasta grande.

### Espaços compartilhados

- Notas compartilhadas entre contas, com níveis Dono, Editor e Leitor, sobre a sincronização
  existente e sem colaboração em tempo real. Escopo e dúvidas em
  [espaços compartilhados](plans/espacos-compartilhados.md); ainda fora da fila de prioridades.

### Rumo ao "Notepad com Markdown"

Ideias avaliadas contra o contrato acima, para avaliação após as prioridades ativas:

- **Nota nova ao abrir** (opção): o app já abre na última nota; quem quer anotar rápido prefere uma página em branco.
- **Quebra de linha opcional** no editor.
- **Zoom com Ctrl+rolagem** além de Ctrl++/−.
- **Atalho global** para trazer o app (plugin `global-shortcut` do Tauri; só vale se não pesar).
- Fora de escopo: temas personalizados e plugins.

### Tarefas, sincronização e mobile

Checkboxes Markdown, biblioteca de tarefas e histórico local de versões já existem. Listas dedicadas,
histórico de conclusão, recorrência, lembretes e sincronização abaixo continuam planejados. Android
offline já está em andamento, independente dessas capacidades futuras. A ordem dos incrementos
Android é a do plano de execução; esta lista não a substitui. Todas essas entregas têm prioridade
sobre IA local, sem substituir os complementos de edição e distribuição acima.

**Ordem entre mobile e recursos novos (2026-11-07):** usabilidade básica do Android →
sincronização desktop ↔ celular por servidor próprio no Cloudflare (ADR 0009; parte do item 4) →
restante da paridade do Android com o desktop → ideias novas só do mobile → ideias novas para as
duas plataformas (itens 1–3 e o restante do item 4 abaixo, IA local, hub de projetos). A fila central intercala o fechamento das entregas existentes antes de retomar S4;
depois preserva esta ordem interna do mobile. Detalhes na seção 1 dos [requisitos mobile](plano-mobile.md).

Status de tarefas, arquivo de concluídas na própria nota e modo Quadro já estão entregues nas duas
cascas ([ADR 0004](adr/0004-status-de-tarefas-no-checkbox.md),
[ADR 0005](adr/0005-arquivo-de-tarefas-na-nota.md), [ADR 0006](adr/0006-modo-quadro.md) e
[ADR 0041](adr/0041-preferencia-do-quadro-em-preferences.md)). Ideias futuras dessa frente que
permanecem abertas: arquivamento automático após N dias e caminho completo da seção (`Backend › API`)
em raias e grupos para subtítulos H3 ou mais fundos.

1. **Notas do tipo lista de tarefas e histórico de conclusão.** Criar listas com título e itens na mesma biblioteca, com identificação e filtro por tipo para não misturar com notas comuns. Checkboxes continuam disponíveis no Markdown das notas comuns. Registrar a tarefa, a ocorrência quando houver e a data/hora da conclusão; permitir desfazer a conclusão e consultar “Concluídas hoje” e o histórico por dia. O histórico registra ações do usuário, sem depender do histórico de commits do provedor de armazenamento.
2. **Recorrência.** Começar com repetição diária e por dias da semana. Cada período tem sua própria ocorrência: uma tarefa diária concluída ontem aparece pendente hoje, mantendo a conclusão anterior. A virada é à meia-noite no fuso definido para a recorrência, sem exigir o app aberto nesse horário; reconciliar as ocorrências ao reabrir. Definir antes da implementação como apresentar períodos não concluídos e como mudanças de fuso afetam a agenda.
3. **Data, hora e lembretes no desktop.** Separar prazo de conclusão e horário do lembrete; ambos são opcionais. Começar com notificações do sistema e som opcional. Definir o comportamento com app fechado, computador suspenso e lembrete vencido; alarmes persistentes entram em etapa própria, após validar o suporte de cada plataforma.
4. **Backup remoto e sincronização opcionais.** Manter os dados locais e o funcionamento offline. Planejar GitHub como um provedor e avaliar uma alternativa gratuita que dispense conta no GitHub, preferencialmente aproveitando uma conta que a pessoa já tenha. Tratar backup e sincronização como funções distintas: restaurar uma cópia não equivale a reconciliar dispositivos. Sincronização deve cobrir notas, imagens, exclusões, metadados das tarefas e histórico de conclusão, preservar conflitos e evitar duplicar conclusões. O histórico local de versões permanece fora da rede e do backup exportado conforme ADR 0002; mudar isso exige nova decisão aprovada. A proposta de GitHub está em [IA e sync](IA-E-SYNC.md#6-sincronização-opcional-e-provedor-github).
5. **Evolução mobile após Android offline.** A plataforma desta entrega já é Android/Tauri; não reabrir a escolha entre web instalável e app nativo em cada etapa. Sincronização com desktop, notificações e alarmes são entregas futuras independentes da casca atual. Validar permissões e execução em segundo plano antes de prometer avisos no horário exato com o app fechado. Oferecer a casca mobile na web de produção permanece fora desta entrega.

Decisões de base antes de implementar:

- Definir IDs estáveis para listas, tarefas, ocorrências e eventos do histórico, independentes do título e da posição no texto.
- Definir o formato portável das listas e onde ficam prazo, recorrência e histórico, mantendo os `.md` comuns como fonte de verdade e sem reescritas silenciosas. Incluir esses dados no backup/exportação e prever migração dos formatos existentes.
- Avaliar o provedor alternativo por gratuidade e limites vigentes, privacidade, autenticação simples e suporte às plataformas; hospedagem própria e custos operacionais ainda não estão aprovados.
- Definir permissões e comportamento de notificações por plataforma, incluindo se o lembrete deve tocar em todos os dispositivos ou somente em um.

## Verificação

Testes unitários para persistência, migração, serialização e erros; verificação manual no navegador e na janela nativa para edição, foco, atalhos e layout. Build isolado não cobre esses aspectos.
