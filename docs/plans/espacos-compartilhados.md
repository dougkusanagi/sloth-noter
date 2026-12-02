# Plano: espaços compartilhados

Tipo: tarefa

## Objetivo

Permitir que uma pessoa crie um **espaço compartilhado**, convide outras contas e escolha o que
cada uma pode fazer com as notas desse espaço. As notas pessoais continuam fora do espaço e não
mudam de comportamento.

Critério de conclusão: duas contas reais editam as mesmas notas de um espaço pelo desktop e pelo
Android; o nível de acesso é respeitado no servidor; remover alguém corta o acesso; a suíte local
e os testes de contrato do servidor passam.

## Nome: “espaço”

Recomendação: **Espaço compartilhado** (na interface, “Espaço”; em inglês, “Shared space”).

- “Grupo” fala das pessoas, não das notas; “pasta compartilhada” se confunde com as pastas da
  biblioteca e com a pasta de `.md` do desktop; “equipe” sugere uma empresa.
- O servidor já usa `space_id` para o conjunto de notas de cada conta (ADR 0024), e o termo
  “espaço” já existiu no app (ADR 0023). Um espaço compartilhado é o mesmo conceito com mais de
  um membro.

## Níveis de acesso (básico)

| Nível  | Ver notas | Criar, editar e apagar notas | Convidar e remover pessoas | Excluir o espaço |
| ------ | --------- | ---------------------------- | -------------------------- | ---------------- |
| Dono   | sim       | sim                          | sim                        | sim              |
| Editor | sim       | sim                          | não                        | não              |
| Leitor | sim       | não                          | não                        | não              |

Cada espaço tem um dono. Qualquer membro pode sair do espaço. O servidor recusa gravações de
leitores; esconder botões na interface não basta.

## Restrições que vêm de decisões aceitas

- **Criptografia de ponta a ponta (ADR 0019 e 0024):** o servidor não lê as notas. Hoje cada conta
  tem uma chave de notas, cifrada pela senha. Para compartilhar, cada espaço precisa de uma
  **chave própria**, entregue cifrada a cada membro. Isso exige um par de chaves por conta
  (ECDH P-256 da Web Crypto, já disponível nos três WebViews; X25519 ainda não é garantido em
  todos). A chave privada fica cifrada pela `wrapKey`, como a chave de notas.
- **Sem colaboração em tempo real** (ROADMAP, “Fora de escopo”): o espaço usa a mesma
  sincronização por revisões do ADR 0018. Edições simultâneas na mesma nota geram as cópias de
  conflito que já existem; com mais pessoas, elas serão mais frequentes.
- **Cotas do ADR 0021:** hoje valem para o servidor todo. Proposta: o uso de um espaço conta para
  o dono.
- **Cadastro por convite (ADR 0024):** só quem já tem conta pode entrar num espaço.

## Passos

- [x] P0 — Registrar as decisões em ADR antes do código: [ADR 0054](../adr/0054-espacos-compartilhados.md)
      aceito em 2026-11-27 (nome, níveis, modelo ECDH P-256 + `spaceKey`, armazenamento unificado
      com `spaceId` e rotação de chave ao remover membro).
- [x] P1 — Servidor: migração `server/migrations/0005_shared_spaces.sql`, rotas `/v1/spaces/...` em
      `server/spaces.js` e `server/accounts.js`, checagem de nível (`403` para leitor em gravação)
      e testes de contrato em `server/spaces.test.js` (memória e D1).
- [x] P2 — Par de chaves por conta: ECDH P-256 em `src/sync/crypto.js` e `src/sync/account.js`,
      armazenamento de `public_key` e `wrapped_private_key` em `accounts` e migração transparente
      de contas antigas via `PUT /v1/accounts/me/keys`.
- [x] P3 — Convite: `inviteMember`, `acceptInvite`, `declineInvite` e `cancelInvite` em
      `src/sync/spaces.js` e `server/spaces.js`, com cifra da `spaceKey` pela chave pública do
      convidado e aceitação/recusa no app.
- [x] P4 — Sincronização por espaço: `createSpaceSyncClient` em `src/sync/spaces.js`, cursor e
      envelopes cifrados com `spaceKey`, blobs em `shared/<spaceId>/<sha>` e testes ponta a ponta
      do motor em `src/sync-spaces.test.js` (editor, leitor `403`, conflito e rotação).
- [x] P5 — Interface desktop e Android: `src/components/spaces-panel.jsx` integrado em
      Configurações do desktop (`src/components/settings-dialog.jsx`) e do mobile
      (`src/mobile/mobile-shell.jsx`), com criação, convite, membros, alteração de nível, sair e
      banner de leitor. Corrigidas as opções do `Segmented` (`id`/`text`) em `spaces-panel.jsx`.
- [x] P6 — Remover membro e excluir espaço: corte imediato no servidor, rotação da `spaceKey`
      (`POST /v1/spaces/:id/rotate-key`) distribuída aos membros restantes e exclusão completa do
      espaço.
- [x] P7 — Validação no navegador e suíte local: E2E desktop ↔ mobile com duas contas em
      `e2e/spaces.spec.js` (criar espaço, convidar, aceitar no mobile, alterar papel para leitor,
      remover com rotação e excluir espaço), somado a `server/spaces.test.js` e
      `src/sync-spaces.test.js`. Validação nativa em aparelhos físicos permanece pendente de
      dispositivo/ADB.

## Tentativas que falharam

- Nenhuma até agora.

## Dúvidas abertas

- **Onde ficam as notas do espaço no desktop?** Opções: subpasta `Espaços/<nome>/` na pasta de
  notas (arquivos `.md` continuam a fonte de verdade) ou só no estado do app (sem `.md`). A
  primeira mantém o contrato do desktop, mas exige tratar renomear e apagar a subpasta fora do app.
- **Verificar a chave pública de quem é convidado?** Sem verificação, quem controla o servidor
  poderia trocar a chave e ler o espaço. Uma opção é confirmar pelo QR já usado no pareamento
  (ADR 0053); outra é aceitar o risco no nível básico e registrar isso no ADR.
- **Mover uma nota pessoal para um espaço** (e de volta): copia ou move? O histórico local de
  versões (ADR 0002) acompanha?
- **Quem vê quem editou por último?** O envelope é cifrado; o autor poderia ir dentro dele.
- Limite de membros e de espaços por conta no plano grátis.

## Próximo passo

Etapas P0–P7 concluídas em código, testes de contrato/motor e E2E desktop ↔ mobile (`e2e/spaces.spec.js`). Pendente apenas validação nativa em aparelhos físicos reais (Tauri desktop + APK Android).
