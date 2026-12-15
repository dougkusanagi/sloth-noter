# Assinatura Android do Sloth Note

A partir da versão 0.98.0, os APKs de produção usam uma chave própria. O Gradle confere a impressão digital do certificado antes de assinar. A chave de depuração de cada computador continua independente.

## Configurar um computador

1. Transfira o arquivo protegido `sloth-note.p12` por um meio privado. Guarde a senha em um gerenciador de senhas separado. Nunca coloque a chave ou a senha no Git.
2. Crie a pasta `~/.sloth-note/android` no Linux ou `%USERPROFILE%\.sloth-note\android` no Windows. Restrinja o acesso ao seu usuário.
3. Coloque nessa pasta o arquivo `sloth-note.p12` e um arquivo `password.txt` com a senha em uma única linha em UTF-8 sem BOM. Confira se o Windows não acrescentou um segundo sufixo .txt.
4. Use o mesmo código atualizado nos dois ambientes. Na pasta do projeto, execute `bun run android:build`. O arquivo gerado em Downloads deve atualizar a instalação assinada com essa chave, desde que a versão seja compatível.

Guarde uma segunda cópia segura. O certificado público e o APK não permitem recuperar a chave privada. Antes de migrar de outra assinatura, exporte e confira o backup das notas. A desinstalação apaga dados locais.

## Conferência e automação

- Formato PKCS12, alias `sloth-note`. A senha do alias é a mesma do arquivo.
- SHA-256 público do certificado `ae02cc2e7be59a2f192ef8a379ed43d072b172a318f2af3f5fec26250b313974`.
- Confira o APK com `apksigner verify --print-certs caminho-do-apk`.
- Para CI, configure os segredos ANDROID_KEYSTORE_BASE64 com o conteúdo do P12 em Base64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS e ANDROID_KEY_PASSWORD. O workflow grava o P12 em arquivo temporário e define ANDROID_KEYSTORE_PATH. Essa variável tem precedência sobre a pasta local. Remova variáveis antigas se apontarem para outra chave.
