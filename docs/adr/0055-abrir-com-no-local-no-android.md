# ADR 0055: "Abrir com" edita o arquivo no local no Android

- **Status:** Aceito
- **Data:** 2026-11-30
- Complementa o ADR 0001 e substitui, no Android, a parte do ADR 0011 que deixava "Abrir com" fora do escopo.

## Contexto

No Android, o Sloth Note aparecia em "Abrir com" para arquivos `.md`, `.markdown` e `.txt` (filtros gerados pelo Tauri a partir de `fileAssociations`), mas a `MainActivity` ignorava a intent `VIEW`: o app abria na lista de notas e o arquivo se perdia. O lado web já esperava uma ponte `takeOpenedFile` que nunca foi implementada. No desktop, o mesmo gesto abre o arquivo **no local** (ADR 0001). O usuário pediu o mesmo comportamento no celular.

## Decisão

- `VIEW` ("Abrir com"): o app lê o arquivo (UTF-8, até 5 MB, mesmo limite do desktop), registra o endereço `content://` em `SharedPreferences` (`external_files`) e cria uma nota `external: { path: <content://…>, seen, label }`. A nota abre direto em leitura, com a faixa "Arquivo aberto no local" e a ação "Copiar para minhas notas".
- Leitura e gravação usam as mesmas regras do desktop (`src/external-notes.js`): `external_read`, `external_write` e `external_release` com endereço `content://` são encaminhados por `src/mobile/android-external.js` à ponte `SlothSystem.externalRead/Write/Release` (`ExternalFiles.kt`). Só endereços registrados ao abrir são aceitos; a gravação só acontece se o arquivo ainda tem o último texto visto (`seen`), senão é recusada sem sobrescrever.
- O app tenta guardar a permissão (`takePersistableUriPermission`). Quando o provedor não permite, o acesso vale enquanto o Android mantiver a permissão temporária; depois disso a gravação falha com mensagem que indica reabrir o arquivo ou copiar para as notas. O texto local nunca é descartado.
- Se o Android só concede leitura, o arquivo vira uma **cópia** interna (regras do ADR 0011) e o app avisa.
- `SEND` com arquivo ("Compartilhar") continua criando cópia.
- Só a `MainActivity` recebe os filtros de arquivo. A `QuickNoteActivity` fecha com `</activity >` para que o `tauri-build` (que insere os filtros antes de todo `</activity>`) não a ofereça em "Abrir com".

## Alternativas

- **Sempre importar como cópia:** mais simples, mas diverge do desktop e não atende ao pedido.
- **Ler e gravar pelo Rust:** o Rust não acessa `content://` sem passar pelo `ContentResolver`; a ponte Kotlin já existe e é o caminho direto.
- **Verificar o arquivo periodicamente, como o desktop:** ficou de fora. No Android, mudanças externas só aparecem ao reabrir o app ou o arquivo; o conflito é detectado na gravação.

## Consequências

- Notas externas no Android dependem da permissão concedida pelo gerenciador de arquivos; ela pode expirar após reiniciar o app.
- Notas externas continuam fora da sincronização e do backup, como no desktop.
- Arquivos com quebras de linha CRLF passam a ser gravados com LF.
