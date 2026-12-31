# 0069 — Transcrição e leitura locais

Status aceito em 2026-12-31.

O editor precisa separar texto ditado de comandos que alteram notas. Reconhecimento remoto enviaria áudio a outro serviço. Embutir os modelos aumentaria todas as instalações.

O aplicativo instalado baixa sob demanda os pesos de reconhecimento e detecção de fala, verifica SHA-256 e executa o [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) localmente. A revisão e a licença estão em src-tauri/vendor/tinyasr. O microfone é ativado pelo usuário por até 30 segundos. O app não salva o áudio em arquivo. A leitura usa vozes locais do sistema.

O interpretador compartilhado gera uma prévia e confere o conteúdo anterior antes de aplicar. O escopo é a biblioteca pessoal ativa. A transcrição incorporada à nota segue as regras normais de histórico, backup e sincronização. Não há alteração no formato das notas. O primeiro download exige rede e a leitura depende das vozes instaladas.
