# ADR 0064: Cópia de recuperação da chave privada da conta

- Data: 2026-12-22
- Estado: Aceito
- Complementa: [ADR 0024](0024-contas-com-email-e-senha.md) e
  [ADR 0054](0054-espacos-compartilhados.md)

## Contexto

A chave privada que abre os espaços compartilhados ficava no servidor cifrada só por uma chave
derivada da senha. Redefinir a senha com a chave de recuperação restaurava a chave das notas, mas
não a chave privada. O login seguinte não conseguia abri-la, criava outro par e gravava por cima.
A conta perdia o acesso aos seus espaços; para quem era a única pessoa do espaço, sem volta.

## Decisão

1. A conta guarda uma segunda cópia da chave privada (`recovery_private_key`), cifrada por uma chave
   derivada da chave das notas com HKDF. A chave de recuperação restaura a chave das notas e, com
   ela, a cópia.
2. `/v1/recover` e `/v1/sessions` devolvem a cópia. O app abre a chave privada e grava de novo a
   versão cifrada pela senha nova. O app só cria outro par quando nenhuma das duas cópias abre.
3. Sessões anteriores criam a cópia sozinhas ao iniciar, por `PUT /v1/accounts/me/keys/backup`. O
   servidor só a aceita para o par de chaves atual da conta. Trocar o par descarta a cópia antiga.
4. A cópia só é devolvida à própria conta, depois da prova da senha ou da chave de recuperação.

## Alternativas

- **Incluir a cópia no campo da chave pública:** dispensaria a migração, mas exporia a cópia cifrada
  às outras contas.
- **Juntar as duas cópias no campo atual:** apps antigos não saberiam lê-lo e trocariam o par de
  chaves, que é o defeito a corrigir.
- **Reenviar convites depois da redefinição:** depende de outra pessoa com acesso e não atende o
  dono do espaço.

## Consequências

- O servidor continua sem acesso às chaves. Quem tem a chave de recuperação passa a abrir também os
  espaços, além das notas pessoais.
- A migração 0010 deve preceder a implantação do Worker: sem a coluna, os logins falham.
- Com um servidor antigo, o app funciona como antes, sem a cópia. Contas que já perderam o par não o
  recuperam.
- A senha redefinida antes de algum aparelho criar a cópia ainda perde os espaços.
