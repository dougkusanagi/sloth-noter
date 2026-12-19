# 0060 — Uma sessão por pareamento de conta

Aceito em 2026-12-18.

## Contexto

O pareamento reutilizava o token de origem. O servidor via uma sessão e a revogação atingia todos os aparelhos com o mesmo token.

## Decisão

O aparelho de destino usa a sessão recebida para solicitar uma sessão própria em POST /v1/sessions/paired com os metadados de dispositivo existentes. O servidor valida a sessão, limita solicitações por conta e registra a nova sessão. O destino guarda o novo token no cofre. Credenciais antigas sem conta continuam no fluxo anterior.

## Alternativas e consequências

Exigir senha a cada pareamento eliminaria a conveniência do QR. A emissão de sessões independentes exige atualizar o servidor. A sessão de origem continua válida. Aparelhos já pareados com um token comum não podem ser distinguidos retroativamente.
