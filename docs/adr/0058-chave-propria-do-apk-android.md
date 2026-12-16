# ADR 0058 — Chave própria de assinatura do APK Android

- **Status:** Aceito
- **Data:** 2026-12-15
- **Relacionado:** Continua o ADR 0025, que trata da chave do atualizador do desktop.

## Contexto

Até a 0.97.0, o APK de release era assinado pela chave de depuração de cada computador
(`~/.android/debug.keystore`), porque o Gradle cai na configuração `debug` quando
`ANDROID_KEYSTORE_PATH` não está definida. Cada máquina assinava de forma diferente: quem compilava
em outro computador não conseguia atualizar a instalação existente no celular e um APK publicado
pelo projeto não era reconhecido pela chave que o aparelho espera. O workflow de release já publicava
com os segredos `ANDROID_KEYSTORE_*`, mas não existia uma chave própria para preenchê-los.

## Decisão

- Gerar uma chave PKCS12 (`sloth-note.p12`, alias `sloth-note`), com senha, e usá-la em todo APK de
  release.
- A chave e a senha ficam fora do repositório, em `~/.sloth-note/android/sloth-note.p12` e
  `password.txt` ao lado, com acesso restrito ao usuário da máquina. O repositório guarda apenas a
  impressão digital pública do certificado (`ae02cc2e…3974`).
- `bun run android:build` passa a usar essa pasta automaticamente; `ANDROID_KEYSTORE_PATH` no
  ambiente (CI) continua tendo precedência. Antes de compilar, o script confere a impressão digital
  com o `keytool` e recusa a build quando a chave aberta não é a esperada.
- Compilações de depuração (`--debug`) continuam usando a chave de depuração de cada máquina.

## Alternativas

- Continuar com a chave de depuração de cada computador: cada máquina geraria APKs de assinatura
  diferente e uma atualização publicada não seria aceita por nenhum aparelho.
- Commitar a chave no repositório: qualquer pessoa com acesso ao código poderia assinar um APK
  aceito pelos aparelhos, como já aconteceu com a chave do atualizador (ADR 0025).
- Assinar só no CI: exigiria uma release na nuvem para cada teste no celular e deixaria as
  compilações locais sem a assinatura certa.

## Consequências

- Aparelhos com o app instalado por uma build anterior (chave de depuração) não aceitam o APK novo
  por cima: é preciso desinstalar, o que apaga as notas locais. Exporte o backup antes.
- Quem for compilar em outra máquina precisa da chave e da senha, por um meio privado.
- Perder a chave impede atualizar instalações desta versão em diante; um APK e o certificado público
  não recuperam a chave privada.
