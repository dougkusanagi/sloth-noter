# ADR 0068: Prazo dos convites, último acesso e remoção de contas

- Data: 2026-12-24
- Estado: Aceito
- Complementa: [ADR 0024](0024-contas-com-email-e-senha.md) e [ADR 0057](0057-area-administrativa-no-worker-e-app.md)

## Contexto

Os convites valiam até serem usados ou cancelados. O servidor gravava o último acesso só ao entrar,
então uma pessoa ativa com uma sessão antiga parecia ausente. Não havia como remover uma conta. O selo
do painel olhava só parte dos limites e ficava verde com o servidor falhando.

## Decisão

1. Todo convite vale por 7 dias. A migração 0011 dá esse prazo também aos convites que já esperavam uso,
   contado a partir da aplicação dela. O servidor confere o prazo na mesma transação que cria a conta.
2. **Gerar outro** troca o código de um convite não usado por um novo, com novo prazo. O código antigo
   deixa de valer. O servidor guarda só o hash, por isso não consegue mostrar o código antigo.
3. O primeiro uso de cada sessão no dia (UTC) atualiza `sessions.last_seen_at`. São no máximo uma gravação
   por sessão e por dia. Uma falha nessa gravação não interrompe o pedido.
4. Remover uma conta encerra as sessões, apaga as imagens no R2 e, por último, os registros no D1, em uma
   transação. Se as imagens falharem, a conta continua na lista e a remoção pode ser repetida.
5. Os espaços de que a pessoa é dona são apagados junto, mesmo com outros participantes. A confirmação
   informa quantos são e exige digitar o e-mail da conta.
6. Contas de `ADMIN_EMAILS` não podem ser removidas pelo painel.
7. O estado do painel considera falhas do servidor (5xx) nos últimos 15 minutos e no dia, todos os limites
   medidos e a falta dos dados da Cloudflare. Recusas normais, como 401 e 409, não contam.

## Alternativas

- **Manter sem prazo os convites já enviados:** eles continuariam valendo para sempre.
- **Gravar o acesso a cada pedido:** seria mais exato, mas gastaria a cota diária de gravações do D1.
- **Passar os espaços para outro participante:** evitaria a perda, mas mudaria o dono sem o acordo dele.
- **Impedir a remoção de quem tem espaços com outras pessoas:** protegeria os participantes, mas a conta só
  poderia ser removida com a ajuda da própria pessoa.
- **Desativar a conta sem apagar:** permitiria desfazer, mas manteria os dados e o e-mail ocupado.

## Consequências

- A migração 0011 precisa ser aplicada antes de publicar o Worker: sem a coluna nova, cadastros e painel
  falham.
- O último acesso tem precisão de um dia e muda à meia-noite UTC.
- A remoção não alcança os aparelhos: as notas que já estão neles continuam lá.
- As falhas dos últimos 15 minutos são as da instância do Worker que respondeu ao painel. As do dia vêm da
  Cloudflare, que conta exceções, e não as respostas 500 tratadas pelo servidor.
