# Republicar no TikTok, erro genérico da IA e ecrã bloqueado no Estúdio

## 1. Voltar a publicar o vídeo do Google Trends só no TikTok

O que confirmei (só leitura):
- Publicação de 11/12 às 11:35. LinkedIn, YouTube e Instagram foram aceites.
- Na tentativa do TikTok, o Getlate recusou o pedido de forma explícita: «conta desligada, volta a ligar». Nada foi publicado no TikTok.
- Mesmo assim, o sistema guardou esse envio como «por confirmar». Por isso bloqueia qualquer nova tentativa para o TikTok com «Consulta o histórico antes de repetir».

Passos:
1. Confirmar no Getlate, só a ler, que a conta TikTok voltou a ficar ligada e se o identificador da conta mudou ao religar. Se mudou, atualizar o identificador nos três sítios onde está guardado.
2. Confirmar no Getlate que não há nenhum post TikTok deste vídeo.
3. Com essa prova, marcar o envio do TikTok de 11:35 como «recusado». Os outros três envios ficam como estão.
4. Corrigir a regra que causou o bloqueio. Uma recusa explícita do serviço (conta desligada, pedido inválido, sem permissão) passa a ficar como «recusado» e permite repetir. Erros de rede, tempo esgotado ou respostas ambíguas continuam como «por confirmar» e bloqueados, como hoje.
5. Publicar o vídeo apenas no TikTok, uma única vez, com a legenda e as opções já guardadas.

## 2. Erro «Edge Function returned a non-2xx status code» (11:34)

- Surgiu no passo do vídeo, antes de publicar. O texto em inglês é a mensagem técnica crua: as funções de IA do Estúdio não leem a razão real do erro.
- Os registos do servidor dessa hora já não estão disponíveis, por isso a causa exata não está confirmada.
- Correção: ler a resposta real do servidor e mostrar uma mensagem clara em português, por exemplo «Sem créditos de IA», «A IA demorou demasiado» ou «Ficheiro de vídeo inacessível». Também registar o erro, para o diagnóstico da próxima vez.
- Depois, reproduzir no ecrã «Alt text → Regenerar» e «Queres que a IA prepare tudo por ti?» com o vídeo, para encontrar a causa. Cada tentativa gasta créditos, por isso só depois de autorizares.

## 3. «Gerar legenda com IA» e o ecrã que deixou de responder

- Na captura aparece a faixa «"ChatGPT" iniciou a depuração deste navegador». Uma extensão externa estava a controlar o browser, e isso pode bloquear cliques. Não tenho forma de confirmar daqui se foi essa a causa.
- O botão «Publicar Agora» aparece esbatido, com «A guardar…» por baixo. Isso indica que um gravação automática pode ter ficado pendurada, ou que a janela da IA deixou o ecrã bloqueado depois de fechar.
- Passos: reproduzir no browser de testes, sem extensões. Abrir «IA → Gerar legenda», fechar, gerar e aplicar, e verificar se o ecrã volta a aceitar cliques e se o «A guardar…» termina. Corrigir a causa encontrada. Se ficar demonstrado que foi a extensão, não alterar código e explicar como evitar.

## Detalhes técnicos

- Reserva: `social_publicacao_reservar` devolve qualquer linha existente para utilizador+destino+fase+post. Alteração por migração: ignorar linhas com `estado='recusado'`. `publish-to-getlate` (e `publish-proxy`/`submit-to-n8n`, que partilham o padrão) passam a classificar 4xx definitivos do Getlate (400/401/403/404/422, incluindo `ACCOUNT_DISCONNECTED`) como `recusado`, com o código devolvido ao ecrã. Timeouts, 5xx e erros de rede mantêm `incerto`. Isto respeita a regra de não expirar tentativas incertas.
- Correção pontual: `UPDATE social_publicacoes SET estado='recusado'` só na linha `tiktok:feed` do post `cdc0f1cd…`, depois de a verificação no Getlate não encontrar nenhum post TikTok.
- ID da conta TikTok fixo em `publish-to-getlate`, `sync-getlate-posts` e `src/types/publishing.ts`. Verificar com `GET /v1/accounts`.
- `aiService.invokeAICore`: em `FunctionsHttpError`, ler `error.context.json()` e passar `error`/`code` para `AIServiceError`.
- Testes: classificação recusado/incerto e mapeamento de erros da IA, junto a `src/test/social-publicacao-segura.test.ts`.

## Autorizações necessárias (instrução de 19/10)

Instalar as funções corrigidas e a migração no servidor, a alteração pontual dessa linha, a publicação real no TikTok e as tentativas de IA com créditos. Tudo o resto fica no ramo local.
