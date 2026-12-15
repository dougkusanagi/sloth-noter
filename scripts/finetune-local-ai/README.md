# Qwen3.5-0.8B no Sloth Note

## Treinar no Colab

Abra [o notebook](sloth_note_qwen08b_lora.ipynb) no Colab, selecione uma GPU L4 e execute as células em ordem. Autorize a montagem do Drive. O notebook cria `Meu Drive/Sloth-LoRA/r16`. São necessários vários GB disponíveis para checkpoints e pesos mesclados. Nenhuma nota pessoal entra no conjunto.

O treino usa Transformers e PEFT com o modelo de texto da Qwen. O adaptador padrão tem rank 16. Para comparar também o rank 32, ajuste `RANKS = [16, 32]` antes da execução. Isso consome dois treinos. A escolha usa a menor perda na validação. O cálculo de perda ignora o prompt. O limite de entrada mais resposta é de 4.096 tokens. O treinamento dura até três épocas, com avaliações a cada 50 atualizações e parada após duas avaliações sem melhora.

O Drive conserva o adaptador, o tokenizador, a revisão da base, os pacotes, as métricas e o modelo mesclado. Se a exportação falhar, execute novamente com as mesmas fontes e pasta. A presença de `metrics.json` evita repetir o treino concluído. O conversor usa o commit do llama.cpp de llama-cpp-sys-2 0.1.161 e exclui o módulo auxiliar MTP. O teste de carga no Colab antecede o download do GGUF. Mantenha o original até validar o candidato no aplicativo.

## Dados e testes

Na pasta deste documento, use `uv run --no-project python data.py` para gerar o JSONL, `uv run --no-project python notebook.py` para atualizar o notebook e `uv run --no-project python -B -m unittest test_kit` para conferir as fontes. Edite o gerador ou script antes de regenerar. O notebook incorpora os dois arquivos.

São 600 revisões, 500 resumos, 350 tabelas, 350 ordenações e 200 casos de preservação. Os 1.600 exemplos de treino, 200 de validação e 200 de teste têm entradas distintas. Assuntos e pessoas são separados, mas os formatos sintéticos se repetem. Confira também notas inéditas com redação livre. A ordenação avalia o modelo bruto. No aplicativo, listas simples são ordenadas por código.

## Comparar sem instalar

Na pasta `src-tauri`, compile com `cargo test --release --features local-ai --lib --no-run`. Para GPU, use `local-ai-vulkan` com o SDK Vulkan e seu carregador instalados. Informe o caminho do executável de testes impresso pelo Cargo. Em Windows, prefira um caminho curto para CARGO_TARGET_DIR e Ninja com o ambiente do Visual Studio carregado.

Na pasta deste documento, execute `uv run --no-project --with psutil python evaluate.py CAMINHO_DO_TESTE BASE.gguf CANDIDATO.gguf --report resultado.json --quick`. Remova `--quick` para as 200 notas. Defina `SLOTH_BENCH_CPU=1` para testar sem transferir camadas para a GPU no binário Vulkan. Cada modelo roda em processo separado. O relatório inclui respostas, tempos com a primeira carga, pico amostrado de memória do processo (exclui VRAM dedicada), similaridade textual e verificações estruturais. Similaridade textual não mede fidelidade semântica. Confira nomes, prazos, negações e fluência manualmente.

## Recuperar a exportação antiga

Apenas para a exportação de 299 tensores do Qwen3.5-0.8B com projeções combinadas, use `uv run --no-project --with gguf python recover.py BASE.gguf ANTIGO.gguf NOVO.gguf`. A referência de 320 tensores fornece o cabeçalho e o vocabulário. O script verifica dimensões e amostras, separa as projeções sem requantizar, descarta a camada auxiliar e recusa sobrescrever o destino. O cabeçalho herdado identifica a base. Registre a origem do arquivo separadamente.
