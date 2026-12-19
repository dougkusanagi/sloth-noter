# Assinatura do APK Android

A partir da 0.104.1, todo APK de release é assinado por uma chave própria do projeto, e não pela
chave de depuração de cada computador ([ADR 0058](adr/0058-chave-propria-do-apk-android.md)). A
chave e a senha não entram no repositório.

## Chave do projeto

- Formato PKCS12, alias `sloth-note`; a senha do alias é a mesma do arquivo.
- SHA-256 público do certificado:
  `ae02cc2e7be59a2f192ef8a379ed43d072b172a318f2af3f5fec26250b313974`.
- O repositório não guarda a chave nem a senha: as duas ficam numa cópia privada, fora do Git.

## Configurar um computador

1. Transfira o arquivo protegido `sloth-note.p12` por um meio privado. Guarde a senha num gerenciador
   de senhas, separado da chave.
2. Crie a pasta `~/.sloth-note/android` no Linux ou `%USERPROFILE%\.sloth-note\android` no Windows e
   restrinja o acesso ao seu usuário.
3. Coloque nessa pasta o `sloth-note.p12` e um `password.txt` com a senha em uma única linha, em
   UTF-8 sem BOM. Confira se o Windows não acrescentou um segundo sufixo `.txt`.
4. Rode `bun run android:build`. O script encontra a chave sozinho, confere a impressão digital do
   certificado e assina o APK. O arquivo gerado também é copiado para `~/Downloads`.

`ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` e `ANDROID_KEY_PASSWORD`
no ambiente têm precedência sobre a pasta local; é assim que o workflow de release assina na nuvem.
`bun run android:build --debug` continua usando a chave de depuração da máquina.

## Conferência

- `apksigner verify --print-certs caminho-do-apk` mostra o certificado do APK; o SHA-256 precisa ser
  o da chave acima.
- Um APK de outra chave não substitui o app instalado. Antes de trocar de assinatura, exporte o
  backup das notas: desinstalar apaga os dados locais do aplicativo.
- No CI, configure os segredos `ANDROID_KEYSTORE_BASE64` (o P12 em Base64), `ANDROID_KEYSTORE_PASSWORD`,
  `ANDROID_KEY_ALIAS` e `ANDROID_KEY_PASSWORD`. O workflow grava o P12 num arquivo temporário e
  define `ANDROID_KEYSTORE_PATH`.
