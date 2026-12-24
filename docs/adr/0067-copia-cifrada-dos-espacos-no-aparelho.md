# ADR 0067: Cópia cifrada dos espaços compartilhados no aparelho

- Data: 2026-12-23
- Estado: Aceito
- Complementa: [ADR 0054](0054-espacos-compartilhados.md) e [ADR 0063](0063-rascunhos-compartilhados-no-aparelho.md)

## Contexto

As notas dos espaços ficavam só em memória. A cada abertura do app, a lista baixava todas as notas de
novo, e abrir uma nota esperava consultas em sequência: espaço, chaves anteriores, nota e imagens. A
tela mostrava só um aviso durante a espera, e sem conexão não havia o que ler.

## Decisão

1. O app guarda no IndexedDB as respostas do servidor: lista de espaços, detalhes do espaço, notas e
   imagens. As notas, as imagens e as chaves ficam cifradas, como chegam. Para abri-las, o app usa a
   chave privada da conta, que continua no cofre do sistema.
2. A cópia aparece primeiro. A consulta ao servidor é feita sempre e substitui o que mudou.
3. A lista compara as revisões e baixa só as notas alteradas. As imagens são identificadas pelo hash do
   conteúdo cifrado e não são consultadas de novo.
4. A nota e os dados do espaço são consultados ao mesmo tempo, na leitura e na gravação.
5. A cópia de um espaço é apagada quando o servidor recusa o acesso ou o espaço sai da lista. Todas são
   apagadas ao sair da conta ou entrar em outra. Cada listagem completa remove notas e imagens sem uso.

## Alternativas

- **Guardar o texto decifrado, como os rascunhos do ADR 0063:** seria mais simples, mas deixaria o
  conteúdo de outras pessoas sem proteção no aparelho.
- **Só fazer as consultas em paralelo:** reduziria a espera, mas ela continuaria em toda abertura.
- **Criar uma consulta única no servidor:** exigiria publicar o Worker antes do app e não ajudaria sem
  conexão.

## Consequências

- Nome dos espaços, papéis e e-mails dos membros, que o servidor já guarda sem cifra, também ficam sem
  cifra na cópia.
- Quem perde o acesso ainda vê a última cópia até o aparelho consultar o servidor.
- Se a pessoa editar uma cópia desatualizada antes da resposta, a gravação para com o aviso de conflito
  do ADR 0059, sem sobrescrever o texto do espaço.
- Sem IndexedDB, o app volta a depender do servidor em cada abertura.
