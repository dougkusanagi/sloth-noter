# Recursos

Comportamento atual do editor. O resumo do produto está no [README](../README.md).

No celular, as Configurações oferecem idioma, tamanho do texto, largura do documento, quebra de linhas, data ao fechar tarefas, backup, Conta e sincronização, Novidades, Recriar página de ajuda e Sobre. A Lixeira permite esvaziar após confirmação.

**Ctrl+K** ou **Ctrl+Shift+P** abre a paleta de comandos: todas as ações do app em uma lista pesquisável (as indisponíveis ficam ocultas), com os atalhos ao lado. **Ctrl+P** continua sendo a busca de notas. **Ctrl+,** abre as Configurações (tema, idioma, tamanho do texto, abas, biblioteca, pasta de notas, backup e atalhos); as mudanças valem na hora. Alertas aparecem como toasts empilhados no canto superior direito; o de falha de gravação continua visível até o problema sumir e traz as ações de backup.

A biblioteca mostra o título e uma prévia de uma linha de cada nota, e a busca procura no nome e no texto. Nomes que começam com sintaxe Markdown (`- [ ]`, `![[`) aparecem sem ela; o arquivo não muda. Na aba de imagens, as miniaturas aparecem em grade com a situação de uso.

O ícone ☰, o nome do app e as abas ficam no cabeçalho. As abas rolam horizontalmente, limitam títulos longos com reticências e revelam o nome completo e um botão de fechar ao passar o mouse. O botão de fechar também aparece com foco de teclado. O seletor compacto de modos flutua no canto inferior direito. A biblioteca à esquerda lista todas as notas, mesmo as que estão sem aba aberta, permite buscar por nome e pode ser ocultada pelo botão no cabeçalho. Em telas estreitas começa recolhida. O menu organiza notas, arquivos e exibição em grupos, permite buscar ações e mostra os atalhos. Use as setas para navegar e Escape para fechar. O cabeçalho informa quando há gravações em andamento.

Ao trocar de aba e voltar, os modos Padrão e Código mantêm a rolagem e a seleção de cada nota enquanto o app estiver aberto. As posições são lembradas separadamente por modo.

Os controles do cabeçalho, das abas, do seletor de modos e do menu de inserir blocos mostram dicas ao passar o mouse ou receber foco pelo teclado. A dica inclui o atalho quando a ação tem uma combinação definida. As opções de tema Claro, Escuro e Sistema ficam visíveis no cabeçalho; em janelas estreitas, ficam no canto inferior esquerdo. A escolha é mantida e Sistema acompanha o tema do dispositivo.

**Padrão** mostra títulos, ênfase, citações, listas, links, tags `#tag` e código estilizados nas linhas fora do cursor; a linha em edição mostra a sintaxe Markdown original. **Código** mostra todo o Markdown sem estilos; **Leitura** mostra o documento sem cursor de edição. O seletor usa ícones, mostra o nome do modo ao passar o mouse e aceita setas do teclado para alternar.

Ao selecionar texto no modo Padrão, uma barra discreta oferece negrito, itálico, código em linha, link, título H2, citação e lista. O botão de link pede o endereço na própria barra. Novas instalações começam com uma nota de rascunho. A documentação fica na pasta **Docs** da biblioteca.

A barra marca os estilos presentes na seleção; clicar em um botão ativo remove o estilo. Com o editor focado e o cursor de digitação em uma linha vazia, digite `/` para buscar e inserir títulos H1–H4, citação, listas, tabela, imagem, link e bloco de código. No modo Padrão, Ctrl+D seleciona a próxima ocorrência igual para edição simultânea e abre a barra de busca sem tirar o foco do texto. O menu principal mostra os atalhos das ações de criar e buscar notas.

No modo Padrão, tabelas aparecem como células até o cursor entrar nelas. Entrar em um bloco de código revela as duas cercas Markdown para edição. Blocos com linguagem conhecida recebem realce de sintaxe também na Leitura. Trechos como `normal *itálico*` são Markdown válido; estilos separados e aninhados são renderizados fora da linha ativa.

Tab em um item de lista cria uma sublista (recuo de quatro espaços, no máximo um nível abaixo do item anterior) e Shift+Tab volta um nível; com vários itens selecionados, todos se movem juntos, nos modos Padrão e Código. O primeiro item de uma lista não recua, e Shift+Tab num item sem recuo não faz nada (fora de listas ele continua voltando ao título). Um item numerado que vira o primeiro de uma sublista recomeça em 1, porque só `1.` abre uma lista dentro de outra. O recuo na tela segue a estrutura da lista, não a quantidade de espaços do arquivo, e itens de tarefa e numerados aninhados aparecem recuados também fora da linha em edição. Enter no fim de uma lista continua o marcador ou a numeração; tarefas concluídas continuam com uma nova tarefa desmarcada; Enter em um item vazio encerra a lista. Isso também funciona para citações e no modo Código. No modo Padrão, as setas param nas cercas de um bloco de código antes de entrar no conteúdo. Clicar em uma célula da tabela revela o Markdown para editá-la. Links renderizados mostram a dica de abertura e abrem com Ctrl/Cmd + clique.

Nos modos Padrão e Código, digitar `(`, `[`, `{`, aspas simples, aspas duplas ou crase com texto selecionado envolve a seleção com o par correspondente. O texto permanece selecionado dentro dos delimitadores.

A primeira linha é sempre o título H1 (`# Título`): o app adiciona e preserva o prefixo `# ` automaticamente, inclusive após colar, apagar ou desfazer. O marcador fica oculto na edição visual e fora das seleções nos dois editores. O texto do título pode ser apagado inteiro, e o cursor pode sair dessa linha enquanto ela estiver vazia. Nessa situação, o nome atual do arquivo é preservado; digitar um novo título atualiza o nome novamente. Esse título define o nome da nota e do arquivo `.md` exportado. Alterá-lo renomeia a nota, inclusive com undo/redo. A importação e as notas já salvas também seguem essa regra. Caracteres proibidos em nomes de arquivo viram `-`; conflitos recebem um sufixo numérico. Sem H1, o nome atual permanece. A ação “Rename note” altera o H1 quando ele existe.

Use Ctrl/Cmd+F ou “Find in note” no menu para localizar texto na nota atual. Enter avança entre ocorrências e Shift+Enter retorna.

A Leitura usa `react-markdown` com `remark-gfm`: CommonMark, títulos H1–H6, listas aninhadas, tarefas, tabelas com alinhamento, texto riscado, links automáticos e de referência, notas de rodapé, imagens, separadores e blocos de código. HTML bruto não é executado. A edição sempre usa o texto original. Tarefas `- [ ]` e `- [x]` aparecem como checkboxes redondos e interativos na Leitura e nas linhas fora do cursor do modo Padrão. As tarefas têm cinco status, gravados no caractere da caixa (convenção do plugin Tasks do Obsidian, [ADR 0004](adr/0004-status-de-tarefas-no-checkbox.md)): `[ ]` a fazer, `[/]` fazendo, `[>]` esperando, `[x]` feita e `[-]` cancelada; caracteres desconhecidos (`[?]`) contam como a fazer e nunca são reescritos. O clique alterna entre a fazer e feita; o clique direito (ou toque longo) na caixa abre o menu com os cinco status e `Alt+1` a `Alt+5` aplicam o status à linha do cursor. Concluir ou cancelar acrescenta `✅ AAAA-MM-DD` ou `❌ AAAA-MM-DD` ao fim da tarefa e reabrir remove a data, num único passo de desfazer (Configurações → Data ao fechar tarefas desliga isso). Tarefas canceladas não entram no progresso das seções, cuja barra separa feitas, em andamento e esperando; a biblioteca de tarefas filtra por Fazendo e Esperando. **Arquivar tarefas concluídas** (menu principal e paleta; [ADR 0005](adr/0005-arquivo-de-tarefas-na-nota.md)) move as tarefas feitas e canceladas, com subtarefas e linhas recuadas, para `## Arquivo` (ou `## Archive`), em grupos `### <seção de origem>`; só move quando a tarefa e todas as subtarefas estão fechadas, é um único passo de desfazer, o Arquivo abre recolhido e fora do progresso, e "Desarquivar" (clique direito na tarefa arquivada) a devolve à seção de origem ou, se ela sumiu, ao fim da nota antes do Arquivo. Uma seção sua com esse título passa a ser tratada como arquivo de tarefas. O modo **Quadro** (quarto botão do seletor, `Ctrl/Cmd+Alt+4`, [ADR 0006](adr/0006-modo-quadro.md)) mostra as tarefas da nota em colunas por status (Fazer, Fazendo, Esperando e Feito, com as canceladas riscadas na coluna Feito) e, por padrão, uma raia por seção H2 ("Agrupar por seção" liga e desliga). Arrastar um cartão mostra um espaço tracejado onde ele vai entrar; soltá-lo muda o status pela coluna e coloca a tarefa (com subtarefas e linhas recuadas) antes do cartão de destino, ou no fim da seção, também reordenando dentro da mesma coluna. Clicar no texto do cartão (ou em **Editar texto** no menu "…") edita a linha da tarefa. O menu "…" do cartão faz as mesmas ações sem arrastar, e o "+" de cada coluna cria uma tarefa com o status dela. O Arquivo não aparece e o Quadro tem seu próprio Desfazer. O modo é lembrado por nota (`preferences.boardNotes`, junto das demais preferências, no backup e na pasta de notas; [ADR 0041](adr/0041-preferencia-do-quadro-em-preferences.md)); os outros modos continuam globais. Uma nota sem tarefas mostra a lista vazia com "Adicionar tarefa". No celular o botão de colunas no topo da nota alterna entre a nota e o Quadro (a mesma preferência por nota); o Quadro mostra uma coluna por vez, escolhida por abas com a contagem de cada status, e o status e a seção mudam pelo menu "…" do cartão (sem arrastar), com alvos de toque de 44 px. Ao editar, o celular sempre mostra o texto. Em tarefas com link `[[nota]]` o status vem do progresso da nota ligada (`[/]` quando só parte está feita). Tags `#tag` recebem destaque nos dois modos; citações aninhadas (`> > texto`), escapes com barra invertida (`\*`), quebras de linha com `\` no fim da linha e o alinhamento das colunas das tabelas (`:--`, `:-:`, `--:`) também aparecem renderizados no modo Padrão, fora da linha em edição.

### Datas das tarefas

Clique com o botão direito numa tarefa (ou mantenha-a pressionada, no celular) para definir **Concluir até** (o prazo), **Fazer no dia** (quando você pretende fazer) e **Começar em** (quando a tarefa pode começar). Escolha **Hoje**, **Amanhã**, **Próxima semana** (a próxima segunda-feira) ou um dia no calendário. Para mudar ou remover uma data, clique no selo dela. Funciona no Padrão, na Leitura, no Quadro e na aba Tarefas. Durante a edição no celular, o toque longo continua selecionando texto: use a caixa da tarefa, o selo ou o botão **Datas da tarefa** da barra.

No computador, `Shift` + clique direito, ou o clique direito sobre texto selecionado, abre o menu do sistema. No calendário, as setas mudam o dia e `Page Up`/`Page Down` mudam o mês. No arquivo, as datas são texto (`📅 AAAA-MM-DD`, `⏳` e `🛫`) e também podem ser digitadas.

Cada data aceita um horário: digite-o (`14:30`, `1430` ou `9h30`), use os botões de 15 minutos ou escolha um dos comuns. Escolher o dia salva a data com o horário do campo; mudar só o horário mostra o botão **Salvar**. No arquivo, o horário vem antes da data: `🕒 14:30 📅 AAAA-MM-DD`.

### Lembretes

**Lembrete**, no menu da tarefa, define quando o app avisa. Os atalhos dependem da tarefa: se ela tem um horário, aparecem **Na hora marcada**, **10 minutos antes** e **1 hora antes**. No arquivo, o lembrete é `⏰ AAAA-MM-DD HH:MM`. Tarefas feitas, canceladas ou arquivadas não avisam. O aviso permite abrir a tarefa ou adiar 10 minutos; no Android, também concluir.

| Aparelho            | App aberto                 | App fechado                                       |
| ------------------- | -------------------------- | ------------------------------------------------- |
| Android             | Notificação                | Notificação, também depois de reiniciar o celular |
| Windows (instalado) | Notificação e aviso no app | Notificação, até um minuto depois                 |
| Linux               | Notificação e aviso no app | Aviso ao abrir o app                              |

Cada aparelho avisa por conta própria, com os lembretes que conhecia na última vez em que o app esteve aberto. Lembretes perdidos há mais de 7 dias não aparecem mais. Desligue os avisos de um aparelho em **Configurações → Editor**. Detalhes no [ADR 0065](adr/0065-horario-e-lembretes-de-tarefas.md).

### Tarefas recorrentes

Escreva `🔁` e o intervalo no texto da tarefa: `🔁 diária`, `🔁 semanal`, `🔁 mensal`, `🔁 anual`, `🔁 toda semana` ou `🔁 a cada 3 dias` (em inglês, `daily`, `weekly`, `monthly`, `yearly`, `every week`, `every 3 days`). Ao concluir a tarefa em qualquer modo, na aba Tarefas ou no widget do Android, a próxima ocorrência aparece logo abaixo, com as subtarefas desmarcadas. A tarefa concluída fica como registro.

A próxima data parte do prazo `📅` e é sempre posterior ao dia da conclusão; períodos perdidos não se acumulam. Início `🛫`, agendamento `⏳` e lembrete `⏰` andam junto com o prazo. Sem nenhuma data, a tarefa recebe um prazo contado a partir do dia da conclusão. Num mês sem o dia 31, vale o último dia. Reabrir a tarefa retira a próxima ocorrência, se ela não tiver mudado. Marcar uma seção inteira pela caixa do título não gera ocorrências. Detalhes no [ADR 0062](adr/0062-recorrencia-ao-concluir-tarefas.md).

### Seções

Os títulos H2–H6 organizam a nota em seções. Passe o mouse sobre um título (ou foque a seta com o teclado) e clique na seta para recolher a seção e suas subseções; no modo Padrão fica uma etiqueta “⋯ N linhas ocultas” que também expande. Mover o cursor ou a seleção para dentro do trecho recolhido o revela. **Recolher todas as seções** e **Expandir todas as seções** estão na paleta de comandos (Ctrl+Shift+P), nos modos Padrão e Leitura. Recolher é só da tela: o Markdown não muda, e na Leitura o estado é lembrado por nota enquanto o app está aberto.

As seções não recuam o texto nem recebem linhas; só as sublistas ganham uma linha pontilhada discreta sob o marcador do item pai, nos modos Padrão e Leitura.

**Largura do texto:** Configurações → Editor tem um controle (520–1400 px, padrão 760) para a coluna de texto, que vale para os três modos e se ajusta sozinha em janelas estreitas. A paleta (Ctrl+Shift+P) tem “Coluna de texto mais larga/estreita”, que mudam 40 px por vez.

### Padrão e Leitura têm o mesmo layout

Mudar entre Padrão e Leitura não move nada: o espaço antes de cada bloco é o número de linhas em branco do Markdown, cada quebra de linha é uma quebra de linha e fontes, entrelinhas, listas aninhadas, tarefas, citações, tabelas, blocos de código e imagens têm as mesmas medidas nos dois modos (um teste E2E compara as posições). Só o modo Código, com o texto cru, difere. A Leitura passa a mostrar quebras simples de linha como quebras, em vez de juntá-las num parágrafo.

### Blocos recolhíveis

No editor visual, digite `/` numa linha vazia e escolha **Bloco recolhível**. No celular, use **Inserir bloco** na barra de edição. Digite o título e escreva o conteúdo após a linha em branco. Use a seta para mostrar ou ocultar o conteúdo. A dobra não altera o Markdown, e outros leitores continuam mostrando título e conteúdo. O formato está descrito no [ADR 0036](adr/0036-blocos-recolhiveis-com-delimitadores.md).

### Documentação

Na biblioteca, abra **Docs** para ler **Bem-vindo**, **Markdown na prática** e **Listas, tarefas e ligações**. Recolha a pasta para ocultar as páginas da lista. No desktop, o menu principal também abre **Documentação**. No celular, use **Configurações → Sobre → Documentação**. As páginas funcionam offline, são somente leitura e acompanham a versão do aplicativo. Cópias de `Welcome.md` já salvas na biblioteca continuam disponíveis como notas comuns.

### Importar notas arrastando

Soltar arquivos `.md`, `.markdown` ou `.txt` (UTF-8, até 5 MB) na janela, fora do texto, os abre no próprio local: a nota é editada no arquivo original, mesmo fora da pasta de notas, e não é renomeada nem apagada pelo app. Soltá-los sobre o texto pergunta se o original deve ser editado ou se uma cópia deve ser importada, como o item **Importar** do menu: o nome segue o primeiro H1 e um nome já existente abre o diálogo de conflito. No desktop, o instalador também associa esses formatos ao Sloth Note para que você os abra pelo sistema ou por **Abrir com**; o app encaminha os arquivos para a janela já aberta, e arquivos `.md` da pasta de notas abrem a nota existente. Na versão web, soltar arquivos continua importando cópias, já que o navegador não permite editar o arquivo original. Imagens soltas continuam seguindo o fluxo de imagens abaixo; uma seleção mista faz as duas coisas. Limitação atual: o app confere mudanças feitas fora dele ao carregar e ao salvar, não em tempo real; se o arquivo mudar enquanto está aberto, o salvamento é recusado e o texto da nota é mantido.

### Busca em todas as notas

O campo **Buscar em todas as notas…** na biblioteca pesquisa títulos e conteúdo, ignorando diferenças de maiúsculas e acentos. O resultado mostra um trecho com destaque e a quantidade de ocorrências. Clique para abrir a nota na primeira ocorrência; a busca da nota permite navegar pelas demais. O menu e a paleta também oferecem **Buscar em todas as notas** (`Ctrl+Shift+F`). `Ctrl+P` encontra notas pelo nome; `Ctrl+F` e `Ctrl+H` buscam e substituem no documento atual.

### Imagens

Arraste ou cole imagens na nota, use **Biblioteca → Imagens → Adicionar imagens**, ou digite `/` numa linha vazia e escolha **Imagem**. Essa opção oferece URL HTTPS e um campo para escolher ou arrastar arquivos. No desktop, o drop usa o evento nativo do Tauri: caminhos externos recebidos da janela são autorizados para uma única importação, e o arquivo é copiado antes da inserção do Markdown. O documento e o campo do menu `/` compartilham esse fluxo, inclusive para nomes com espaços e acentos. A imagem é inserida na seleção ou no cursor atual; no modo Padrão, soltar sobre o texto usa o ponto de queda. Ctrl/Cmd+Z desfaz a inserção, mantendo o arquivo na biblioteca como imagem sem uso. PNG, JPEG, GIF, WebP, AVIF e BMP são aceitos, até 20 MB por arquivo. A ilustração da página Welcome acompanha o aplicativo e carrega offline, inclusive nas páginas de ajuda antigas. Imagens externas usam URLs HTTPS e precisam de conexão para carregar; endereços HTTP não carregam no app desktop (a CSP só permite HTTPS). Imagens internas no desktop ficam em `assets/` na pasta de notas (ou no diretório de dados do app quando não há pasta escolhida), referenciadas por caminhos relativos no Markdown. No navegador ficam incorporadas na nota como data URLs. O título Markdown da imagem (`![alt](endereço "Legenda")`) aparece como legenda sob ela, no modo Padrão e na Leitura.

A biblioteca permite visualizar, pesquisar pelo nome, filtrar imagens sem uso, renomear, baixar e inserir novamente uma imagem. A ficha mostra as notas que a utilizam. O menu de contexto encontra as notas que usam uma imagem. Ao confirmar a exclusão de uma imagem usada, ela é removida das notas e da lixeira, mantendo seu texto alternativo. Nomes de exibição são independentes dos identificadores dos arquivos; as referências são preservadas durante a renomeação. Miniaturas carregam ao entrar na área visível, com cache limitado a 40 MB. No desktop também lista imagens das subpastas, até oito níveis; arquivos ocultos e links simbólicos são ignorados. No modo Padrão, imagens escritas sozinhas em uma linha são exibidas fora da linha em edição; a Leitura também suporta imagens em parágrafos e referências. O backup JSON completo inclui arquivos de imagens locais, inclusive imagens sem uso e referências da lixeira. A restauração recria os arquivos e atualiza seus caminhos no Markdown. Backups antigos continuam aceitos. Imagens externas permanecem URLs; seu conteúdo não é baixado para o backup.

Se dados salvos estiverem corrompidos, a aplicação bloqueia novas gravações para não sobrescrevê-los. A mensagem de erro oferece um download dos dados originais e uma ação explícita para substituí-los. Se o armazenamento falhar, o texto continua em memória até a página ser fechada; baixe o backup completo antes de fechar. A restauração valida o backup e pede confirmação antes de substituir as notas atuais. Com armazenamento bloqueado, a restauração fica em memória até a substituição explícita do armazenamento.

## Ditado offline e IA local

> As ações de IA estão pausadas desde a 0.101.1. O ditado offline continua disponível. As etapas sobre IA abaixo descrevem o recurso preservado no código, sem acesso pela interface.

O guia **Docs → Bem-vindo** traz instruções para cada plataforma. Todo o processamento ocorre no dispositivo.

1. No editor Padrão, posicione o cursor e clique no ícone de brilho colado ao cursor (ou clique no próprio cursor) para abrir o menu compacto com **Ditar** e as ações de IA local (**Revisar**, **Resumir**, **Converter em tabela** e **Ordenar lista**).
2. Ao escolher **Ditar** (ou pressionar **Ctrl+Shift+D** no computador), a gravação começa imediatamente com uma pílula discreta perto do cursor (`Gravando 0:04 · Parar`) e insere o texto transcrito direto na nota. No celular, a pílula exibe chips rápidos de destino (**Inserir aqui**, **Nova nota**, **Tarefas diárias** ou uma nota relacionada).
3. As ações de IA local funcionam tanto na seleção atual quanto no parágrafo onde está o cursor, sempre com prévia **Aceitar / Descartar** e desfazer com **Ctrl+Z**.
4. Se os recursos offline ainda não estiverem ativos no dispositivo, o app mostra um aviso simples com o botão **Ativar**, levando a **Configurações → Dados** (onde também fica a seção **Configuração avançada** para importação manual dos arquivos do [Parakeet TDT v3](https://huggingface.co/ysdede/parakeet-tdt-0.6b-v3-onnx/tree/main) e do [Sloth-Qwen](https://huggingface.co/dougkira/Sloth-Qwen3.5-0.8B-GGUF)).

No computador, importe o GGUF em **Configurações → Dados**. Selecione texto e pressione **Ctrl+K** ou clique no brilho da seleção para revisar, resumir, converter em tabela ou ordenar uma lista por prioridade. Use **Aceitar** ou **Descartar** e **Ctrl+Z** para desfazer. A ordenação é local e determinística. Sem modelo, há resumo e tabela simplificados.

## Pasta de notas (desktop)

**Menu → Pasta de notas…** abre um diálogo com a pasta atual e o botão que chama o seletor nativo. Cada arquivo `.md` no nível superior da pasta é uma nota; subpastas, arquivos ocultos e arquivos que não são UTF-8 são ignorados e nunca alterados. Antes da troca, o app conclui as gravações e oferece **Copiar**, **Abrir sem copiar** ou **Cancelar**. Copiar leva as notas atuais e imagens, incluindo as de outra pasta conectada, preservando os originais. Todos os conflitos são verificados antes da cópia: arquivos iguais podem ser reaproveitados; arquivos diferentes com o mesmo nome interrompem a operação. Falhas durante a cópia removem os novos arquivos criados por ela. A nova pasta só é ativada depois do sucesso. Um registro de migração permite recuperar uma interrupção na próxima abertura: a configuração identifica se a operação terminou; arquivos novos sem alterações externas são removidos quando a operação não terminou. O aplicativo aceita apenas uma instância por vez para evitar gravações concorrentes. Abrir sem copiar carrega as notas da pasta escolhida e mantém a anterior intacta; Cancelar não troca de pasta. **Usar o armazenamento do app** volta ao armazenamento anterior, que continua intacto.

O nome do arquivo segue o primeiro H1, como no resto do app. Quando o título é muito longo, apenas o nome do arquivo é abreviado; o título e o conteúdo da nota ficam completos. Nomes repetidos recebem sufixos numéricos. Excluir uma nota apaga o arquivo e a guarda na lixeira do app até ser excluída em definitivo; só a lixeira apaga arquivos (restaurar um backup nunca remove arquivos que ele não menciona). As gravações usam um arquivo temporário oculto.

### Alterações externas

O app verifica a pasta a cada poucos segundos e ao recuperar o foco, e só relê o que mudou:

- **Nota sem edições locais:** o texto do disco a substitui.
- **Arquivo novo:** vira uma nota (sem abrir aba).
- **Arquivo apagado:** a nota some, se não tinha edições locais.
- **Editada nos dois lados:** nada é sobrescrito. Um diálogo pergunta se mantém a sua versão, usa a do disco ou mantém as duas (a do disco vira uma cópia `nome (disk).md`). Se o arquivo foi apagado, a escolha é recriá-lo com a sua versão ou apagar a nota.

## Idioma

O idioma padrão é português (Brasil); **Menu → Idioma** alterna para English. A escolha fica nas preferências, junto do tema. As mensagens técnicas de erro do sistema (por exemplo, falhas de disco) aparecem no idioma original.

## Links internos

`[[Nota]]` abre uma nota pelo nome, sem diferenciar maiúsculas. `[[Nota|rótulo]]` mostra um texto alternativo e `[[Nota#Título]]` navega até um título. Notas ausentes oferecem criação com confirmação. No modo Padrão, clique no link ou use Ctrl/Cmd+Enter com o cursor nele. Na Leitura, clique no link. Links em código ou escapados são texto literal. Ao renomear uma nota pelo menu ou pelo H1, referências internas em notas e na lixeira são atualizadas.

## Atalhos

O menu **Atalhos de teclado** (e **Configurações → Atalhos**) lista as combinações. Nenhum atalho usa combinações reservadas por navegadores e webviews (Ctrl+Shift+I e Ctrl+Alt+I abrem as ferramentas de desenvolvimento; Ctrl+Shift+R recarrega sem cache), por isso renomear é F2 e a biblioteca de imagens é Ctrl+Shift+L. Ctrl+T, Ctrl+W e Ctrl+N pertencem ao navegador e só funcionam no app desktop. Use Ctrl no Windows/Linux ou Cmd no macOS.

| Ação                                              | Atalho                          |
| ------------------------------------------------- | ------------------------------- |
| Nova nota / buscar nota / buscar texto            | Ctrl+T / Ctrl+P / Ctrl+F        |
| Fechar aba / renomear / mover para lixeira        | Ctrl+W / F2 / Ctrl+Shift+Delete |
| Importar / exportar Markdown                      | Ctrl+O / Ctrl+E                 |
| Biblioteca de imagens                             | Ctrl+Shift+L                    |
| Paleta de comandos / configurações                | Ctrl+K ou Ctrl+Shift+P / Ctrl+,           |
| Backup / pasta de notas (desktop)                 | Ctrl+Shift+S / Ctrl+Shift+O     |
| Menu principal                                    | F10                             |
| Mostrar ou ocultar biblioteca                     | Ctrl+Alt+B                      |
| Padrão / Código / Leitura / Quadro                | Ctrl+Alt+1 / 2 / 3 / 4          |
| Status da tarefa na linha do cursor               | Alt+1 a Alt+5                   |
| Modo de foco                                      | Ctrl+Alt+F                      |
| Negrito / itálico / tachado                       | Ctrl+B / Ctrl+I / Ctrl+Shift+X  |
| Código em linha / link                            | Ctrl+` / Ctrl+Alt+K                 |
| Lista / citação                                   | Ctrl+Shift+8 / Ctrl+Shift+.     |
| Títulos H2 / H3 / H4                              | Ctrl+Shift+2 / 3 / 4            |
| Tabela / imagem / lista numerada                  | Ctrl+Shift+5 / 6 / 7            |
| Bloco de código                                   | Ctrl+Shift+crase                |
| Ajuda de atalhos                                  | Ctrl+Shift+/                    |
| Tamanho de texto: aumentar / diminuir / restaurar | Ctrl++ / Ctrl+- / Ctrl+0        |
| Tamanho de texto pelo mouse (sobre a nota)        | Ctrl + rolagem                  |

Os novos atalhos de títulos H2–H4, tabela, imagem, lista numerada e bloco de código funcionam nos modos Padrão e Código. No macOS, use **Cmd+Option+Shift** com a mesma tecla, preservando os atalhos do sistema para capturas. Títulos e listas se aplicam às linhas selecionadas; um título já no mesmo nível volta a ser texto. Tabela preserva o parágrafo selecionado e bloco de código envolve o texto selecionado. No título principal da nota, um novo bloco é inserido abaixo dele. Imagem abre o painel de inserção no Padrão e o seletor de arquivos no Código.

## Histórico local de alterações (desktop)

Em **Configurações → Histórico** (também pelo menu ou pela paleta, em **Histórico de versões**),
ligue o histórico, escolha por quanto tempo guardar (7, 30 ou 90 dias) e o espaço máximo
(20, 50 ou 100 MB). A mesma tela lista as versões da nota aberta, com horário, origem, texto
removido e inserido e alertas de remoção grande ou colagem sem gesto.
**Restaurar esta versão** recupera o texto e registra a restauração como outra alteração.
Há botões para limpar o histórico da nota ou de todas as notas.

O histórico fica em `<app_data_dir>/history/`, fora do vault. Os diários JSONL são
compactados nos dias seguintes; cópias completas usam gzip e SHA-256 para não repetir conteúdo.
Por padrão o limite é de 30 dias ou 20 MB, preservando a última cópia de abertura de arquivos externos.
Essa cópia protegida pode exceder os limites até outra abertura substituí-la.

O histórico começa desligado, inclusive para preferências antigas sem essa opção. Para usá-lo,
ative **Guardar histórico neste dispositivo** na tela de histórico. A escolha fica salva.
Com a captura desligada, o app não prepara transações nem calcula diferenças para o histórico.

Com a captura ligada, os envios aguardam dois segundos sem alterações, com envio em até dez
segundos durante digitação contínua. O salvamento das notas não aguarda esses envios. Abrir o
histórico ou fechar a janela força o envio pendente. A limpeza completa roda ao iniciar,
uma vez por dia ou ao ultrapassar o limite de espaço, sem reler todos os diários a cada acréscimo.

A tela permite desligar a captura e apagar o histórico de uma nota ou de todas as notas.
O histórico contém textos apagados, inclusive dados sensíveis. Ele não faz parte do backup
exportado nem é sincronizado pelo app. Falhas no histórico mostram um aviso por sessão e não
impedem o salvamento das notas. A versão web não oferece histórico nesta entrega.
