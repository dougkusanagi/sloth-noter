# 0059 — Edição compartilhada com restrições por nota

Aceito em 2026-12-18.

## Contexto

O espaço já define dono, editor e leitor. A edição precisa preservar a cifra dos anexos, impedir que uma gravação atrasada substitua outra e permitir restringir um editor em uma nota.

## Decisão

O dono pode restringir a escrita de um membro em uma nota. O Worker aplica o papel do espaço e a restrição em cada gravação. A tabela space_note_readers referencia a nota e a associação ao espaço. Ao remover o membro, a restrição é removida em cascata. O servidor conhece a associação entre identificadores e não recebe o texto em claro.

O cliente edita o Markdown original, cifra com a chave atual e envia a revisão lida via If-Match. Se outra revisão já existir, o rascunho fica em memória para recuperação manual. A consulta da nota acompanha a sincronização existente.

## Alternativas e consequências

Conceder escrita por nota a leitores ampliaria as permissões do espaço. Resolver apenas na interface deixaria clientes antigos gravarem sem controle. A restrição de escrita preserva a leitura de todo o espaço. Não há edição simultânea caractere a caractere. A migração 0009 deve preceder a implantação.
