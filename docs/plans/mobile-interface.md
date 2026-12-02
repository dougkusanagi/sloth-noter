# Plano: interface Android

> Prioridade entre frentes e etapa ativa: [fila central](prioridades.md). Este plano mantém
> os detalhes da sua frente; seu próximo passo só entra quando ela estiver ativa na fila.

Tipo: tarefa

## Objetivo

Ordem fixa:

1. **Usabilidade básica no Android** (A1–A4).
2. **Sincronização** desktop ↔ celular por servidor próprio no Cloudflare (S1–S4), para começar a
   testar com dados reais ([ADR 0009](../adr/0009-sincronizacao-por-servidor-proprio.md)).
3. **Restante da paridade** com o desktop (A5–A19).
4. **Ideias novas só do mobile** (Parte B).
5. **Ideias novas para as duas plataformas** (Parte C).

O **que** fazer está em [requisitos mobile](../plano-mobile.md); este arquivo é a única
fonte de **ordem interna e estado das etapas Android**. A [fila central](prioridades.md)
define quando esta frente fica ativa. Se os dois divergirem, os requisitos valem para o
escopo e este plano vale para o andamento; corrija a divergência no mesmo commit.

## Como trabalhar (para o agente)

1. Leia `AGENTS.md`, `MEMORY.md`, os [requisitos](../plano-mobile.md) e este plano.
2. Confira primeiro a [fila central](prioridades.md). Quando a frente Android estiver ativa,
   pegue a **primeira etapa não marcada** da fila cujas dependências estão feitas. Não pule etapas
   nem adiante itens de outra etapa, salvo pedido explícito do usuário. A fila abaixo já está na
   ordem do objetivo. Não comece a Parte B antes do critério da seção 4.3 dos requisitos, nem a
   Parte C antes de concluir a Parte B.
3. Faça uma etapa por pedido. Se a etapa for grande, divida em incrementos com commit próprio e
   registre a divisão aqui antes de começar.
4. Em cada commit, siga o `AGENTS.md`: incremente a versão (`package.json`, `src-tauri/Cargo.toml`,
   `src-tauri/Cargo.lock`), adicione o changelog e consolide em `changelog/X.Y.Z.md` no mesmo
   commit, inclusive em commits só de documentação ou testes. Para mudança visual, inclua captura
   em `public/changelog/`.
5. Antes do commit, rode os testes afetados. Ao fechar a etapa, rode a suíte completa da seção 7
   dos requisitos e confira capturas em 320/390 dp e desktop.
6. Ao fechar a etapa: marque a caixa, atualize a linha da matriz de paridade (estado e teste que
   cobre), acrescente à lista "Validação no aparelho" o que ficou sem verificar e atualize o
   "Próximo passo".
7. **O aparelho não bloqueia a fila.** Uma etapa fica concluída com código e testes no navegador
   (e emulador, se houver). O que exige aparelho vai para a lista de validação. Não marque
   aprovação nativa sem evidência. Antes de dizer que não há aparelho, rode `adb devices`.
8. Decisão difícil de reverter: escreva ADR na mesma entrega. Ajustes reversíveis de UI ficam
   registrados neste plano.

## Estado atual (conferido no código em 2026-11-07)

- `src/mobile/mobile-shell.jsx` usa `useNotesStore`, `usePrefs` e a persistência existente.
  Regras de títulos, nomes e referências wiki são compartilhadas por `src/mobile/note-actions.js`;
  não há um registro único de ações entre as cascas.
- Navegação: `nav-stack.js` + `use-navigation.js`, com telas Notas, Tarefas, Imagens, Nota,
  Lixeira, Configurações (`prefs`) e Novidades (`settings`). Rota sem texto em `sessionStorage` e
  `localStorage`.
- Notas: busca por título e texto com trecho, buscas recentes, fixadas, recentes por abertura,
  toque longo, deslizar para lixeira com desfazer, renomear, compartilhar texto e `.md`.
- Nota: abre em Ler; Editar usa o `VisualEditor` compartilhado (a barra de seleção flutuante é
  ocultada pelo CSS mobile). Não há barra de formatação, modo Código nem busca em edição. Leitura
  tem buscar na nota e recolher seções. Quebra de linha global e por nota.
- Tarefas: `TasksLibrary` com localizar o trecho e desfazer a conclusão.
- Imagens: galeria das imagens referenciadas, com a nota de origem. Inserir imagem por arquivo no
  editor (`addMobileImages`).
- Configurações: idioma, tamanho do texto, backup (exportar e restaurar), Novidades, Recriar
  página de ajuda e Sobre, com o mesmo componente do desktop. Mais opções: tema, Lixeira,
  Configurações, quebrar linhas, Novidades. A Lixeira tem Esvaziar com confirmação.
- Android: insets e estados do teclado publicados pelo Kotlin; ícones das barras pelo tema
  (`SlothSystem.setDarkBars`); atalho "Nova nota" e receber texto (`SlothSystem.takeAction`,
  `takeSharedText`); compartilhar por `SlothShare`. O callback de voltar da `MainActivity` fica
  ativo só quando a casca web informa, por `SlothSystem.setBackEnabled`, que há folha, tela ou
  gravação pendente para resolver.

## Concluído

Códigos antigos entre parênteses, para ligar com commits e changelogs.

- [x] Base: hooks extraídos, casca e projeto E2E mobile, insets, fixture IME (ADR 0003), núcleo de
      navegação, persistência, lista, busca, criação, leitura, edição visual inicial, Tarefas,
      imagens referenciadas, Novidades.
- [x] Toque longo e renomear, alvos de 48 dp (2.1).
- [x] Deslizar para lixeira com desfazer (2.2).
- [x] Compartilhar texto (2.3). Aparelho: abrir e cancelar o seletor verificados.
- [x] Folha de ações da nota (3.1).
- [x] Localizar tarefa e desfazer conclusão (3.6).
- [x] Lixeira e Configurações (5.5).

## Fila — 1. Usabilidade básica no Android

Os códigos `P#` são linhas da matriz de paridade (requisitos, seção 4). Usabilidade básica é
criar, achar, ler, editar com formatação e não perder dados.

- [x] **A1 — Sobre, Configurações e Lixeira completas.** P10, P12, P14, P17.
      Faz: seção Sobre compartilhada com o desktop (requisitos 5.12), Idioma, Recriar página de
      ajuda e Esvaziar lixeira com confirmação. Reutiliza `i18n.js`, `welcome.js`, ações de
      lixeira de `notes.js`. Decidir a decisão em aberto 6 (modo ao abrir) com o usuário ou
      manter Ler.
      Pronto: versão exibida igual à de `package.json` no desktop, na web e no APK; idioma muda na
      hora sem chaves expostas; E2E das quatro ações; Novidades conferida. Feito em 0.7.0: o
      componente `src/components/about-panel.jsx` lê `getVersion()` no Tauri e o `package.json` no
      build web; idioma, Sobre, Recriar página de ajuda e Esvaziar lixeira cobertos por E2E. A
      decisão 6 (modo ao abrir) permanece em aberto e a nota existente continua abrindo em Ler.
- [x] **A2 — Retorno, recuperação e voltar preditivo** (2.4, restante). Problemas 5, 7, 25.
      Faz: prioridade camada → teclado → tela → saída; aviso na raiz com gravação pendente ou
      falha; ponte que ativa o callback de voltar só quando há algo para desempilhar (requisitos
      3.4); distinguir recarga, recriação do WebView e reinício.
      Pronto: unitários e E2E com ponte simulada; casos de aparelho na lista de validação.
      Feito em 0.8.0: `backEnabled` decide a ponte por folha, tela, gravação pendente ou falha;
      `SlothSystem.setBackEnabled` só mantém o callback nativo ativo nesses casos, e o manifesto
      ativa o voltar preditivo. Ao sair, o app avisa que está salvando, mantém-se aberto na falha
      e oferece tentar de novo. Unitários cobrem a ponte, o aviso e a falha; E2E cobre a ponte
      simulada. Recarga, recriação do WebView e reinício seguem cobertos por `nav-stack.js`.
- [x] **A3 — Ciclo de vida, IME e gravação** (4.1). P18, P19, P25; problemas 6, 12, 14, 17.
      Faz: envio em `hidden` e `pagehide`; mensagens e recuperação separadas para nota e
      histórico; ações de backup na falha de gravação; baixar originais com dados corrompidos;
      medir viewport e IME sem dupla redução; preservar o editor na composição.
      Pronto: testes de falha independentes (requisitos 3.5); pares, colar inteligente e
      continuação de listas conferidos com o perfil Android.
      Feito em 0.8.1: `src/mobile/lifecycle.js` envia notas e histórico em `hidden` e
      `pagehide`, com a fila de gravação aguardada; a falha do histórico continua em faixa
      própria, sem aparecer como falha da nota. A faixa de erro de gravação oferece Tentar de
      novo e Baixar backup; a tela de dados corrompidos oferece baixar os originais e substituir
      só após confirmação em dois passos. O E2E Android cobre falha de gravação com backup,
      download e substituição de dados corrompidos, uma única redução pelo teclado, composição
      preservada, pares, colar inteligente e continuação de listas com Enter.
- [x] **A4 — Barra de formatação, Inserir e seleção** (4.3). P21–P24; problemas 13, 16, 19, 23.
      Depende de A3. Requisitos 5.6, exceto a linha "Modo Código", que entra em A5.
      Pronto: todas as ações do grupo por contexto; Inserir com miniaturas e as mesmas ações do
      `/`; copiar/recortar/colar na seleção; alvos de 48 dp em 320 dp e fonte 2×; teclado físico
      sem barra; composição preservada.
      Divisão em incrementos (A4.2 e A4.3 concluídas juntas no pedido de 2026-11-11): - [x] **A4.1 — Barra base e grupos de contexto:** componente `src/mobile/formatting-bar.jsx`
      sobre o teclado (52 dp), visível só em edição visual com IME aberto; grupos Texto
      (Aa · Lista · Tarefa · Link), Estilos (Aa), Seleção (Aa · Copiar · Recortar · Colar),
      Título (H1–H4 · ¶, com `insert-block.js` ampliado com H1 e ¶) e Lista (Desrecuar ·
      Recuar · Mover ↑ · Mover ↓ · Alternar tarefa); Desfazer e esconder teclado sempre;
      alvos de 48 dp; composição preservada; testes unitários e E2E.
      Refazer e grupos Tabela e Código concluídos na 0.9.0 (A4.2/A4.3).
      Feito em 0.8.5: lógica de contexto em `src/mobile/formatting-context.js` e clipboard em
      `src/clipboard-actions.js` (compartilhados com o editor); 4 testes unitários de contexto
      e 7 E2E em `e2e/mobile/formatting-bar.spec.js`; suíte mobile completa (93) passando.
      Os testes esperam a linha nova do Enter antes de digitar: no Chromium emulado como
      Android o CodeMirror resolve o Enter de forma assíncrona (padrão já usado em
      `navigation.spec.js`). Captura em `public/changelog/mobile-barra-formatacao.png`. - [x] **A4.2 — Folha Inserir:** botão ＋ Inserir abrindo folha com cartões e miniaturas;
      ações do menu `/` (insert-block.js) mais Tarefa, Divisor, Data de hoje e Link para
      nota; Imagem reaproveita o fluxo de imagens existente; Câmera fica para A13. - [x] **A4.3 — Grupos Tabela e Código e fechamento:** Célula ←/→, + Linha, + Coluna, ⋯
      (remover linha/coluna, alinhar); Tab, Linguagem, Copiar bloco, Quebrar linhas; teclado
      físico sem barra; capturas em 320/390 dp e fonte 2×; suíte completa; fechar A4.
      Decisão registrada em A4.1: o grupo do contexto rola na horizontal quando não cabe, em vez
      de mandar ações para uma folha em telas estreitas — mantém todas as ações com alvos de
      48 dp e sem custo de navegação; o comportamento vale para as três larguras de teste.

**Marco — usabilidade básica:** A1–A4 concluídas no navegador e suíte local completa passando.
Ao chegar aqui, comece a sincronização.

## Fila — 2. Sincronização

Requisitos na seção 11 dos [requisitos](../plano-mobile.md#11-sincronização); decisão no
[ADR 0009](../adr/0009-sincronizacao-por-servidor-proprio.md). Depende do marco (A3 é obrigatória:
a gravação local precisa ser confiável antes de sincronizar).

- [x] **S1 — Protocolo e decisões.** Fechar as decisões em aberto da seção 11.8 e registrar o
      protocolo num ADR próprio: formato no servidor, base comum por nota, conflitos, exclusões,
      imagens entre plataformas, armazenamento da chave e criptografia.
      Pronto: ADR aceito pelo usuário; testes de contrato da API (casos de sucesso, 409, 401, 429)
      escritos antes da implementação.
      Feito em 0.10.5: ADR 0018 aceito em 2026-11-13 (decisão delegada pelo usuário). API
      independente de armazenamento em `server/api.js`, armazenamento em memória em
      `server/memory-store.js` e 11 testes de contrato em `server/contract.test.js`, que
      rodam em `bun run test`. Nada é implantado e o app ainda não sincroniza.
- [x] **S2 — Servidor de referência.** `server/` com Worker + D1 + R2, testes locais
      (`wrangler dev`/Miniflare), script de implantação e guia de instalação no README.
      Pronto: testes de contrato passam no servidor local; implantação no plano grátis conferida;
      `docs/architecture.md` atualizado com o novo componente.
      Feito em 0.10.6: `server/worker.js` + `server/cloudflare-store.js` (D1 com escrita em uma
      instrução, R2 confere o SHA-256); o mesmo `contract()` roda em memória e em D1/R2 via
      Miniflare (21 testes em `bun run test`); `wrangler dev` local conferido com curl. Guia e
      limites do plano grátis no README. A implantação real na conta do usuário não foi feita:
      depende de login no Cloudflare. Envelope de nota limitado a 1,5 MB (linha D1 de 2 MB).
- [x] **S3 — Motor e desktop.** `src/sync/` puro e testado; Configurações → Sincronização no
      desktop; estados visíveis; primeira sincronização com prévia; pasta de notas respeitada.
      Pronto: unitários do motor (mesclagem, conflito, exclusão, imagens, primeira sincronização);
      E2E desktop com servidor local; texto local nunca perdido em falha de rede ou de servidor.
      Divisão em incrementos (registrada em 2026-11-13):

  - [x] **S3.1 — Criptografia e mesclagem:** `src/sync/crypto.js` (Web Crypto, ADR 0019) e
        `src/sync/merge.js` (três vias por linha, conflitos em blocos), com testes. Feito em
        0.10.7.
  - [x] **S3.2 — Cofre de chaves:** `src/sync/vault.js` escolhe o cofre e prova que funciona
        (`probeVault`) antes de oferecer a sincronização. Desktop: `src-tauri/src/secrets.rs`
        com a crate `keyring` (só a entrada `sync`; ida e volta no Secret Service do Linux
        conferida com `cargo test -- --ignored`). Android: `SecretsBridge.kt` cifra o valor
        com chave AES do Keystore. Web: sem cofre, sincronização desligada. Feito em 0.10.8.
        No aparelho (SM-S921B, APK debug, 2026-11-13): contexto seguro, AES-GCM, `SlothSecrets`
        grava/lê/apaga, valor persiste após reiniciar e nome não permitido é recusado.
  - [x] **S3.3a — Motor de notas:** `src/sync/client.js` (contrato HTTP, sem seguir
        redirecionamentos, http só para localhost) e `src/sync/engine.js` (`runSync` puro:
        recebe, mescla e envia; exclusões; editado aqui e excluído lá vira nota nova; falha de
        rede não toca no texto local; `previewFirstSync`). 9 testes contra `server/api.js` em
        memória. Feito em 0.10.9.
  - [x] **S3.3b — Imagens:** adaptador `images` (`read`/`write` de `assets/...`) no
        `runSync`; blob cifrado sobe antes da revisão e o manifesto vai cifrado no payload;
        ao receber, todos os blobs são baixados e verificados antes de aplicar a nota; caminho
        fora de `assets/` é recusado; `state.blobs` evita cifrar de novo. Imagens `data:` seguem
        no texto. 4 testes. Feito em 0.10.10.
  - [x] **S3.4 — Tela no desktop:** Configurações → Sincronização (`sync-panel.jsx`,
        `use-sync.js`): criar ou digitar a chave de recuperação, prévia, estados, Sincronizar
        agora e Desligar; sincroniza ao abrir e a cada 5 min. Estado no documento (ADR 0020).
        CORS no servidor. E2E `e2e/sync.spec.js` com dois aparelhos e a API real em memória.
        Feito em 0.11.0. Imagens no desktop usam `image_read`/`image_write`; não conferido
        com o app Tauri real nem com o Worker implantado.

- [x] **S4 — Android e teste ponta a ponta.** Mesma tela no celular; sincronizar ao abrir, ao
      voltar ao primeiro plano, após gravar e por botão.
      Feito em 0.12.0 (código base): `useSync` na casca mobile, painel em Configurações,
      sincroniza ao voltar ao primeiro plano e 15 s após editar (também no desktop); rodada sem
      mudanças não grava. E2E `e2e/mobile/sync.spec.js`. Worker implantado. Em 2026-11-16 o celular real (APK 0.14.0 via adb)
      configurou a sincronização (chave antiga), baixou 45 notas e enviou as suas, e uma nota criada no celular
      chegou ao servidor e foi decifrada no PC.
      Validado no navegador em 2026-11-24 (0.37.1): `e2e/sync.spec.js` e `e2e/mobile/sync.spec.js`
      (7 testes passando contra `server/accounts.js` + `server/api.js` reais em memória) cobrem
      conta única (ADR 0024 e ADR 0031), edição da mesma nota nos dois sentidos (desktop ↔ celular),
      conflito na mesma linha preservando ambas as versões, lixeira, restauração, exclusão definitiva,
      falha de rede com preservação do texto local e retomada, recuperação por chave e imagem inserida
      no celular sincronizada como blob cifrado (`/v1/blobs/`) e exibida no desktop. O Worker remoto
      (`https://sloth-note-sync.dl-aguiar.workers.dev/v1/sessions`) responde `400 {"error":"bad_request"}`,
      confirmando que as rotas de contas estão publicadas. Sem aparelho Android conectado (`adb devices`
      vazio em 2026-11-24); validação nativa com conta única no desktop Tauri e no APK real registrada
      em "Validação no aparelho (pendente)".

## Fila — 3. Restante da paridade

- [x] **A5 — Modo Código** (4.2). P20. Depende de A3 e A4.
      Decisão 3 registrada: CodeMirror sem decorações na mesma instância (`modeCompartment` em
      `src/visual-editor.jsx`) em vez de `textarea` separado, preservando texto, seleção,
      desfazer/refazer e composição IME ao alternar entre Visual e Código, sem alterar o editor
      desktop. Preferência salva por nota (`prefs.mobileCodeNotes`), fonte mono,
      `autocapitalize="off"`, `spellcheck="false"`, entrada pela folha de ações da nota e pelo
      cabeçalho de edição, barra de símbolos com `Tab`, `#`, `-`, `[ ]`, `|`, `` ` ``, `*`,
      **Desfazer**, **Refazer** e **Esconder teclado**.
      Feito e validado no navegador em 2026-11-24 (0.38.0): `e2e/mobile/navigation.spec.js`
      (`code mode keeps the editor, selection and undo history across mode changes`) cobre entrada
      pela folha da nota, atributos do editor puro, preservação de seleção/desfazer/refazer entre
      modos, barra de símbolos/ações, esconder teclado, isolamento por nota e recarga em leitura sem
      abrir teclado. Validação de composição/IME no APK registrada em "Validação no aparelho".
- [x] **A6 — Buscar e comandos.** P2, P3. Requisitos 5.9.
      Feito e validado no navegador em 2026-11-24 (0.39.0): folha `src/mobile/command-sheet.jsx`
      aberta pelo botão **Buscar e comandos** no cabeçalho ou por `Ctrl+P` / `Ctrl+Shift+P` com
      teclado físico; busca por nome e texto com trecho, contagem de ocorrências e abertura na 1ª
      ocorrência (`ReadingFind` pré-preenchido, também nos resultados da lista Notas); prefixo `>`
      com ações da tela atual (ocultando ações de nota quando nenhuma está aberta); prefixo `#` com
      títulos da nota aberta ou de todas as notas; criação rápida de nota quando não há resultados;
      fechamento por `Escape`/Voltar. Coberto por `e2e/mobile/commands.spec.js`.
- [x] **A7 — Grupos e ordenação da lista.** P4.
      Faz: mostrar os grupos do desktop (recolhíveis), ordenação recentes/alfabética e mover de
      grupo pela folha de ações. Reutiliza o modelo de grupos de `note-list.jsx` sem mudar o
      desktop.
      Pronto: grupos criados no desktop aparecem iguais; busca mostra só grupos com resultado.
      Concluída no navegador em 2026-11-24 (`e2e/mobile/groups.spec.js`, 2/2 aprovados; mutação compartilhada `setNoteGroupDocument` em `src/document-mutations.js`).
- [x] **A8 — Notas abertas.** P6. Requisitos 5.10.
      Pronto: abrir, trocar e fechar notas abertas; posição e modo por nota; `openIds` igual ao
      desktop após recarga.
      Concluída no navegador em 2026-11-24 (`e2e/mobile/open-notes.spec.js`, 1/1 aprovado; mutações compartilhadas `closeOpenNoteDocument` e `closeOtherOpenNotesDocument` em `src/document-mutations.js`).
- [x] **A9 — Ações de documento.** P16, P26–P31.
      Faz: buscar e substituir em edição; Informações (palavras e caracteres por
      `text-statistics.js`); recolher/expandir todas; mover seção (`section-move.js`); conferir
      quebra e recolher por bloco de código no toque.
      Pronto: E2E de cada ação, com desfazer onde o desktop tem.
      Concluída no navegador em 2026-11-24 (`e2e/mobile/document-actions.spec.js`, 2/2 aprovados; `src/mobile/editor-find.jsx`).
- [x] **A10 — Leitura: concluir interações** (3.2). P32, P33.
      Faz: conferir destinos `[[Nota#Título]]`, criar nota ausente, links externos e progresso de
      seções em 320 dp. Buscar na nota e recolher seções já existem.
      Pronto: retorno e contexto preservados; sem abrir teclado.
      Concluída no navegador em 2026-11-24 (`e2e/mobile/reading-interactions.spec.js`, 1/1 aprovado em 320 dp).
- [x] **A11 — Tabelas** (3.3 → 3.4 → 3.5 → 4.4). P34. Requisitos 5.4. Decisões 1 e 4 registradas (padrão tabela com alternador para cartões por bloco, sem IDs no Markdown).
      Concluída no navegador em 2026-11-24: barra com contagem de linhas/colunas, alternador Ver cartões / Ver tabela independente por bloco (inclusive tabelas idênticas), cabeçalho e 1ª coluna fixos, tela cheia com retorno ao ponto, e grade até 6 × 6 em Inserir → Tabela (`e2e/mobile/tables.spec.js`, `e2e/mobile/formatting-bar.spec.js`).
- [x] **A12 — Colunas.** P35. Requisitos 5.5. Decisão 5 registrada (pilha vertical em largura compacta < 600 dp com separador e rótulo de coluna; lado a lado em ≥ 600 dp).
      Concluída no navegador em 2026-11-24: pilha vertical em 320 dp, lado a lado em 840 dp, barra contextual de colunas com Adicionar coluna, Remover coluna preservando conteúdo e Mover para a coluna com desfazer (`e2e/mobile/columns.spec.js`, `src/columns.js`).
- [x] **A13 — Imagens** (4.5 e 5.4). P36, P37. Requisitos 5.8.
      Concluída no navegador em 2026-11-24: filtro Todas / Sem uso, botão Câmera abrindo seletor "Inserir em qual nota?" (ou Nova nota), folha de detalhe com Notas que usam, Inserir em uma nota e Excluir removendo referências (`e2e/mobile/images.spec.js`).
- [x] **A14 — Arquivos** (5.1 restante e 5.2). P38, P39.
      Concluída no navegador em 2026-11-24: compartilhar `.md`, exportar `.md` (`saveTextFile`), importar `.md` com nome único, backup completo com imagens e restauração com prévia (`src/mobile/mobile-shell.jsx`, `src/mobile/backup-panel.jsx`).
- [x] **A15 — Histórico de versões** (5.3). P40.
      Concluída no navegador em 2026-11-24: `HistoryPanel` integrado em Configurações mobile com ativação explícita, retenção, limpeza, restauração e aviso separado de falha (`e2e/mobile/history.spec.js`).
- [x] **A16 — Classes de janela e teclado físico.** P7, P41–P43; problema 26. Requisitos 8.
      Concluída no navegador em 2026-11-24: barra inferior vira trilho lateral em largura média/expandida (600/840 dp) sem perder rota nem conteúdo; atalhos `Ctrl+P`, `Ctrl+Shift+P` e `Ctrl+F` (`e2e/mobile/window-classes.spec.js`).
- [x] **A17 — Status de tarefas e Quadro.** P44. ADRs [0004](../adr/0004-status-de-tarefas-no-checkbox.md)–[0006](../adr/0006-modo-quadro.md) e [0041](../adr/0041-preferencia-do-quadro-em-preferences.md),
      feitos em 2026-11-16 e validados com a preferência de datas em 2026-11-17: Quadro compacto com
      abas por status e menu do cartão (`e2e/mobile/task-board.spec.js`). Falta conferir em aparelho real.
- [x] **A18 — Polimento nativo** (6.1–6.4). Problemas 2, 4, 8–11, 20, 24.
      Concluída no navegador em 2026-11-24: ícones das barras (6.1), arraste de folhas com proteção contra teclado aberto e rolagem interna (6.2). TalkBack, escala 1,3×/2× e matriz física permanecem na lista "Validação no aparelho (pendente)".
- [x] **A19 — Integração Android** (7.1–7.3). P45, P47.
      Decisão 2 registrada: receber arquivos `.md` como cópia interna (preservando ADR 0001).
      Concluída no navegador em 2026-11-24: receber texto, atalho "Nova nota" e ponte `takeOpenedFile` em `src/mobile/use-native-actions.js`. Em 2026-11-30 a ponte nativa foi implementada (`MainActivity.kt`/`ExternalFiles.kt`) e "Abrir com" passou a editar o arquivo no local (ADR 0055).

## Fila — Parte B: ideias novas só do mobile

Começa só com o critério da seção 4.3 dos requisitos cumprido. Ordem e detalhes nas seções 9.1 e
9.2 dos requisitos: B1, B2 → B8, B9, B10 → B16 (modelos de nota ao criar, pedido do usuário em
2026-11-09: Tarefas, Tabelas e outros) → B11–B14 → B3 → B15 → B4–B7, B17 (essas exigem ADR).

- [x] **B1 — Transições compartilhadas** (0.45.0): `src/mobile/view-transition.js` com View Transitions API ao abrir notas, respeitando `prefers-reduced-motion` e com fallback instantâneo (`src/mobile-platform.test.js`).
- [x] **B2 — Háptica com significado** (0.45.0): `src/mobile/haptics.js` + ponte nativa `SlothSystem.haptic(kind)` em `MainActivity.kt` (`HapticFeedbackConstants`, respeitando a configuração de vibração do sistema), disparada no limite do gesto de exclusão (`SwipeNoteRow`) e na conclusão de tarefas (`TasksLibrary`) (`src/mobile-platform.test.js`).
- [x] **B8 — Barra de comando puxada do topo** (0.46.0): arrastar o cabeçalho para baixo abre a folha **Buscar e comandos** (`src/mobile/header-gestures.js`, `src/mobile/mobile-shell.jsx`, `src/mobile-platform.test.js`).
- [x] **B9 — Notas abertas como baralho** (0.46.0–0.46.3): deslizar o cabeçalho na horizontal (longe das bordas e sem seleção ativa) alterna entre as notas abertas (ou lista) substituindo a rota na pilha para que Voltar retorne à lista (`src/mobile/header-gestures.js`, `src/mobile/mobile-shell.jsx`, `src/mobile-platform.test.js`).
- [x] **B10 — Gestos de estrutura no editor** (0.47.0): deslizar item de lista recua/desrecua (`listIndentChanges`) e deslizar parágrafo para a direita transforma em tarefa (`blockEdit`), gerando o mesmo Markdown e desfazer dos botões da barra (`src/mobile/editor-gestures.js`, `src/mobile/mobile-shell.jsx`, `src/mobile-platform.test.js`).
- [x] **B16 — Modelos de nota ao criar** (entregue em 0.19.0 / confirmado em 0.47.0): notas novas exibem os botões "Começar com" (`TemplateStarters`) abaixo do título e a folha Inserir inclui "Modelo…", mantendo criação sem modelo em um toque.
- [x] **B11 — Régua de títulos** (0.48.0): trilha lateral a 28 px da borda (`> 24 dp`) em modo Leitura exibe o nome do título H2+ atual, vibra (B2) a cada mudança de seção e rola até a seção (`src/mobile/heading-ruler.jsx`, `src/mobile/reading-zoom.js`).
- [x] **B12 — Zoom semântico por pinça** (0.48.0): alterna entre Completo → Esboço → Só títulos tanto por pinça sem bloquear zoom de acessibilidade quanto pelo botão na folha de ações da nota (`src/mobile/reading-zoom.js`, `src/mobile/mobile-shell.jsx`, `src/mobile/mobile.css`).
- [x] **B13 — Lupa de tabela** (0.49.0): toque longo em uma célula no modo Leitura abre um cartão flutuante com `cabeçalho: valor` de todas as colunas da linha, fechando por Voltar/Escape/Fechar (`src/markdown.jsx`, `src/mobile/mobile.css`).
- [x] **B14 — Trackpad estrutural** (0.49.0): controle dedicado na barra de formatação (`touch-action: none`) desliza o cursor bloco a bloco Markdown sem conflitar com a rolagem da barra (`src/mobile/structural-trackpad.js`, `src/mobile/formatting-bar.jsx`, `src/mobile-platform.test.js`).
- [x] **B3 — Bloco nas Configurações rápidas** (0.49.0): `NewNoteTileService` (`TileService`) registrado no `AndroidManifest.xml`, reutilizando `dev.slothnote.app.NEW_NOTE` com app aberto ou fechado.
- [x] **B15 — Quadro com gestos** (0.50.0): no modo compacto do Quadro, deslizar a área da coluna troca de coluna como carrossel e deslizar um cartão move a tarefa para a coluna seguinte/anterior com vibração, usando o mesmo `moveCardToColumn` do menu (`src/mobile/board-gestures.js`, `src/components/task-board.jsx`, `src/mobile-platform.test.js`).
- [x] **B4 — App de notas do sistema (`ROLE_NOTES`)** (0.51.0–0.52.0): [ADR 0045](../adr/0045-app-de-notas-do-sistema-role-notes.md); `QuickNoteActivity` isolada para `ACTION_CREATE_NOTE` na tela de bloqueio com compositor nativo em branco sem leitura de notas existentes e fila privada `PendingNotesStore` ingerida de forma idempotente após confirmar gravação (`src/mobile/pending-notes.js`, `src/mobile/use-native-actions.js`, `src/mobile/mobile-shell.jsx`, `src/mobile-platform.test.js`, `e2e/mobile/notes-role.spec.js`), além de seção **Sistema** em Configurações no Android 14+ para pedir `RoleManager.ROLE_NOTES`. Em `0.52.0`, `NewNoteTileService` (B3) também passou a abrir `QuickNoteActivity` quando o aparelho está bloqueado.
- [x] **B5 — Widget de lista fixada** (0.53.0): [ADR 0046](../adr/0046-widget-de-lista-fixada.md); `PinnedTasksWidgetProvider` e `WidgetTasksStore` no Android exibem até 8 tarefas de uma nota fixada, permitem marcar/desmarcar sem abrir o app e abrem a nota ao tocar no título; no lado web, `src/mobile/widget-tasks.js` publica o snapshot e aplica os toggles pendentes usando `applyStatus` de `src/tasks.js` na fila de gravação (`src/mobile/use-native-actions.js`, `src/mobile/mobile-shell.jsx`, `src/mobile-platform.test.js`).
- [x] **B6 — Caneta** (0.54.0): escrita à mão convertida em texto onde o WebView suportar (`isAutoHandwritingEnabled = true` no WebView da `MainActivity` e nos campos da `QuickNoteActivity` no Android 14+, sem criar formato de desenho); `src/mobile/stylus.js` e `src/mobile/editor-gestures.js` impedem que traços de caneta acionem gestos de deslizar e posicionam o cursor no ponto tocado (`src/mobile/mobile-shell.jsx`, `src/mobile-platform.test.js`).
- [x] **B7 — IA no aparelho (opcional)** (0.55.0): [ADR 0047](../adr/0047-ia-no-aparelho-mobile.md); desligada por padrão (`prefs.mobileOnDeviceAi`), oculta quando `SlothSystem.getOnDeviceAiState()` não retorna `'available'`, com ações **Resumir com IA** e **Revisar com IA** exibidas como sugestão editável antes de alterar a nota (`src/mobile/on-device-ai.js`, `src/mobile/mobile-shell.jsx`, `MainActivity.kt`, `src/mobile-platform.test.js`).
- [x] **B17 — Captura por câmera com OCR local** (0.56.0): [ADR 0048](../adr/0048-captura-camera-ocr-local.md); ponte sob demanda (`SlothSystem.isLocalOcrSupported` / `captureTextOcr`) mantendo zero peso extra no APK base, conversor puro `src/mobile/ocr-markdown.js` (Texto, Lista e Tabela) e folha de prévia editável antes de inserir (`src/mobile/mobile-shell.jsx`, `MainActivity.kt`, `src/mobile-platform.test.js`).

## Depois deste plano — Parte C: ideias para as duas plataformas

Começa só depois da Parte B. As propostas C1–C6 (seção 9.3 dos requisitos) mudam desktop e
celular e têm documentos próprios; cada uma recebe plano de tarefa próprio quando for aprovada.
A sincronização pelo servidor próprio não espera a Parte C: ela está na fila 2, acima.

## Validação no aparelho (pendente)

- S3.2: o valor some após restaurar backup em outro aparelho. No AppImage e no NSIS,
  `crypto.subtle` existe e o cofre funciona (Windows Credential Manager ainda não conferido).
- S4 (nativo real): testar conta única com e-mail e senha (ADR 0024/0031) no desktop Tauri real
  e no APK Android real contra o Worker publicado — edição nos dois sentidos, conflito, lixeira,
  restauração, exclusão definitiva e imagem inserida no celular aparecendo no desktop. Desligar
  chaves antigas só após confirmar que todos os aparelhos migraram (README).

Itens que o navegador e o emulador não comprovam. Registre ambiente e resultado ao verificar.

- Insets: primeiro frame, recriação do WebView, laterais e finais; teclado flutuante e dividido.
- IME (ADR 0003): Gboard em português, SwiftKey, Samsung Keyboard, ditado, versões de WebView,
  animações ativadas.
- Retorno: gesto e 3 botões; raiz com gravação pendente/falha; prévia do voltar preditivo.
- Morte do processo durante a escrita e reabertura.
- Compartilhar: envio concluído a um app de destino; caminho de falha da ponte; conteúdo do `.md`
  recebido.
- Receber texto de um app real; textos muito grandes; falha de gravação logo após receber.
- Atalho "Nova nota" por toque longo real no ícone do launcher, com teclado aberto no retorno.
- Arrastar folha com teclado aberto, rolagem interna e gesto do sistema.
- Links externos e destinos de títulos.
- Rotação em aparelho físico, janela dividida, teclado em paisagem.
- Backup: download e seletor de restauração no WebView.
- A17: toque longo no checkbox de tarefas, abas do Quadro e mudança de status/seção pelo menu do
  cartão no APK instalado.
- A5: alternância Visual ↔ Código durante composição ativa de IME real (Gboard/Samsung Keyboard) e
  barra de símbolos/Desfazer/Refazer/Esconder teclado no APK instalado.
- A3: envio de notas e histórico ao sair com morte real do processo e gravação nativa lenta; falha
  de gravação e de histórico no WebView com as ações de backup; dados corrompidos baixados e
  substituídos no aparelho; retomada do editor após composição real do teclado.
- B4 (`ROLE_NOTES`): definir o Sloth Note como app de notas padrão em Configurações → Sistema no
  Android 14+, acionar `ACTION_CREATE_NOTE` com a tela bloqueada e desbloqueada, verificar
  `QuickNoteActivity` isolada (sem exibir notas existentes), escrita por caneta e importação ao
  desbloquear.
- B5 (Widget de lista fixada): adicionar o widget **Tarefas fixadas** à tela inicial no APK real,
  marcar e desmarcar tarefas com o app fechado e aberto, verificar que o Markdown e as datas de
  conclusão ficam idênticos e que tocar no título abre a nota fixada.
- B6 (Caneta): escrever à mão com stylus real no editor e na `QuickNoteActivity` em aparelho
  Android 14+ compatível, confirmando que o texto convertido entra na posição do cursor sem
  acionar gestos de deslizar.

## Evidências registradas

- A4.2/A4.3 (0.9.0): Inserir, link para nota, cancelamento, seletor de imagem,
  adicionar e alinhar coluna, linguagem, recuo, cópia e quebra de linhas de código
  cobertos em `e2e/mobile/formatting-bar.spec.js`. Inspeção em 320/390 px,
  fonte 2× e desktop; Novidades e imagem offline conferidas nas duas interfaces.
  Validação final: 376 testes JS, 43 Rust e 481 E2E passaram; lint,
  formatação, versão e build web aprovados.
  Câmera permanece em A13; aparelho não conectado no ADB nesta entrega.
  O teste da tarefa lateral usa clique com espera de estabilidade e confere o
  Markdown salvo, pois o CodeMirror recria o checkbox após a edição.

- 2026-10-23, revisão: 300 testes JS, 39 Rust, 307 E2E (26 mobile).
- 2.1 (2026-10-23): 301 JS, 39 Rust, 310 E2E (29 mobile); capturas em 320 px com fonte 2× e
  desktop; renomeação valida vazio, inválido e repetido e atualiza referências wiki.
- 2.2 (2026-10-23): 301 JS, 39 Rust, 315 E2E (34 mobile) com `--workers=1`; eventos reais de toque.
  Rodadas anteriores com falhas desktop de foco em paralelo não valeram como aprovação.
- 2.3 (2026-11-02 a 06): emulador Android 36 x86_64 (APK debug arm64, SDK 36, NDK 27, JDK 21) abriu
  a folha e voltou sem erro; Samsung SM-S921B com Android 17 abriu e cancelou o seletor;
  alinhamento ARM64 de 16 KB confirmado por `llvm-readelf`. Entrega 0.4.0: 348 JS, 43 Rust e 410
  E2E (dois workers, uma repetição permitida, todos na 1ª tentativa).
- 2.4 parcial (0.5.4): rota em `localStorage`; no emulador, Voltar fechou a folha e saiu na raiz; a
  tela Lixeira voltou após `force-stop`.
- 6.2: `adb input swipe` fechou a folha no emulador. 6.1: ícones das barras conferidos no emulador.
- Rotação (2026-11-02, emulador, 2400×1080): recuo lateral respeitado; tela e tema mantidos.
- 7.1 e 7.3: `am start` com app fechado e aberto criou uma nota por ação; girar não duplicou.
- 5.1 parcial: a lista do sistema mostrou "Sharing 1 file" com o nome correto.
- A1 (2026-11-09, 0.7.0): Sobre compartilhado no desktop e no Android, Recriar página de ajuda e
  Esvaziar lixeira no celular; E2E mobile cobre as três ações e o desktop cobre a seção Sobre.
  A versão nativa por `getVersion()` e a leitura em Sobre no APK ficam na validação abaixo.
- A3 (2026-11-09, 0.8.1): 368 testes JS, 43 Rust e 468 E2E, incluindo seis do ciclo de vida mobile
  com falha de gravação e backup, dados corrompidos baixados e substituídos, redução única do
  teclado, composição preservada, pares, colar inteligente e continuação de listas. A captura da
  faixa de erro está em `public/changelog/mobile-falha-gravacao.png`.
- 0.8.3 (2026-11-10, Samsung SM-S921B, Android 17): APK ARM64 compacto (`gradlew clean`,
  sem debug de Rust, strip, segmentos congruentes de 16 KB e zipalign `-P 16` OK) instalado por
  `adb install -r`; o app abriu com as notas existentes no tema escuro, o drawer e Configurações
  responderam por toque e Sobre mostrou "Sloth Note · Versão 0.8.3", encerrando o item de Sobre
  da lista de validação. Lixeira e voltar preditivo no aparelho continuam pendentes. Ambiente:
  a JDK 21 registrada antes não está na máquina; o Studio traz só o JBR 25, que o Kotlin do
  buildSrc rejeita, e o build passou com o Temurin 21 em `/tmp/opencode/jdk21` (área temporária,
  não sobrevive à reinicialização).

## Tentativas que falharam

- Em 2.2, capturar explicitamente o ponteiro de toque na linha interferia na captura implícita do
  botão; o componente mantém a captura nativa. Reconhecer o arraste só por eventos de ponteiro
  deixava o Chromium suprimir o clique seguinte no Desfazer; bloquear `touchmove` só após
  reconhecer movimento horizontal resolveu, preservando a rolagem vertical.
- A prévia colaborativa falhou duas vezes com `Preview automation snapshot timed out after 15000ms.`;
  a inspeção usou o Playwright do projeto.
- Sincronizar texto por efeito passivo reaplicava texto atrasado em digitação rápida com
  EditContext; a integração usa efeito de layout.
- Enter do CodeMirror no perfil Android é assíncrono; o teste espera a quebra de linha, sem pausa fixa.

## Dúvidas abertas

- Decisões em aberto 1–6 da seção 10 dos requisitos, cada uma antes da etapa indicada.
- Matriz nativa do ADR 0003 continua aberta.
- Os dois worktrees t3 antigos têm alterações não commitadas; preservá-los com seus branches. Não
  incorporar nem apagar essas alterações numa limpeza.

## Próximo passo

Concluída toda a fila do plano Android (A1–A19, S1–S4 e Parte B: B1–B17) em `0.56.0`.
O plano permanece aberto apenas pelos itens de validação nativa em aparelho real listados acima ("Validação no aparelho (pendente)"). Próxima frente quando desejado: Parte C (ideias para as duas plataformas, cada uma com plano próprio) ou validação nativa no APK.

Pendente no aparelho (de entregas anteriores): validar S4 nativo (conta única desktop Tauri ↔ APK
real, conflito, lixeira/restauração e imagem), validar B4 na tela de bloqueio/caneta real e validar
no APK Inserir, seletor de imagem, clipboard, linguagem, IME real, teclado físico, lixeira,
configurações, voltar preditivo, aviso de gravação pendente, envio ao sair com morte do processo e
recuperação de dados corrompidos. A matriz nativa permanece aberta.

## Histórico de execução

As seções datadas abaixo guardam evidências da época. Seus “próximos passos”, bloqueios e
instruções sobre checkouts não substituem a fila atual, o estado acima nem os ADRs posteriores.
O item Novidades por versão foi implementado na consolidação de 2026-11-09.

## Retomada em 2026-11-03

- Corrigida a detecção de teclado no fallback web: diferenças menores que 100 px e zoom
  não ocultam a navegação nem Nova nota. Relato no Android ainda requer reprodução nativa;
  não considerar esta correção como confirmação da causa no APK.
- Validação: 336 testes JS, quatro E2E de insets e build web passaram.
- Próximo passo: reproduzir o desaparecimento no APK e validar a ponte nativa antes de
  retomar 2.3. Inspeção visual e implementação das demais funções básicas continuam pendentes.

## Continuação: compartilhamento e lixeira

- Compartilhamento de texto implementado pela folha de ações, com seletor Android e alternativa
  de cópia na prévia. O seletor abriu no emulador API 36 x86_64 com o texto da nota; os testes
  E2E cobrem abertura e falha simuladas. Cancelar e outros aplicativos ainda exigem verificação.
- Lixeira acessível pelo menu: restauração e exclusão definitiva com confirmação, cobertas por E2E.
  Falta inspeção visual e validação nativa da tela antes de concluir 5.5a.
- A ponte de insets reenvia os limites após a inicialização da interface e publica o estado final
  da animação. No emulador API 36, a barra do sistema não cobre mais a navegação e o menu e Nova
  nota voltam após fechar Gboard. Outros teclados e dispositivos continuam pendentes.
- Próximo passo: validar a lixeira no APK e implementar configurações, recuperação nativa e os
  demais fluxos básicos ainda abertos neste plano.

- Configurações mobile agora têm idioma, tamanho de texto, Novidades e Sobre com versão do
  pacote. A navegação tem regressão para paisagem baixa; o CSS não oculta mais o menu nessa condição.
- Em 2026-11-03, 40 testes E2E mobile passaram; mais cinco testes de insets passaram após
  remover a regra de paisagem. Configurações foram inspecionadas em 390 e 1280 px.
- O pedido atual amplia a execução para além de um único incremento; o plano anterior de
  parar após 2.3 deixa de orientar a sequência. Não houve autorização de push ou publicação.
- A folha de ações também está disponível no cabeçalho de leitura; mover a nota aberta para a
  lixeira retorna à lista e mantém Desfazer. Caminho coberto por E2E e cabeçalho inspecionado a 320 px.

## Continuação: edição e tarefas

- Modo Código usa a mesma instância CodeMirror da edição visual, reconfigurada sem decorações;
  a alternativa textarea desktop exigiria transferir a seleção e substituir o histórico de desfazer.
  A escolha é local à interface mobile e não muda o formato Markdown. A preferência por nota é
  guardada nas preferências existentes. A troca espera o fim da composição. Testes de navegador
  cobrem troca, símbolos, desfazer e recarga; validação de IME e composição no APK ainda falta.
- A lista de tarefas abre o trecho pela posição e pelo conteúdo da linha, realça-o sem teclado e
  permite desfazer se a nota não tiver mudado desde a ação. Tarefas idênticas foram testadas.
- Histórico é enviado ao ocultar a janela; falhas de histórico agora aparecem separadas das falhas
  de gravação da nota. A interrupção de processo durante escrita ainda requer validação nativa.
- Ao testar o editor desktop, 28 dos 31 testes passaram na primeira rodada; duas falhas de links
  também ocorreram com o arquivo original, e a falha do campo vazio passou ao repetir isoladamente.
  Não considerar a suíte desktop aprovada até investigar essas falhas.
- A navegação migra a sessão anterior para armazenamento local da WebView, sem gravar texto da
  nota; referências inválidas são descartadas. Novo contexto de navegador recupera a nota em leitura
  sem teclado. Ainda falta testar encerramento do processo no APK e gravação pendente.
- No emulador API 36, a troca visual/código preservou foco e teclado após ajuste de toque. Não há
  evidência ainda para composição ativa nem Gboard em português.
- O botão Voltar nativo prioriza camada, teclado e tela. Na raiz, espera a fila de gravação e
  permanece aberto se ela falhar; testes unitários cobrem fila, falha e toques repetidos. No emulador
  API 36, Voltar retornou da nota à lista e saiu na raiz. Após `adb force-stop`, a nota aberta foi
  restaurada em leitura e Voltar retornou à lista. Falta testar falha de gravação no APK e IMEs reais.
- Próxima implementação: backup e importação/exportação com o seletor Android, tratando falhas e
  sem sobrescrita silenciosa; depois concluir ferramentas de edição e galeria. O APK ARM64 inclui
  o estado atual, mas não representa a conclusão das etapas pendentes.

## Continuação: transferência de arquivos

- Backup no Android usa o seletor do sistema e inclui notas e imagens locais; o histórico e imagens
  externas não são incluídos. A restauração valida o arquivo, exige confirmação e salva antes de
  substituir a memória, mantendo a cópia anterior. O limite é 100 MB. Backups com notas vinculadas
  a arquivos externos são recusados para não modificar arquivos fora do app.
- No emulador API 36, o backup foi salvo em Downloads e selecionado e restaurado pelo seletor.
  E2E cobre cancelamento, arquivo inválido, falha de gravação, nova tentativa e imagem local no
  navegador; falta repetir com imagens locais reais no APK e falha de espaço nativa.
- A importação de Markdown/texto cria cópia com nome único e limite de 10 MB. A exportação usa
  o seletor Android e informa que imagens separadas não acompanham o texto. Testes de navegador
  cobrem nome repetido e cancelamento; validação nativa dos arquivos Markdown ainda falta.
- Próximo passo: testar transferência Markdown e backup com imagens no APK; continuar galeria,
  inserção e as demais interações de edição e leitura pendentes.

## Ajuste solicitado em 2026-11-06 — cabeçalho e menu

No checkout `t3-ca486162`, que preserva as correções Android anteriores, o cabeçalho agora usa
uma linha sem quebra, com título truncado e ações de 48 px. Editar/Pronto e alternância do modo
usam ícones com rótulos acessíveis. O menu principal está no canto inferior direito da navegação,
também nas notas e telas secundárias, e abre um drawer lateral com o tema. A barra recolhe com
o teclado, conforme o comportamento existente. O status de gravação fica acima da navegação.
Teste de regressão cobre 320 px, título longo, leitura/edição, fonte ampliada, posição do menu,
drawer e devolução do foco. Capturas mobile/desktop inspecionadas. Passaram 53 E2E mobile, 339 testes JS, lint e formatação; a entrada e a captura de Novidades foram verificadas. APK compilado e instalado;
a conferência física foi concluída no Samsung SM-S921B: leitura e edição mantêm o cabeçalho em uma linha, lápis/check alternam corretamente, a barra recolhe com o teclado e retorna ao tocar Pronto, e Menu abre o drawer lateral com o tema. Nenhum texto foi alterado na nota usada para conferir. Não usar o checkout raiz antigo para gerar
APKs Android: ele não contém os avanços ainda não commitados deste checkout.

## Planejado — Novidades por versão e índice Markdown

Solicitado em 2026-11-06. Implementado na consolidação da versão 0.6.0 (2026-11-09).

- [x] Manter um arquivo Markdown por versão em `changelog/X.Y.Z.md`, consolidando os fragmentos
      de `changelog/unreleased/` no lançamento, sem duplicar os textos na interface.
- [x] Usar `CHANGELOG.md` como índice Markdown: cada versão terá número, data, resumo curto e
      link relativo para seu arquivo completo. Preservar os registros existentes.
- [x] Adaptar Novidades para listar as versões pelo índice e abrir o registro selecionado,
      com retorno ao índice e links/imagens locais funcionando offline.
- [x] Identificar mudanças gerais, desktop e Android nos registros, permitindo mostrar as
      novidades da plataforma ativa sem manter cópias divergentes do mesmo histórico.
- [x] Validar leitura do índice, ordenação, navegação, ausência de registros, links e imagens
      no desktop e no Android. Atualizar a documentação do processo ao entregar a mudança.

Próximo passo deste item: conferir o carregamento atual de `CHANGELOG.md` e `changelog/*.md`,
definir o formato do resumo no índice e implementar a navegação preservando a fonte única.

## APK de teste compacto — 2026-11-06

Build ARM64 após `gradlew clean`, com `CARGO_PROFILE_DEV_DEBUG=0`,
`CARGO_PROFILE_DEV_STRIP=debuginfo` e
`CARGO_TARGET_AARCH64_LINUX_ANDROID_RUSTFLAGS='-C link-arg=-Wl,-z,max-page-size=16384'`.
O pacote passou de 307.127.011 para 38.555.465 bytes. Conferidas a integridade ZIP, a assinatura
de teste, o alinhamento ZIP de 16 KB e os segmentos ELF de 16 KB. Esta compilação mantém
os recursos da versão de teste; continua sendo um APK de depuração, sem publicação.

## Consolidação em 2026-11-09

Os avanços locais dos dois worktrees foram incorporados à main na versão 0.6.0. A raiz passa a ser a origem dos APKs. As notas históricas acima descrevem o estado na data indicada; Novidades por versão já está implementado.

## Retomada em 2026-11-12 — S1

- A1–A4 estão marcadas como concluídas; a próxima etapa da fila é S1, antes de A5.
- O checkout raiz contém funcionalidades mobile posteriores ao antigo checkout
  t3-ca486162. As alterações não commitadas desse checkout antigo foram preservadas;
  não copiar a casca antiga sobre a atual nem gerar APK a partir dela.
- Proposta para as decisões da seção 11.8 e contrato HTTP em
  [ADR 0018](../adr/0018-protocolo-sincronizacao.md), com status Proposto.
- S1 continua aberta: depende da aprovação do usuário, exigida no critério da etapa.
  Nenhum servidor foi implantado e nenhuma nota foi enviada.
- Próximo passo: revisar a proposta com o usuário; com aprovação, escrever os testes
  executáveis de contrato antes do servidor S2. Validar os adaptadores de cofre e
  criptografia antes de S3.
