# ADR 0063: Rascunhos de notas compartilhadas guardados no aparelho

- Data: 2026-12-22
- Estado: Aceito
- Complementa: [ADR 0059](0059-edicao-compartilhada.md)

## Contexto

O ADR 0059 mantinha em memória o texto ainda não enviado de uma nota compartilhada. Fechar o app
sem conexão, ou durante um conflito, apagava esse texto. O reenvio também dependia de tocar em
**Tentar novamente** com a nota aberta.

## Decisão

1. Cada rascunho fica no armazenamento local (`localStorage`), com a revisão de origem, até o
   servidor confirmar o envio. A chave identifica servidor, conta, espaço e nota.
2. Depois de cada sincronização bem-sucedida, o app reenvia os rascunhos das notas fechadas. A nota
   aberta reenvia o próprio rascunho. Há um único envio por nota de cada vez.
3. Um conflito interrompe o reenvio e fica gravado no rascunho. O app não junta nem sobrescreve
   textos; a pessoa copia o seu ou abre a versão atual.
4. Se a revisão mudou, mas o texto no servidor é igual ao enviado, o envio conta como concluído. Isso
   cobre a resposta perdida depois de uma gravação aceita.
5. Sair da conta tenta enviar os rascunhos por até 5 segundos e depois os apaga. Entrar em outra
   conta apaga os rascunhos da anterior.

## Alternativas

- **Guardar no documento do app:** os rascunhos entrariam no backup e na sincronização pessoal, e o
  texto do espaço sairia dele.
- **Cifrar o rascunho com a chave do espaço:** a chave não fica disponível sem conexão, pois vem do
  servidor a cada operação.
- **Unir os textos automaticamente, como nas notas pessoais:** o app não guarda a versão de origem
  da nota; a decisão do ADR 0059 continua.

## Consequências

- O texto pendente fica sem cifra no aparelho, como as notas pessoais. O servidor continua sem
  acesso a ele.
- Sem armazenamento local, ou com ele cheio, o rascunho volta a existir só em memória.
- Um conflito não resolvido é perdido ao sair da conta.
