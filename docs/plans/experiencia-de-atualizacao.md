# Experiência de atualização

## Objetivo

Tornar uma nova versão fácil de perceber enquanto o Sloth Note está aberto. Dar destaque ao
botão **Atualizar** e criar uma animação curta para o momento em que a pessoa decide atualizar.

## Verificação e aviso

- **Desktop instalado.** A versão 0.85.0 mantém a verificação ao abrir e a cada 30 minutos enquanto
  o app estiver em execução, inclusive com a janela minimizada. Ao voltar à janela, consulta se o
  intervalo já venceu. Quando encontra uma versão nova, **Atualizar** fica na barra superior.
- **Android.** A versão 0.85.0 verifica ao abrir e a cada 30 minutos em primeiro plano. A versão
  encontrada fica disponível em **Configurações → Sobre**. O aviso no menu principal permanece
  planejado.
- A verificação automática busca informações da versão. O pacote só é baixado depois que a
  pessoa escolhe atualizar. Uma entrada breve no botão, uma vez por versão, permanece planejada.

## Animação de atualização

- Começar o protótipo no desktop. Ao aceitar o clique em **Atualizar**, uma onda curta parte do
  botão, atravessa a janela inteira e some. Trabalhar com refração de luz, uma segunda ondulação
  mais suave e um leve brilho na borda. Usar o [OpenBot](https://openbot.run/) como referência
  visual para uma composição própria do Sloth Note.
- Experimentar um shader e validar se o WebView consegue refratar o conteúdo sob a camada com
  boa fluidez. Manter a animação como parte do clique, com duração independente do download.
  Preservar leitura, foco, cliques e digitação. Com movimento reduzido, usar indicação estática;
  quando o efeito gráfico não estiver disponível, manter o botão e o progresso legíveis.
- Mostrar o progresso real no botão. Reservar **Instalar e reiniciar** para quando o pacote
  estiver verificado. Manter a gravação das notas antes de instalar.

## Etapas e critérios de conclusão

- [x] Implementar o agendamento e testar com relógio controlado a descoberta com a janela
      minimizada no desktop e na volta ao primeiro plano no Android. Confirmar que os dois só
      baixam o pacote após uma ação da pessoa. Os testes simulam as pontes nativas.
- [ ] Conferir a cadência com a janela minimizada nos WebViews nativos de Linux e Windows, o
      retorno após suspensão e a consulta em um Android com APK instalado.
- [ ] Prototipar a onda em tema claro e escuro. Conferir em janelas pequenas e grandes e nos WebViews
      nativos de Linux e Windows. Validar movimento reduzido, interação durante o efeito e o
      comportamento com download lento, falha e nova tentativa.
- [ ] Adicionar o aviso no menu principal do Android e conferir se ele leva à ação correta.
- [x] Registrar o agendamento em **Novidades**, com capturas e indicação das duas plataformas.
- [ ] Registrar o efeito e o aviso em **Novidades** quando forem entregues.

## Tentativas e dúvidas abertas

Ainda não há protótipo. O acesso ao conteúdo da janela e o custo do efeito nos WebViews nativos
precisam de teste. Ajustar duração e intensidade a partir do protótipo.

Na validação da 0.85.0, os testes do atualizador passaram com pontes simuladas e o APK release
ARM64 foi gerado. A suíte E2E completa apresentou falhas no editor, com casos de cópia de código
e de colunas reproduzidos na 0.84.0 e na 0.84.2. A publicação da tag depende de uma suíte completa aprovada.

## Próximo passo

Conferir a cadência e o estado do botão em instalações nativas. Montar o primeiro protótipo
visual com uma atualização simulada.
