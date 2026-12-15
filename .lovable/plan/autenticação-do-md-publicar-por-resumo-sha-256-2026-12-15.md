# Autenticação do `md-publicar` por resumo SHA-256

## Objetivo

Substituir apenas a validação da chave do script: deixar de ler `MD_PUBLICAR_SEGREDO` e aceitar `x-md-chave` apenas quando o seu SHA-256, em hexadecimal minúsculo, coincidir com a constante fornecida. Não publicar a aplicação nem fazer envios reais.

## Alteração

1. Em `supabase/functions/md-publicar/index.ts`, calcular o SHA-256 do valor recebido em `x-md-chave` e comparar o resumo com `74c2f6029e60a94928a71561194af212abac878b98bfefc7ff50402d7e867b4a` através de `timingSafeEqual`, usando valores binários de comprimento fixo.
2. Manter a resposta 401 atual quando o cabeçalho faltar ou o resumo não coincidir.
3. Remover somente a leitura e a validação de `MD_PUBLICAR_SEGREDO`; não apagar nem alterar o segredo guardado no Cloud.
4. Não alterar a validação de `x-md-worker`, a operação `reconciliar`, as restantes operações, a base de dados, outras funções ou qualquer parte visível da aplicação.

## Verificação e instalação

- Adaptar apenas o teste de autenticação existente ao novo método e executar os testes relevantes, sem chamadas pagas nem publicações.
- Executar `scripts/verificar-grafo-edge.py` e a verificação de tipos Deno da função.
- Instalar exclusivamente `md-publicar`.
- Confirmar na função instalada que um pedido sem `x-md-chave` e um pedido com uma chave errada continuam a receber 401; não testar uma chave válida sem a conhecer e não fazer qualquer envio real.
- Guardar a alteração na branch local, sem publicar a app.
