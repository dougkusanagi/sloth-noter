# Posts para o X (Twitter) — Sloth Note

Pacote de **9 posts prontos** com capturas reais do aplicativo em `docs/marketing/x-screenshots/`.

> **Dica de alcance no X:** publique o texto principal + imagem no tweet principal e coloque o link (`https://dougkusanagi.github.io/sloth-noter/`) na primeira resposta, para não perder alcance orgânico.

---

## Post 1 — Apresentação geral (Obsidian + Notion sem o peso)

**Imagem:** `docs/marketing/x-screenshots/01-hero-editor.png`

**Texto principal:**

> Cansado de escolher entre a privacidade do Obsidian (que precisa de 15 plugins) e o visual do Notion (que prende suas notas na nuvem)?
>
> Criei o Sloth Note:
> • Arquivos `.md` locais, sem conta
> • Planilhas com fórmulas (`=SOMA`, `=SE`)
> • Quadro Kanban nativo
> • Colunas lado a lado
> • Open source (Windows, Linux e Android)

**Resposta com link:**

> Site com demonstração interativa e downloads grátis:
> https://dougkusanagi.github.io/sloth-noter/
>
> Código no GitHub:
> https://github.com/dougkusanagi/sloth-noter

---

## Post 2 — Feature única: Planilhas com fórmulas dentro do `.md`

**Imagem:** `docs/marketing/x-screenshots/02-tabelas-formulas.png`

**Texto principal:**

> Tabelas em Markdown sempre foram só texto estático.
>
> No Sloth Note, elas funcionam como planilha:
> • `=C2*D2`, `=SOMA(E2:E5)`, `=SE(...)` recalculam ao vivo
> • Alça de preenchimento arrastável (como no Excel)
> • Copiar e colar direto do Excel / Google Sheets
> • Exportação em CSV e XLSX
>
> Tudo salvo no seu arquivo `.md` comum.

**Resposta com link:**

> Nem no Obsidian nativo nem nas tabelas simples do Notion você tem fórmula rodando direto num arquivo `.md` local.
>
> Teste grátis: https://dougkusanagi.github.io/sloth-noter/

---

## Post 3 — Modo Quadro (Kanban) nativo em cima de Markdown puro

**Imagem:** `docs/marketing/x-screenshots/03-modo-quadro-kanban.png`

**Texto principal:**

> No Sloth Note, a mesma nota `.md` tem 4 modos:
> Padrão · Código · Leitura · Quadro (Kanban)
>
> Uma lista de tarefas comum vira colunas de Fazer, Fazendo, Esperando e Feito — com arrastar e soltar, prazos relativos (`vence hoje`, `vence amanhã`) e arquivamento em 1 clique.
>
> Zero plugins para configurar.

**Resposta com link:**

> E se você abrir a nota em outro editor, continua sendo uma lista Markdown limpa e legível.
>
> Baixe aqui: https://dougkusanagi.github.io/sloth-noter/

---

## Post 4 — Colunas lado a lado em Markdown puro (sem quebrar outros editores)

**Imagem:** `docs/marketing/x-screenshots/04-colunas-markdown.png`

**Texto principal:**

> Uma coisa que muita gente sente falta ao sair do Notion para Markdown: organizar blocos em colunas lado a lado.
>
> No Sloth Note é só arrastar qualquer bloco pela alça para o lado de outro.
>
> O segredo? Usamos comentários HTML discretos no `.md`, então a nota continua 100% legível em qualquer outro leitor Markdown.

**Resposta com link:**

> Layouts limpos sem ficar refém de formato proprietário.
> https://dougkusanagi.github.io/sloth-noter/

---

## Post 5 — Comparativo direto: Sloth Note vs Obsidian vs Notion

**Imagem:** `docs/marketing/x-screenshots/09-comparativo-obsidian-notion.png`

**Texto principal:**

> Comparando direto, sem marketing exagerado:
>
> • Obsidian é ótimo em arquivos locais, mas tabelas com fórmula, Kanban e colunas exigem plugins — e o código é fechado.
> • Notion é visual, mas exige conta, prende seus dados na nuvem e não tem E2EE.
>
> O Sloth Note junta o melhor dos dois em um app open source e local-first.

**Resposta com link:**

> Veja todos os recursos e baixe para Windows, Linux ou Android:
> https://dougkusanagi.github.io/sloth-noter/

---

## Post 6 — Resolução de conflitos inline estilo VS Code

**Imagem:** `docs/marketing/x-screenshots/07-conflito-inline.png`

**Texto principal:**

> Já perdeu parte de uma nota porque editou no celular e no computador enquanto estava sem internet?
>
> Em vez de duplicar arquivos silenciosamente, o Sloth Note mostra um diff inline estilo VS Code direto na nota:
>
> 1 clique para escolher “Deste aparelho”, “Outro aparelho” ou “Ambas”.

**Resposta com link:**

> E toda a sincronização do Sloth Sync é cifrada de ponta a ponta — nem o servidor lê o que você escreve.
> https://dougkusanagi.github.io/sloth-noter/

---

## Post 7 — Android nativo de verdade (não um port improvisado)

**Imagem:** `docs/marketing/x-screenshots/06-mobile-nota.png`

**Texto principal:**

> A maioria dos apps de notas local-first trata o Android como segundo plano.
>
> No Sloth Note para Android você tem:
> • Papel de app de notas do sistema (nota rápida direto da tela de bloqueio)
> • Widget de tarefas fixadas na tela inicial
> • OCR local pela câmera para virar texto, lista ou tabela Markdown
> • Ponte offline por QR Code (sem conta!)

**Resposta com link:**

> APK compacto disponível nas releases do GitHub:
> https://dougkusanagi.github.io/sloth-noter/

---

## Post 8 — Miniaturas inline de imagens no meio da tarefa

**Imagem:** `docs/marketing/x-screenshots/08-miniaturas-inline.png`

**Texto principal:**

> Detalhe pequeno que faz diferença no dia a dia:
>
> Quando você referencia uma imagem no meio de um parágrafo ou de uma tarefa no Sloth Note, ela não quebra o fluxo ocupando a tela inteira.
>
> Vira uma miniatura inline discreta — clicou, abre ampliada no lightbox.

**Resposta com link:**

> E você ainda pode compactar imagens locais em WebP automaticamente (removendo EXIF).
> https://dougkusanagi.github.io/sloth-noter/

---

## Post 9 — Modo escuro editorial + código limpo (para devs)

**Imagem:** `docs/marketing/x-screenshots/05-modo-escuro.png`

**Texto principal:**

> Para quem programa e escreve documentação técnica todo dia:
>
> • Abre instantâneo (Tauri 2 + Rust)
> • Pasta local de `.md` que você pode versionar no Git
> • Blocos de código com syntax highlight e botão de copiar
> • Atalhos de teclado personalizáveis + paleta de comandos (`Ctrl+Shift+P`)
> • Modo escuro feito para horas de leitura

**Resposta com link:**

> Open source, sem telemetria e sem conta obrigatória:
> https://dougkusanagi.github.io/sloth-noter/
