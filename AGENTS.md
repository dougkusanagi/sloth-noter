# Instruções do Sloth Note

## Changelog do aplicativo

- Em toda mudança que afete quem usa o aplicativo, atualize a seção **Novidades** na mesma entrega e confira a entrada na interface; não deixe esse registro para depois.
- A página **Novidades** (menu principal e Configurações) lê `CHANGELOG.md` e `changelog/X.Y.Z.md` diretamente. São a fonte única do registro; não mantenha uma cópia no código da interface. Fragmentos em `changelog/unreleased/` não aparecem no app até serem consolidados numa versão.
- **Todo commit, por mínimo que seja, deve incrementar a versão do projeto e adicionar ou atualizar o changelog no próprio commit.** Isso inclui correções, recursos, refatorações internas, testes, documentação e formatação. Prepare os registros antes de concluir o commit, para que estejam atualizados imediatamente após ele; não faça um segundo commit apenas para registrar o anterior.
- Use SemVer: quebra de compatibilidade → major; funcionalidade nova compatível → minor; demais mudanças → patch. Atualize `package.json`, `src-tauri/Cargo.toml` e a entrada do aplicativo em `src-tauri/Cargo.lock` de forma consistente; `tauri.conf.json` continua lendo a versão de `package.json`. Consolide os fragmentos correspondentes à mudança em `changelog/X.Y.Z.md` no mesmo commit, preservando as imagens referenciadas.
- Use `changelog/unreleased/<slug>.md`, começando com `Adicionado:`, `Alterado:`, `Descontinuado:`, `Removido:`, `Corrigido:` ou `Segurança:`. Cada fragmento trata de uma mudança coerente. Escreva em português, para quem usa o app: o que mudou, onde encontrar ou como usar e quais condições ou limitações reais importam. Evite mensagens de commit copiadas, jargão, promessas e números sem evidência.
- Para novidades e alterações visuais, inclua sempre capturas reais de **antes e depois lado a lado** (preferencialmente em uma imagem unificada com "Antes" à esquerda e "Depois" à direita e rótulos claros) na seção **Novidades** (`changelog/X.Y.Z.md`), com dados fictícios e sem informações pessoais. Salve em `public/changelog/<slug>.png` e referencie como `![Descrição útil da imagem](/changelog/<slug>.png)`. Os arquivos devem acompanhar o app e funcionar offline. Não use links externos nem imagens decorativas. Correções sem mudança visual não precisam de imagens.
- Antes de concluir a mudança, confira se a entrada aparece na página, se imagens carregam e se o conteúdo pode ser lido em desktop e mobile. Não registre recursos futuros como disponíveis.
- Incrementar a versão e registrar o changelog em cada commit não autoriza criar tags nem publicar releases. Tags e publicação continuam dependendo de pedido do usuário.

## Seção Sobre

- O app deve sempre oferecer uma seção **Sobre**, acessível pela interface, com o nome **Sloth Note** e a versão atual.
- Obtenha a versão dos metadados nativos ou da mesma fonte usada no build; nunca mantenha uma versão literal separada na interface. A seção deve acompanhar cada atualização automaticamente.

## Compilação Android

- A edição paralela **Sloth Note Local** (`dev.slothnote.app.local`) usa `%USERPROFILE%\.sloth-note\android\local\sloth-local.p12` e `password.dpapi` na mesma pasta. A senha é protegida pela conta do Windows neste computador. Preserve os dois arquivos e o perfil do Windows. Essa chave serve somente para atualizar a edição local, que tem dados separados. Nunca substitua a chave oficial por ela.

- Guarde a chave de assinatura em `~/.sloth-note/android/sloth-note.p12` e a senha em `~/.sloth-note/android/password.txt` (uma linha, UTF-8 sem BOM). No Windows, a pasta é `%USERPROFILE%\.sloth-note\android`. Restrinja o acesso ao usuário. Nunca grave a chave ou a senha no Git, nos logs ou na conversa.
- Mantenha uma cópia privada da chave e a senha separada em um gerenciador de senhas. O pacote `Sloth-Note-Assinatura-Android.zip` contém a chave e as instruções, sem a senha. Consulte [Assinatura do APK Android](docs/android-assinatura.md) para configurar e verificar o certificado. Se faltar a senha, solicite-a pelo campo privado. Preserve o app instalado e seus dados.

- Ao gerar um APK, produza sempre um APK **release limpo e compacto** (menor versão instalável possível, `aarch64`/`arm64-v8a`, sem símbolos de debug) e **copie automaticamente o APK gerado para `~/Downloads`**. Compile a versão de depuração (`--debug`) somente quando o usuário pedir explicitamente ou quando o agente precisar dela por um motivo concreto.

## Publicação de releases (fluxo híbrido)

- Para publicar uma nova release, use sempre `bun run release:local` (com `TAURI_SIGNING_PRIVATE_KEY` definido no ambiente).
- O comando detecta o sistema operacional local: no Ubuntu compila localmente o **AppImage** assinado + **APK Android ARM64** (`.sha256`), envia os artefatos e o `latest.json` para a release no GitHub e dispara `.github/workflows/release.yml` apenas para compilar o **Windows**; no Windows faz o inverso (compila NSIS + APK localmente e dispara o GitHub Actions apenas para o **Linux**).
- Use `bun run release:local -- --dry-run` para conferir o plano sem compilar nem publicar.
- Para compilar todas as plataformas na nuvem (fallback), dispare manualmente: `gh workflow run release.yml --ref vX.Y.Z -f tag=vX.Y.Z -f target=all`.

## Atualização na Microsoft Store

- Sempre que for para subir uma versão nova para a Microsoft Store, use o Chrome do usuário, que já está logado na conta da Microsoft (Partner Center), e faça a atualização você mesmo.
- Nunca diga que não consegue fazer esse envio: ele já foi feito diversas vezes por esse caminho. Se um passo falhar, tente de fato outra forma pelo Chrome antes de parar e não devolva o passo ao usuário por suposição.
- A extensão do Chrome aceita até cerca de 10 MB por chamada de `file_upload`, e o MSIX passa disso. Caminho usado na 0.116.0: divida o MSIX em partes de 9 MB dentro da pasta do projeto; na página **Pacotes**, crie com `javascript_tool` um `<input type="file">` temporário para cada parte e envie uma por chamada; junte as partes em um único `File`, confira o SHA-256 com o do arquivo original e entregue-o ao campo `input.fileuploader` (`DataTransfer` + evento `change`). Remova os campos e as partes no fim.
- Antes de **Enviar para certificação**, atualize **Novidades nesta versão** nas listagens em português e inglês e confira se o pacote novo aparece como validado. No fim, confirme o estado **Na certificação**.

## Testes E2E

- Antes de cada commit, inclusive na `main`, rode `bun run test` e `bun run e2e:afetados`. Aqui, isto substitui a regra geral de rodar a suíte E2E completa a cada commit ou integração na `main`.
- Rode a suíte completa (`bun run e2e`) antes de publicar uma versão e quando a mudança só trocar regras de CSS de lugar, pois a seleção não percebe a ordem delas.
- Depois de uma falha, corrija a causa e continue com `bun run e2e:afetados`; ele não repete o que já passou.

## Capricho em telas e interações

- Ao criar ou melhorar uma tela, trate o pedido como o ponto de partida: melhore a tela inteira e prefira a interação mais agradável e rápida de usar à mais básica, sem adotar novidade só por moda. Aqui, isto prevalece sobre a regra geral da menor mudança; correções pontuais continuam pequenas. Avise antes de mudar um hábito de quem usa.
- Use a skill `ui-research` só em tela nova ou interação incomum, quando o usuário não tiver trazido uma referência: no máximo 3 referências e poucas capturas. Nos outros casos, use a referência do usuário ou o que já conhece. Se faltar pesquisa, diga isso; não invente referências.
- Use a skill `gestures` em tudo que se arrasta, desliza ou solta com impulso, e a `mobile-native` ao criar ou revisar telas do celular. Adapte as duas ao projeto: sem novas dependências (Motion, Base UI) nem visual copiado de outro app.
- Teste mouse, toque, teclado e digitação tecla por tecla. Depois, analise as capturas finais e corrija o que estiver estranho: teste aprovado não prova que a tela ficou boa.

## Padrão visual e consistência de interface

- Antes de criar ou reutilizar qualquer card, seção de Configurações ou folha (sheet) no mobile ou desktop, siga os tokens CSS existentes (`--paper`, `--ink`, `--muted`, `--accent`, `--edge`, `--edge-strong`, `--line`, `--well-bg`, `--danger`, `--ok`, `--radius-md`) definidos em `src/ui.css` e `src/mobile/mobile.css`.
- Nunca use `style={{ ... }}` inline para cores, espaçamentos de layout ou campos de formulário, nem `<input type="checkbox">` cru em telas de Configurações: reutilize os componentes compartilhados (`Switch`, `Segmented` de `src/components/controls.jsx`) e as classes do sistema (`.settings-card`, `.settings-row`, `.settings-row-title`, `.settings-note`, `.settings-action`).
- Ao reutilizar um componente criado originalmente para o desktop (como `HistoryPanel` ou `SyncPanel`) dentro de um `.settings-card` mobile, adicione sempre estilos mobile dedicados sob `[data-platform='mobile']` em `src/mobile/mobile.css` garantindo: padding interno coerente (`14px 16px`), divisores `1px solid var(--line)`, empilhamento de controles segmentados e botões em telas estreitas (320–390 dp) e alvos de toque de no mínimo `44–48px`.
- Confira visualmente o componente nos temas claro e escuro em largura mobile (390 px) antes de encerrar a entrega.
- Nunca deixe estilos padrão de bibliotecas externas (como botões de ação `action`/`[data-button]` do Sonner, modais, menus ou tooltips) expostos na interface: estilize explicitamente cada sub-elemento com os tokens CSS do Sloth Note (`--well-bg`, `--edge-strong`, `--ink`, `--accent`, `--ui`) e confira nos temas claro e escuro antes de encerrar.
- **Nunca use bordas ou barras laterais decorativas (arredondadas ou retas)** em cards, itens da lista de notas ou estados ativos/selecionados — incluindo `box-shadow: inset <N>px 0 0 ...`, `border-left` colorido de destaque ou pseudo-elementos `::before`/`::after` laterais. Para indicar seleção ou item ativo, use apenas fundo sutil (`background`), cor de texto ou contorno completo uniforme.
