# Sloth Note

Um bloco de notas com Markdown para escrever, organizar ideias e fechar a janela sem pensar em salvar. Local, sem conta e com salvamento automático.

**Site oficial:** [dougkusanagi.github.io/sloth-noter](https://dougkusanagi.github.io/sloth-noter/) · **Downloads:** [GitHub Releases](https://github.com/dougkusanagi/sloth-noter/releases)

![Tela principal do Sloth Note no tema claro, com a lista de notas à esquerda e uma nota com tarefas e tabela aberta no editor](.github/preview.png)

## Escreva do seu jeito

- **Novas páginas:** a segunda linha oferece uma descrição opcional. Pressione Enter para ignorá-lo e começar o conteúdo pela linha com a dica de blocos e o botão +.
- **Quatro modos para a mesma nota:** Padrão, com Markdown formatado enquanto você escreve; Código, com o texto original; Leitura; e Quadro (Kanban), com capa, colunas por status, raias por seção e modal estilo Trello ao clicar em um cartão para editar texto, subtarefas, status e etiquetas (`#prioridade`, `#segurança`, etc.).
- **Mesa de trabalho:** acesse pelo menu principal para alternar entre Espaços, Blocos, Ideias, Estudo e Linha do tempo.
- **Biblioteca e organização:** seleção múltipla de notas com `Ctrl`/`Cmd` ou `Shift` para mover para a lixeira ou arrastar em lote para pastas; clique único abre em pré-visualização mantendo a posição na lista; menu de contexto com **Mostrar nos arquivos**; lixeira imediata com notificação **Desfazer**; botão rápido para limpar a busca.
- **Abas na nota e cores em CSS:** use **[+] → Layout → Abas** ou digite `/` e busque `aba`. Clique nos títulos para alternar entre painéis. Em **Editar abas**, altere os nomes e os textos no Markdown e clique fora do bloco para voltar à prévia. As cores em blocos CSS (`#hex`, `rgb`/`rgba`, `hsl`/`hsla`) mostram preview clicável com seletor e conversão.
- **IA pausada no desktop e no Android.** As ações e os ajustes estão indisponíveis. As preferências foram preservadas. Consulte o [plano de retomada](docs/plans/ia-local-desktop.md).
- **Notas conectadas:** abas, links `[[Nota]]`, referências a títulos e lista de notas que apontam para o documento atual.
- **Busca onde precisar:** encontre notas pelo nome, pesquise no conteúdo de todas elas com trechos destacados ou busque e substitua dentro de uma nota.
- **Listas e tarefas:** sublistas, caixa de seleção durante a edição da tarefa, reordenação pelo teclado com dica na tarefa ativa, prazo, horário e lembrete com notificação pelo clique direito (ou toque longo) na tarefa, cinco status de tarefa (`[ ]`, `[/]`, `[>]`, `[x]`, `[-]`), arquivamento de concluídas na própria nota (`## Arquivo`), busca por data de conclusão na biblioteca, visão de tarefas na biblioteca e controles para concluir as tarefas de uma seção.
- **Pares automáticos:** parênteses, colchetes, chaves, aspas e crases são completados durante a digitação. Selecione texto para envolvê-lo, digite o fechamento para sair do par ou use Backspace para apagar um par automático vazio. Três crases no início da linha criam um bloco de código. A composição de acentos permanece disponível.
- **Markdown além do básico:** digite `/` numa linha vazia para buscar blocos; copie ou recolha blocos de código e escolha entre quebrar linhas e rolar horizontalmente. A configuração global de quebra fica em Configurações → Editor.
- **Tabelas:** o mesmo menu abre pelas barras acima das colunas e à esquerda das linhas, pelo ícone no canto da tabela e pelo clique com o botão direito numa célula. Ele age nas células selecionadas (ou na tabela inteira): cores, alinhamento horizontal e vertical, formatação, inserir e remover linhas e colunas, copiar, exportar e cabeçalhos. **Converter em lista** transforma a tabela inteira: cada linha vira um item, com as colunas separadas por `—`. A linha de cabeçalho fica visível ao rolar; aponte para os pontos nas bordas para inserir linhas e colunas. O cabeçalho é guardado num comentário `<!-- sloth:table … -->` acima da tabela.
- **Alça de blocos:** com o mouse, cada bloco mostra uma alça à esquerda para transformar, recortar, copiar, excluir, adicionar abaixo ou arrastar. Um título recolhido leva a seção ao ser arrastado. Ao selecionar texto, a barra mostra o tipo do bloco, negrito, tachado, itálico, link, código e mais ações.
- **Tabelas:** arraste a divisão entre colunas para redistribuir sua largura. A tabela sempre preenche o documento e as linhas têm altura automática. As tabelas funcionam como planilha: um clique seleciona, arrastar ou Shift seleciona várias células, e clique duplo, F2 ou digitar edita. As barras externas identificam colunas por letras e linhas por números. Copie e cole blocos de células de e para Excel ou Google Sheets. Arraste o quadradinho no canto inferior direito da seleção para copiar células nas linhas ou colunas vizinhas; fórmulas copiadas dentro do app ajustam suas referências relativas, preservando as partes fixadas com `$`. Células que começam com `=` são fórmulas (`=SOMA(B2:B5)`, `=SE(A2>0;"sim";"não")`); o arquivo guarda a fórmula. Ao digitar `=`, escolha uma função na lista; a primeira linha da tabela é a linha 1 nas referências. Clique com o botão direito numa célula para escolher cores. Ao editar, Shift+Enter quebra a linha e continua listas e tarefas (`- [ ]`). No menu da tabela, exporte os textos como CSV (UTF-8, ponto e vírgula) ou XLSX; as células XLSX são texto, sem fórmulas nem formatação.
- **Sumário:** no editor padrão, abra o botão à esquerda para navegar pelos títulos e recolher subtítulos. Em linhas vazias, use **+** para inserir um bloco.
- **Duas notas:** use o menu de uma aba ou arraste-a para o editor para consultá-la ao lado. A nota lateral abre em leitura; clique no nome para editá-la.
- **Alertas:** no menu de inserção, escolha Nota, Dica, Importante, Aviso ou Cuidado para destacar um trecho. O arquivo guarda o alerta como uma citação Markdown, por exemplo `> [!TIP]` na primeira linha e `> Confira os links.` na linha seguinte. Você pode acrescentar um título depois do marcador.
- **Colunas:** arraste um bloco pela alça até a metade esquerda ou direita de outro bloco para pô-los lado a lado, ou digite `/` e escolha Colunas. Cada coluna mostra o Markdown formatado e tem alças para arrastar seus blocos, também para fora ou para outra coluna; perto da borda de uma coluna, o bloco vira uma coluna nova. Uma coluna sem blocos sai do layout, e com uma coluna só o layout volta a ser blocos comuns. Backspace numa coluna vazia a remove, e as setas entram e saem das colunas. Os botões sobre as colunas acrescentam uma coluna ou desfazem o layout mantendo o conteúdo. Use o botão de menos ao lado de uma coluna para removê-la. O texto se junta ao da coluna anterior ou ao da próxima, se for a primeira. Quando resta uma coluna, o conteúdo volta a ser exibido em blocos comuns. As notas usam comentários HTML para delimitar as colunas e permanecem legíveis em sequência em outros leitores Markdown.
- **Capa da nota:** no desktop, passe o mouse no topo da nota e clique em **Adicionar capa**, ou use o menu **Ações da nota** (⋯). Escolha uma capa da galeria, importe uma imagem local ou use uma da biblioteca. A capa aparece no topo da nota e continua no arquivo Markdown, logo abaixo do título. No app de celular, use o menu da nota; lá a capa aparece abaixo do título. Ao remover a capa, a imagem permanece na biblioteca.
- **Ícone da nota:** no desktop, clique em **Adicionar ícone** no topo da nota e escolha um emoji (com busca em português). O emoji fica no início do título (`# 🌱 Horta`), por isso aparece também na biblioteca, nas abas e nos links para a nota.
- **Imagens junto das ideias:** cole ou arraste arquivos, reutilize imagens da biblioteca e encontre as notas que as utilizam.
- **Um espaço para se concentrar:** modo de foco, temas claro e escuro, fonte, tamanho do texto e largura do documento ajustáveis. Interface em português do Brasil ou inglês.
- **Blocos recolhíveis:** título com seta para mostrar ou ocultar um trecho da nota.

## Primeiros passos

O aplicativo desktop usa **Tauri 2**. O fluxo de release prepara instaladores para **Windows** (`.exe`, NSIS) e **Linux** (`.AppImage`). Consulte as [releases do projeto](https://github.com/dougkusanagi/sloth-noter/releases) para os artefatos publicados. As atualizações usam pacotes assinados pelo projeto. No desktop instalado, o app verifica releases estáveis ao iniciar e a cada 30 minutos enquanto estiver aberto, inclusive com a janela minimizada. Quando há versão nova, o botão **Atualizar** aparece na barra superior: ele baixa e verifica o pacote dentro do app; depois, **Instalar e reiniciar** salva as notas pendentes e aplica a versão. Use **Configurações → Sobre → Verificar atualizações** ou **menu principal → Verificar atualizações** para consultar novamente; sem conexão, o editor continua funcionando offline. A versão 0.17.0 trocou a chave de assinatura ([ADR 0025](docs/adr/0025-nova-chave-do-atualizador.md)): instalações anteriores precisam instalá-la manualmente uma vez. A assinatura do updater não substitui a assinatura de código reconhecida pelo Windows.

No Linux, se a interface for interrompida, uma janela do sistema permite **Reabrir notas** ou **Fechar aplicativo**. Se a janela parar de responder, use o botão de fechar da barra do sistema ou **Alt + F4** para abrir essas opções. Ao escolher reabrir ou fechar, você pode perder alterações que ainda estavam sendo salvas.

1. Abra **Ajuda → Comece aqui** para ver o vídeo offline e praticar em uma nota de viagem a Paraty. Os guias são somente leitura e trazem instruções próprias para computador e celular.
2. Crie uma nota. A primeira linha com `# Título` também dá nome ao arquivo.
3. Para trabalhar com arquivos `.md` em uma pasta sua, abra **Configurações → Dados** e escolha a pasta de notas.

No desktop, você também pode associar `.md`, `.markdown` e `.txt` ao Sloth Note e abri-los pelo sistema. Arquivos abertos pelo sistema ou soltados na janela são editados no próprio local, mesmo fora da pasta de notas. Para que os arquivos de uma pasta sejam notas do app, escolha-a em **Configurações → Dados**. Solte um arquivo sobre o texto e o app pergunta se você quer editar o original ou importar uma cópia.

[Compare os protótipos de documentação](docs/documentacao.html) abrindo o HTML localmente.

Abra **Ajuda** na biblioteca para ler as instruções e os exemplos. Você pode recolher a pasta. A opção **Ajuda** no menu abre a página Bem-vindo.

### Atalhos para começar

Use `Ctrl` no Windows/Linux e `Cmd` no macOS. Atalhos como criar e fechar abas podem ser interceptados pelo navegador; no desktop, pertencem ao app.

| Ação                                         | Atalho                         |
| -------------------------------------------- | ------------------------------ |
| Nova nota                                    | `Ctrl+T`                       |
| Menu principal / biblioteca                  | `F10` / `Ctrl+Alt+B`           |
| Encontrar nota pelo nome                     | `Ctrl+P`                       |
| Buscar no conteúdo de todas as notas         | `Ctrl+Shift+F`                 |
| Buscar / substituir na nota atual            | `Ctrl+F` / `Ctrl+H`            |
| Selecionar ocorrência e abrir busca (Padrão) | `Ctrl+D`                       |
| Paleta de comandos                           | `Ctrl+Shift+P`                 |
| Padrão / Código / Leitura / Quadro           | `Ctrl+Alt+1` / `2` / `3` / `4` |
| Modo de foco                                 | `Ctrl+Alt+F`                   |
| Negrito / itálico / link                     | `Ctrl+B` / `Ctrl+I` / `Ctrl+K` |
| Configurações                                | `Ctrl+,`                       |

A lista completa está em **Configurações → Atalhos**, onde também é possível alterar as combinações, e na [documentação de recursos](docs/RECURSOS.md).

## Assistente de voz

No modo Padrão de uma nota pessoal, abra **Ações da nota → Assistente de voz**. No Android, abra o menu da nota. Para gravar, instale o aplicativo, baixe os modelos do TinyASR e autorize o microfone. O áudio é processado localmente em trechos de até 30 segundos. A leitura usa uma voz offline do sistema no idioma da interface. No navegador, use o campo de texto para experimentar os comandos.

- **Comandos** cria uma seção na nota com “Crie uma lista de compras com café, leite e pão”. Continue com “Troque leite por leite sem lactose”, “Mova a segunda para amanhã” ou “Me lembre de ligar amanhã às 9”. Para acrescentar um item a outra nota pessoal, use “Adicione pilhas à nota Compras”.
- **Ditado** insere no cursor ou substitui o trecho selecionado. Revise a prévia antes de aplicar. Fechar cancela a gravação. As ações de voz usam frases reconhecidas pelo aplicativo. Não há escuta contínua.
- **Ler nota** e **Ler seleção** permitem pausar e retomar a partir do trecho atual. Experimente “Leia a próxima tarefa” e “Concluí, próxima”.

## Seus dados

**No desktop**, as notas ficam inicialmente no diretório de dados do aplicativo. Ao conectar uma pasta, cada nota vira um arquivo `.md`; imagens locais ficam em `assets/`. Preferências, abas e lixeira continuam no diretório do app. Alterações externas na pasta são detectadas, e conflitos de edição pedem uma escolha antes de sobrescrever o conteúdo.

**Na versão web**, as notas ficam no armazenamento do navegador. É possível importar e exportar Markdown e baixar um backup completo, mas a versão web não mantém uma pasta de arquivos sincronizada como o desktop.

**Em ambos**, você pode exportar notas `.md`, baixar e restaurar um backup `.json` com imagens locais e recuperar notas da lixeira. Imagens externas dependem de conexão; a ilustração da ajuda acompanha o app e carrega offline. Mantenha um backup fora do aplicativo, especialmente antes de limpar dados do navegador.

A sincronização com conta é opcional (veja “Sincronização”). A pasta de notas também pode ser mantida por uma ferramenta de sincronização escolhida por você.

## Rodar localmente

Requisitos da versão web: **Bun 1.4.2** e **Node.js 24 ou superior**.

```sh
bun install
bun run dev
```

Abra o endereço mostrado pelo Vite, normalmente `http://localhost:5173`.

```sh
bun run test   # testes de domínio
bun run build  # build web em dist/
```

Para desenvolver o desktop, instale também Rust e os pré-requisitos do Tauri e execute `bun run desktop:dev`. Comandos de teste, instalação local, atualização e publicação estão no [guia de desenvolvimento](docs/DESENVOLVIMENTO.md).

## Android (experimental)

O APK procura novas versões ao abrir e a cada 30 minutos em uso. Quando há uma atualização, **Configurações → Sobre** oferece **Baixar e instalar**. A consulta automática não baixa o APK.

O botão **Menu**, no canto inferior direito, abre o menu lateral nas telas do app. No cabeçalho da nota, o lápis inicia a edição e o check encerra a edição.

Com o SDK Android, NDK e Rust configurados conforme os [pré-requisitos do Tauri](https://v2.tauri.app/start/prerequisites/), execute `bun run android:build` para gerar o APK de release ARM64 (Android 7 ou superior), assinado pela chave do projeto e copiado também para `~/Downloads`. O APK fica em `src-tauri/gen/android/app/build/outputs/apk/`, com o nome `sloth-note-<versão>-android-arm64.apk`. Com `--debug`, a build usa a chave de depuração da máquina. A chave do projeto fica fora do repositório: veja [Assinatura do APK Android](docs/android-assinatura.md). Para publicação híbrida (desktop + Android), use `bun run release:local`.

No Windows, use JDK 21 para o Gradle 8 (por exemplo, `winget install Microsoft.OpenJDK.21`). O comando detecta o SDK no local padrão e o JDK 21 da Microsoft, e usa uma cópia da biblioteca compilada quando o Windows não permite links simbólicos.

As notas ficam no armazenamento interno do aplicativo. Um arquivo `.md`, `.markdown` ou `.txt` aberto pelo gerenciador de arquivos ("Abrir com") é editado no próprio local, como no desktop ([ADR 0055](docs/adr/0055-abrir-com-no-local-no-android.md)). A seleção de pastas externas ainda não está disponível no Android; use a colagem nativa do teclado para a área de transferência. Esta compilação não é um pacote de publicação na Play Store.

Para conferir a interface mobile no navegador, rode `bun run dev` e abra
`http://localhost:5173/?platform=mobile`. A lista permite buscar, criar e abrir notas por toque. Toque e segure uma nota para selecionar várias e fixar, mover ou enviar para a lixeira de uma vez; deslize para a direita para fixar e para a esquerda para mover para a lixeira. A Lixeira segue os mesmos gestos: deslize para restaurar ou excluir de vez (com confirmação).
Notas existentes abrem em leitura; use Editar e Pronto para alternar. Durante a edição, Modo
código mostra o Markdown e as teclas de símbolos. O menu da nota oferece compartilhamento de
texto, exportação Markdown e lixeira; o menu principal permite importar Markdown e acessar a
lixeira, configurações e informações do aplicativo. Em Configurações, salve ou restaure um backup
de notas e imagens locais; o histórico e imagens externas não entram no backup.
Na edição visual com teclado aberto, use **Inserir** na barra para adicionar blocos, imagens,
data e links para notas. A barra oferece ações para listas, tabelas e código conforme o cursor.
Em **Inserir**, use **Refazer** para recuperar uma edição desfeita.
A interface Android ainda está em implementação: veja o [plano em andamento](docs/plans/mobile-interface.md).
Os testes mobile rodam localmente com `bun run e2e --project=mobile`.

A paleta de comandos (`Ctrl+Shift+P`, ou `⌘+Shift+P` no Mac) permite alternar o sumário, navegar entre abas, reabrir a última aba fechada e restaurar o tamanho do texto ou a largura do documento. O sumário também pode ser alternado com `Ctrl+Alt+T` (`⌘+Alt+T` no Mac) nos modos Padrão e Leitura.

## Sincronização (em testes)

No desktop e no Android, abra **Ações da nota → Mover para um espaço** e escolha um espaço em que você é Dono ou Editor. O app envia o texto e as imagens antes de colocar a nota pessoal na lixeira. No desktop, abra o espaço na seção **Espaços compartilhados** da barra lateral para ler as notas. Os membros também podem abrir as notas em **Espaços → Gerenciar → Mostrar notas**. Quem pode editar escreve direto na nota compartilhada, e o app salva sozinho após uma pausa; se a nota mudou em outro aparelho, ele para de salvar e oferece copiar seu texto ou abrir a versão atual. O cadeado identifica notas somente para leitura. O dono pode abrir **Permissões** na nota e limitar a edição de cada editor. Leitores do espaço continuam sem permissão de escrita. O menu da nota compartilhada (botão direito no computador, **…** no celular) permite renomear, copiar o caminho e excluir do espaço; **Desfazer** aparece logo após a exclusão. No desktop, use as abas para alternar entre notas e escolha Padrão, Código ou Leitura (só leitura). No Android, abra o espaço também pela lista de notas e use Voltar para retornar à pasta. A pasta Ajuda fica fixa na biblioteca, com um livro e um alfinete. Os espaços têm um ícone de pessoas e as notas compartilhadas têm uma seta. Se o dispositivo ainda não tiver as chaves do espaço, confirme a senha da conta em **Espaços → Ativar espaços**. A pasta aberta recarrega automaticamente. Se a pasta falhar, use **Tentar novamente** na barra lateral. No desktop, **Espaços** fica em Configurações. No Android, fica em **Configurações → Conta e sincronização**.

No app desktop e no Android, **Configurações › Conta e sincronização** pede só uma conta: nome, e-mail,
senha e o código de convite, no primeiro aparelho; nos outros, basta **Entrar** com e-mail e senha
([ADR 0024](docs/adr/0024-contas-com-email-e-senha.md)). O endereço do servidor já vem no app e
fica em **Avançado**. Antes da primeira sincronização o app mostra quantas notas serão baixadas e
enviadas. Depois, sincroniza ao abrir, ao voltar ao app, 15 segundos após uma edição, a cada 5
minutos e pelo botão **Sincronizar agora**. As notas e imagens chegam ao servidor já cifradas
([ADR 0018](docs/adr/0018-protocolo-sincronizacao.md)); a chave das notas fica protegida pela
senha, que não sai do aparelho. Ao criar a conta, o app mostra uma chave de recuperação opcional:
só ela permite criar uma senha nova (**Entrar › Esqueci a senha**) sem perder as notas do servidor.
A sessão fica no cofre de senhas do sistema; a versão web não sincroniza.

**Conta única:** a conta de sincronização é o perfil. Basta criar a conta ou entrar em **Configurações › Conta e sincronização** ([ADR 0031](docs/adr/0031-conta-unica-sem-perfis.md)).

**Sincronização compartilhada.** O app guarda no aparelho uma cópia cifrada dos espaços ([ADR 0067](docs/adr/0067-copia-cifrada-dos-espacos-no-aparelho.md)): notas já vistas abrem antes da resposta do servidor e podem ser lidas sem conexão. Sair da conta apaga a cópia. A nota aberta é consultada ao sincronizar, quando está visível e sem edição em andamento. Use **Atualizar nota** para consultar antes. Em caso de conflito, copie o rascunho antes de cancelar. O texto ainda não enviado fica guardado no aparelho e segue sozinho quando a conexão volta; o selo **Não enviada** marca essas notas. Sair da conta o apaga ([ADR 0063](docs/adr/0063-rascunhos-compartilhados-no-aparelho.md)). A edição preserva os anexos existentes, e as imagens novas são cifradas e enviadas ao salvar. Aplique a migração 0009 antes de atualizar o Worker para as permissões por nota, a 0010 para manter os espaços ao redefinir a senha ([ADR 0064](docs/adr/0064-copia-de-recuperacao-da-chave-privada.md)) e a 0011 para os convites com prazo; sem ela, os cadastros e o painel de administração falham.

**Dispositivos.** Cada novo pareamento de conta por QR cria uma sessão independente. Aparelhos que usavam a mesma sessão precisam entrar novamente para aparecer separados. A lista depende da migração 0008 e do servidor com a rota de sessões.

**Painel de administração.** Aberto pelo menu principal, só para as contas de `ADMIN_EMAILS`. No topo ficam o estado do servidor e os avisos que pedem ação: falhas do servidor, limites do plano grátis acima de 70% e dados da Cloudflare ausentes. Sem `CF_API_TOKEN` e `CF_ACCOUNT_ID`, o painel mostra que faltam dados. Depois vêm as pessoas, com o último acesso (gravado no máximo uma vez por dia em cada sessão), e os convites. **Remover conta** apaga do servidor a conta, as notas, as imagens e os espaços de que a pessoa é dona, sem desfazer. Contas de administração não podem ser removidas ([ADR 0068](docs/adr/0068-prazo-dos-convites-e-remocao-de-contas.md)).

**Telemetria beta.** No gráfico de **Detalhes técnicos**, no painel de administração, escolha Pedidos, Erros ou Tempo de resposta e selecione um minuto para consultar o valor. A janela mostra até 15 minutos da instância atual, com o último minuto ainda em andamento. O painel de administração agrega contas com solicitações autenticadas nos últimos 15 minutos (até 500 por instância), consultas de notas, gravações compartilhadas, conflitos, recusas de acesso, erros HTTP e respostas de pelo menos um segundo. Os contadores ficam em memória por instância do Worker. Eles reiniciam com ela e não representam totais globais. Nenhum conteúdo de nota é enviado à telemetria.

**Administração pelo terminal:** `node server/admin.js` (usa o login do `wrangler`):
`convite` cria um código e já o grava no servidor (cada código cria uma conta e vale por 7 dias), `convites` e
`contas` listam o que existe, `uso` mostra o uso do mês frente ao limite grátis do R2 e
`revogar <e-mail>` encerra as sessões de uma conta. Acrescente `--local` para usar o banco do
`wrangler dev`; `node server/admin.js ajuda` mostra a lista.

**Desligar as chaves antigas:** aparelhos configurados antes das contas mostram “Conexão antiga” e
continuam sincronizando até entrarem numa conta. Depois que todos entrarem, desligue as chaves:
`bunx wrangler secret delete SYNC_TOKEN` e
`bunx wrangler d1 execute sloth-note-sync --remote --command "UPDATE profile_spaces SET revoked_at = CURRENT_TIMESTAMP"`.

A pasta `server/` contém o servidor.

Testar localmente, sem conta no Cloudflare:

```bash
cd server && bun install && cd ..
bun run test            # inclui o contrato da API em memória e em D1/R2 locais (Miniflare)
```

Rodar o Worker local:

```bash
cd server
bunx wrangler d1 migrations apply sloth-note-sync --local
node admin.js convite --local   # cria um convite no banco local
bun run dev
```

Implantar na sua conta:

```bash
cd server
bunx wrangler login
bunx wrangler d1 create sloth-note-sync          # copie o database_id para wrangler.local.toml (veja abaixo)
bunx wrangler r2 bucket create sloth-note-sync
bunx wrangler d1 migrations apply sloth-note-sync --remote   # repita a cada migração nova
bun run deploy
```

O `wrangler.toml` versionado tem um `database_id` de exemplo. Copie-o para `wrangler.local.toml`
(ignorado pelo git), coloque o ID real e acrescente `--config wrangler.local.toml` aos comandos
`wrangler` acima; `server/admin.js` usa esse arquivo sozinho quando ele existe.

Limites do plano grátis conferidos em 2026-11-13 nas páginas oficiais: Workers com 100 mil
pedidos por dia e 10 ms de CPU por pedido; D1 com 500 MB por banco, 100 mil linhas gravadas por
dia e 2 MB por linha; R2 com 10 GB-mês, 1 milhão de operações de escrita e 10 milhões de
leitura por mês. O R2 pede cartão mesmo no plano grátis e cobra o excedente; por isso o Worker
conta o uso no D1 e recusa imagens novas ao chegar a 9 GB, 900 mil escritas ou 9 milhões de
leituras no mês ([ADR 0021](docs/adr/0021-limite-gratuito-no-servidor.md)). Esse limite não
cobre o uso feito fora do Worker; crie também um alerta de orçamento baixo na conta. Uma nota
cifrada aceita até 1,5 MB e cada imagem até 20 MB. A variável `RATE_LIMIT` (padrão 600 pedidos
por minuto) limita cada instância do Worker e não é uma cota exata. Confira os valores atuais
antes de implantar.

## Site

A pasta `site/` tem a página de apresentação e venda da sincronização. O workflow `.github/workflows/pages.yml` a publica no GitHub Pages a cada push em `main` que altere a pasta. Ative uma vez em **Settings → Pages → Source: GitHub Actions**.

## Documentação

- [Treinar o Qwen no Colab e medir a IA local em CPU ou Vulkan](scripts/finetune-local-ai/README.md)
- [Arquitetura](docs/architecture.md)
- [Recursos, comportamento e atalhos](docs/RECURSOS.md)
- [Desenvolvimento, testes e releases](docs/DESENVOLVIMENTO.md)
- [Assinatura do APK Android](docs/android-assinatura.md)
- [Prioridades e próxima etapa](docs/plans/prioridades.md)
- [Roteiro do projeto](docs/ROADMAP.md)

Novidades no desktop abre uma aba dedicada pelo menu principal ou por Configurações → Novidades, lendo diretamente `CHANGELOG.md` e `changelog/X.Y.Z.md`.

O empacotamento MSIX para a Microsoft Store está descrito em [Desenvolvimento](docs/DESENVOLVIMENTO.md). Consulte também a [política de privacidade](docs/PRIVACIDADE.md).

As cores de blocos ficam em **menu do bloco → Cores**. A seleção oferece **Cores → Texto
selecionado / Bloco inteiro**. Para colorir uma célula sem clique direito, posicione o cursor
nela e abra **Ações da tabela → Cores da célula**. Todas as paletas permitem restaurar o padrão.
Os metadados ficam no Markdown; leitores externos podem ignorar cores de bloco ou estilos HTML.
Em **Aparência**, escolha **Padrão**, **Ampla** ou **Toda a largura**, ou ajuste a largura manualmente.
No Android, as predefinições também ficam em Configurações.
