# IA local no desktop e no Android

## Retomada em 18/12/2026

As ações ficam desligadas na distribuição. O protótipo anterior serve para reproduzir falhas em testes. Reimplementar cada ação isoladamente, sem reativar o conjunto antigo. A ordem proposta considera frequência provável de uso e risco de modificar a nota. Ainda não há métricas de uso.

### Diagnóstico por código

- Desktop — o motor incorporado depende da opção de compilação local-ai e do arquivo do modelo. Uma API configurada tem precedência. Sem os dois, o resumo usa a primeira frase e a tabela tenta separar campos por regras. A lista não passa pelo modelo incorporado. Complexidade exige servidor. Conferir src/local-ai-session.js e src-tauri/src/local_ai.rs.
- Android — OnDeviceAiManager.kt configura inglês para resumo e revisão. A consulta de disponibilidade considera apenas o resumidor e inclui a situação em que o recurso ainda precisa ser baixado. A revisão pode aparecer sem estar pronta. Validar suporte real a português por ação e dispositivo antes de oferecer o recurso.
- Não há diagnóstico do aparelho do usuário. Faltam sistema, modelo, versão, erro e estado de instalação. Reproduzir com notas fictícias, sem registrar texto pessoal. Distinguir indisponibilidade, idioma, download, demora, resposta inválida e falha de conexão.

### Ordem proposta para produção

1. **Resumo em português.** Começar no desktop com uma nota longa de teste, uma curta e outra com nomes, valores e datas. Comparar com o original, rejeitar fatos inventados e avisar quando não houver modelo. Conferir Android separadamente.
2. **Revisão ortográfica.** Mostrar diferenças por trecho. Preservar nomes, links, código e sentido. Só oferecer em idiomas comprovados.
3. **Tabela a partir da seleção.** Conferir todas as células contra o original, inclusive vazios, vírgulas decimais e barras verticais.
4. **Ordenação de listas.** Aceitar apenas permutações dos itens originais com subtarefas e estados intactos. Separar ordenação por regras da avaliação por modelo.

Para cada ação, testar em Windows e Linux e em Android compatível e incompatível quando aplicável. Exigir prévia, cancelamento, rejeição de resultado desatualizado, confirmação e desfazer. Simular ausência de rede, falha e resposta incompleta. Verificar que nenhum texto sai do dispositivo sem autorização. Só publicar após revisão dos resultados e autorização. Observar uma versão isolada, corrigir regressões ou retirar a ação antes de avançar. Não habilitar as demais junto com a primeira.

**Próximo passo** — comparar o resumo com referências em português, medir tempo e memória em aparelhos reais e decidir qual motor atende ao primeiro piloto.

## Histórico do protótipo anterior

## Objetivo

Validar um modelo local para resumir trechos em português, converter dados em tabelas Markdown e reordenar listas por critério textual. A proposta de arquitetura está no [ADR 0035](../adr/0035-ia-local-no-desktop.md).

## Etapas

- [x] Selecionar candidatos com arquivos GGUF oficiais e registrar tamanho, licença e ferramentas.
- [x] Medir LFM2.5-1.2B-Instruct e LFM3-1.7B com a mesma versão do llama.cpp, em CPU, usando textos fictícios. Usar Qwen3-1.7B como referência se a licença ou qualidade dos candidatos impedir a adoção. (Medição concluída no Linux em 2026-12-07; resultados abaixo.)
- [ ] Comparar os resultados em Windows e Linux e decidir se há caminho para o piloto.
- [ ] Prototipar uma ação de seleção com prévia, cancelar e aplicar com desfazer. Confirmar que uma edição ou troca de nota enquanto a geração está ativa invalida a proposta.
- [ ] Empacotar o motor nas plataformas escolhidas, com download do modelo sob demanda. Verificar hash, interrupção, retomada, falta de espaço, cancelamento e remoção.
- [ ] Verificar em binário real, sem conexão após a instalação do modelo. Conferir também a desativação, retomada após falha e ausência de envio, execução de ferramentas ou coleta de conteúdo.

## Medição

- Conjunto inicial de 18 exemplos em português, seis por operação. Cobrir nomes com acentos, números e datas semelhantes, linhas repetidas, campos vazios e dados que precisam permanecer na mesma linha.
- Resumo precisa conservar pessoas, datas e fatos fornecidos. Tabelas precisam conservar linhas e colunas, incluir campos vazios e escapar o caractere de barra vertical. Reordenação precisa preservar cada item e seu Markdown.
- Registrar versão do executável e revisão do modelo, CPU, RAM, máximo de tokens, configurações, memória de pico, latência com modelo frio e aquecido e resultados de cada exemplo. Metas iniciais a confirmar na máquina de referência: primeira resposta em até 3 s com o modelo aquecido e até 15 s para operação curta.
- Critério para o piloto: todas as respostas que alterem listas ou tabelas passam na validação estrutural e os exemplos de resumo preservam os fatos essenciais. Registrar falhas individuais, inclusive respostas rejeitadas.

## Resultados da medição no Linux (2026-12-07)

- **Ambiente**: Linux x86_64, 16 vCPUs, 30 GiB RAM.
- **Motor**: `llama.cpp` `b13044` (`llama-server`, CPU, `-c 2048 -t 8 --reasoning-budget 0`, `temperature: 0.1`, `max_tokens`: 180 resumo / 320 tabela / 128 reordenação, `json_schema` para tabela e reordenação).
- **Observação sobre raciocínio**: sem `--reasoning-budget 0`, modelos com modo thinking (`LFM3-1.7B` etc.) consomem o limite de tokens em `reasoning_content` sem emitir resposta final. Todas as medições comparativas abaixo foram feitas com `--reasoning-budget 0`.

| Modelo (`Q4_K_M`)          | Licença    | Arquivo  | Revisão (HF)   | Carga  | TTFT frio / aquecido | Total/op    | Pico RAM (VmHWM) | Resumo | Tabela | Reordenação (estrut. / semânt.) |
| -------------------------- | ---------- | -------- | -------------- | ------ | -------------------- | ----------- | ---------------- | ------ | ------ | ------------------------------- |
| `LFM2.5-1.2B-Instruct`     | LFM 1.0    | 698 MiB  | `8ed288026e23` | 0,41 s | 0,21 s / 0,13–0,18 s | 0,35–1,59 s | 1.320 MB         | 0/6    | 4/6    | 5/6 / 0/6                       |
| `LFM3-1.7B`                | LFM 1.0    | 1,10 GiB | `cd0c74c575b5` | 0,81 s | 0,29 s / 0,12–0,25 s | 0,48–2,25 s | 2.020 MB         | 6/6*   | 5/6    | 6/6 / 0/6                       |
| `Qwen3-1.7B` (Unsloth)     | Apache 2.0 | 1,03 GiB | `d7f544eead69` | 2,02 s | 0,33 s / 0,17–0,33 s | 0,53–2,47 s | 2.422 MB         | 5/6    | 5/6    | 6/6 / 0/6                       |
| `Qwen3.5-2B` (Unsloth)     | Apache 2.0 | 1,19 GiB | `f6d5376be1ed` | 0,80 s | 0,33 s / 0,17–0,30 s | 0,58–3,96 s | 3.051 MB         | 5/6    | 5/6    | 6/6 / 0/6                       |
| `Gemma-4-E2B-it` (Unsloth) | Apache 2.0 | 2,89 GiB | `0314792d7f1f` | 1,20 s | 0,26 s / 0,19–0,33 s | 1,19–6,06 s | 4.394 MB         | 6/6    | 6/6    | 5/6 / 2/6                       |
| `Qwen3.5-4B` (Unsloth)     | Apache 2.0 | 2,55 GiB | `e87f176479d0` | 1,21 s | 0,73 s / 0,41–0,74 s | 1,35–9,16 s | 7.130 MB         | 6/6    | 5/6    | 6/6 / 4/6                       |

\* No `resumo-3`, `LFM3-1.7B` abreviou "certificado TLS" para "TLS", mantendo horário, pessoa, duração e ausência de perda de dados.

### Principais conclusões da medição

- **Descartado**: `LFM2.5-1.2B-Instruct` (0/6 nos resumos por omitir nomes e datas).
- **Melhor qualidade geral (Apache 2.0)**: `Qwen3.5-4B` (`Q4_K_M`, 2,55 GiB) — 6/6 resumo, 5/6 tabela, 6/6 estrutural e 4/6 semântico em reordenação, dentro das metas de latência (TTFT < 0,8 s; total < 9,2 s), mas com pico de RAM alto (~7,1 GB, indicado para máquinas com 16 GB+ de RAM).
- **Melhor em tabelas e equilíbrio intermediário (Apache 2.0)**: `Gemma-4-E2B-it` (`Q4_K_M`, 2,89 GiB) — único com 6/6 em tabelas (incluindo escape de `|`) e 6/6 em resumos, pico de 4,4 GB RAM, porém errou um índice fora do intervalo em `ordem-5` (barrado pelo validador estrutural).
- **Mais leves para máquinas com pouca RAM**: `LFM3-1.7B` (2,0 GB RAM, licença LFM 1.0) e `Qwen3-1.7B` (2,4 GB RAM, Apache 2.0) — rápidos (< 2,5 s) e bons em resumo e tabela, mas sem raciocínio (`--reasoning-budget 0`) não acertam reordenação semântica por índices.
- **Reordenação**: reforça o ADR 0035 — critérios exatos (alfabético, data, número) devem usar ordenação determinística no aplicativo; para critérios textuais subjetivos, o modelo precisa ser maior (`Qwen3.5-4B`) ou receber orçamento pequeno de raciocínio.

## Ideias salvas para evoluções futuras (texto, áudio e diferenciais)

Registro de ideias discutidas em 2026-12-07 para avaliar após validar a base de IA local:

### Texto (modelos leves 1,7B–4B em CPU)

- **Destilar seleção no editor** (com prévia e `Ctrl+Z`): resumir (frase curta ou tópicos), extrair tarefas (`- [ ] ...` com datas), estruturar texto solto em tabela Markdown (`json_schema`), revisar ortografia/clareza preservando Markdown e variáveis `{{...}}`, traduzir trechos.
- **Preenchimento de Modelos (Templates + YAML)**: colar texto solto ou usar áudio para preencher automaticamente as propriedades YAML e seções de um modelo próprio do usuário via `json_schema`.
- **Histórico de versões narrado**: gerar um resumo curto em tópicos do que realmente mudou entre duas versões de uma nota no Histórico local.
- **Conferência sob demanda de tarefas nas notas**: detectar compromissos escritos no texto que ainda não viraram `- [ ]` e tarefas abertas que já foram concluídas em anotações mais recentes.
- **Busca semântica local + sugestão discreta de `[[wikilinks]]`**: embeddings locais pequenos (~30–100 MB) atualizados ao salvar para localizar notas por significado e sugerir links internos.

### Áudio offline (voz → texto estruturado)

- **Candidatos de transcrição local (STT)**: avaliar **NVIDIA Parakeet** (ex.: Parakeet TDT v3 multilingue em ONNX / `sherpa-onnx`, muito rápido em CPU), **`faster-whisper`** (CTranslate2) e **`whisper.cpp`** (modelos quantizados compactos, fácil empacotamento em C++/Rust no Tauri).
- **Voz → Nota estruturada (em 1 passo)**: gravar fala livre e propor direto no editor resumo em tópicos, decisões tomadas e tarefas (`- [ ]`) prontas para o Quadro.
- **Ditado "mãos-livres" no editor**: ditar parágrafo limpo/pontuado, lista de tarefas ou linhas de uma tabela Markdown direto no cursor.
- **Áudio ancorado em anotações rápidas**: gravar reunião enquanto a pessoa digita apenas palavras-chave (com timestamp); ao final, expandir localmente só os trechos ligados a cada marcação, mantendo o vínculo com o trecho do áudio.

### Controle por voz e leitura em voz alta — desktop e Android

Na versão 0.120.0, o assistente oferece comandos com prévia, ditado e leitura local. O teste com voz sintética em português reconheceu a frase da lista de compras. Faltam medições com pessoas e aparelhos reais. Ver [decisão sobre voz local](../adr/0069-voz-local.md).

Priorizar o [TinyASR do Telegram](https://huggingface.co/TelegramMessenger/TinyASR) no piloto de voz. Ele transcreve fala em português, oferece resultados parciais e uma segunda passagem e tem [biblioteca em Rust](https://github.com/dkaraush/tinyasr). Avaliar o modelo quantizado como download opcional. Validar português brasileiro em aparelhos reais antes de escolher o modelo definitivo.

- [ ] **Ditado e comandos separados.** Ativar o microfone por botão ou atalho, indicar quando está ouvindo e permitir cancelar. No ditado, “apague a lista” vira texto. No modo de comandos, interpretar apenas a transcrição final, uma vez. Processar localmente e descartar o áudio por padrão.
- [x] **Criar e corrigir em sequência.** “Crie uma lista de compras com café, leite e pão.” → “Troque leite por leite sem lactose.” → “Marque o primeiro como comprado.” Manter a referência à lista durante a conversa e invalidá-la ao trocar de nota ou perder o alvo. Permitir “desfaça isso”.
- [ ] **Editar a seleção.** “Transforme este trecho em tarefas”, “mova a segunda para amanhã” e “coloque as concluídas no fim”. Reutilizar ações do editor, datas e histórico de desfazer. Mostrar a prévia de alterações em lote e pedir confirmação antes de excluir, substituir conteúdo ou compartilhar. Se houver dois alvos possíveis, perguntar qual.
- [x] **Capturar ideias sem interromper a escrita.** “Adicione pilhas à lista de compras” deve localizar a nota, mostrar onde o item entrou e preservar o cursor da nota aberta. Respeitar o perfil ativo e as permissões de cada espaço.
- [x] **Leitura em voz alta (TTS).** Avaliar vozes offline do sistema separadamente do TinyASR. Oferecer leitura da seleção, da nota e das tarefas de hoje, com pausa, retomada e destaque do trecho. Experimentar “leia a próxima tarefa” e “concluí, próxima”. Evitar que a voz do app acione comandos e informar quando faltar uma voz local.

**Primeiro experimento.** Testar a sequência de compras em Windows, Linux e Android ARM64 sem rede após o download. Comparar sotaques, ruído e autocorreções faladas (“dois, quer dizer, três”). Medir acerto da ação e do alvo, ativações indevidas, tempo até a resposta, memória e bateria. Verificar que cancelar, receber uma transcrição parcial ou repetir o resultado final não altera a nota indevidamente.

**Como melhorar.** Começar com regras em português, sinônimos e contexto da seleção, sem exigir um modelo de linguagem. Separar erros de transcrição dos de interpretação. Para erros recorrentes de reconhecimento, avaliar ajuste fino do checkpoint de ponto flutuante com gravações autorizadas, quantizar novamente e comparar com o original usando falantes reservados para teste.

## Próximo passo

Definir o perfil de modelo para o piloto (ex.: oferecer `Qwen3-1.7B` leve e `Qwen3.5-4B` / `Gemma-4-E2B-it` completo, todos Apache 2.0) e iniciar a Etapa 4: prototipar a ação de seleção no desktop com prévia, cancelar, aplicar com desfazer e invalidação ao editar ou trocar de nota.
