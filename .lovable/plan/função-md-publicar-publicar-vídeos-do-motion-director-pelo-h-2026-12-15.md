# Função `md-publicar`: publicar vídeos do Motion Director pelo Hub

## Objetivo

O Motion Director (no Mac) passa a enviar vídeo, capa e legendas para o Hub, que agenda ou publica pelo Getlate/Zernio e regista tudo no calendário. O fluxo manual de publicação e o aspeto do Hub não mudam, exceto no calendário (ponto 6).

A imagem enviada com o pedido (ecrã do Teams) não parece estar relacionada; foi ignorada.

## O que foi confirmado no projeto

- O mapa de contas está repetido em `publish-to-getlate` e `sync-getlate-posts`, com os mesmos seis valores.
- O bucket `publications` é público e não tem limite próprio de tamanho.
- `posts` não tem índice único em `workflow_id`; os valores atuais de `source` são `getlate`, `n8n_workflow` e vazio.
- A sincronização cria/atualiza registos por `getlate:<id>`, por isso hoje duplicaria uma publicação do Motion Director.
- No calendário, apagar só remove a linha da base de dados e arrastar só muda a data local; nada é comunicado ao Zernio.
- O calendário já conhece o estado «A publicar» (`publishing`).
- Os segredos `MD_PUBLICAR_SEGREDO` e `MD_DONO_USER_ID` não existem; `GETLATE_API_TOKEN` e `NL_PUBLIC_BASE_URL` existem. Não existe `GETLATE_BASE_URL`: o endereço está fixo no código.
- As tarefas automáticas existentes guardam a chave numa tabela só legível pelo servidor e leem-na no momento da chamada.

## Passos

1. **Confirmar a API do Zernio (só leitura da documentação).** Verificar `POST /v1/tools/validate/post`, a pesquisa por `externalId`, `DELETE /v1/posts/{id}` e os campos por rede. Se algum ponto diferir do pedido, aviso antes de avançar.
2. **Contas num só sítio.** Criar `_shared/getlate-contas.ts` com o mapa e o endereço base (lê `GETLATE_BASE_URL`, com o endereço atual por omissão). Importar em `md-publicar`, `publish-to-getlate` e `sync-getlate-posts`, sem outra alteração nessas duas.
3. **Base de dados (migração).**
   - Índice único parcial em `posts (workflow_id)` onde `source = 'motion_director'` e o estado é `publishing`, `scheduled` ou `published`.
   - Índice único em `posts_drafts` para a origem `motion_director` (`video_id` + `versao`).
   - Tabela pequena, só do servidor, com a chave da tarefa automática, e função que a acorda.
   - Tarefa de 10 em 10 minutos, criada desligada; só se liga depois de a função estar instalada e testada. Não faz chamadas quando não há registos por tratar.
4. **Função `md-publicar`** (`verify_jwt = false`, sem CORS), com a lógica em `_shared/md/` para poder ser testada:
   - Autenticação por `x-md-chave` em tempo constante; 401 sem pormenores; dono sempre de `MD_DONO_USER_ID`; nada sensível nos registos.
   - `pedir-upload`, `enviar` (`agora`, `agendar`, `rascunho`, `so_validar`), `estado`, `cancelar` e `reconciliar` (interna), como descrito no pedido.
   - Um só pedido ao Zernio com todas as redes; `agora` usa agendamento a 2 minutos, nunca `publishNow`.
   - Ordem do registo: linha em `posts` como `publishing` → chamada → `scheduled` ou `failed`. Sem resposta: procura por `externalId` antes de decidir; se continuar incerto, fica `publishing` para a reconciliação, nunca reenvia.
   - Limite de 10 envios por dia (hora de Lisboa), contado pelos registos `motion_director` do dia; acima disso 429.
   - Repetidos: 409 com data e redes, garantido pelo índice único.
   - `url_hub` por `linkApp()`.
5. **Sincronização.** `sync-getlate-posts` ignora publicações com `externalId` a começar por `motion-director:` e também qualquer id do Zernio já ligado a um registo `motion_director` (segunda proteção, caso a listagem não devolva o `externalId`).
6. **Calendário**, só para registos `motion_director`:
   - capa e selo «Motion Director»;
   - arrastar bloqueado, com o aviso «Muda a data a partir do Motion Director»;
   - apagar um agendado cancela primeiro no Zernio; se o cancelamento falhar, o registo fica e o erro é mostrado.
7. **Testes** (sem publicar nada de verdade): os seis casos do pedido, com o Zernio simulado nos testes de envio; contra a função instalada só 401, 422 e `so_validar`.
8. **Instalação e segredos.** Pedir `MD_PUBLICAR_SEGREDO` (colado por si, mínimo 32 caracteres), preencher `MD_DONO_USER_ID` com o id da conta dona das publicações, instalar as funções, ligar a tarefa automática e confirmar.

## Decisões que tomei e que pode contrariar

- **Apagar no calendário.** O navegador não pode usar a chave do script, e o pedido quer `md-publicar` sem CORS. Proponho uma função pequena à parte, `md-cancelar`, que só aceita a sessão do dono e só cancela registos `motion_director` agendados. A alternativa seria abrir CORS em `md-publicar` para essa única operação.
- **Reserva de envio.** O projeto exige uma reserva durável antes de qualquer escrita externa nas redes. Aqui o próprio registo em `posts` (criado antes da chamada, com índice único) cumpre esse papel, sem expiração automática. Atualizo a regra em `AGENTS.md` para incluir este caso.
- **Dono dos registos.** Uso a conta com que tem publicado (a que está agora ligada na pré-visualização). Confirmo o id na base de dados antes de gravar o segredo e não o mostro no chat.

## Pormenores técnicos

```text
Mac (script) --x-md-chave--> md-publicar --> Zernio (1 publicação, N redes)
                                  |                 ^
                                  v                 |
                               posts  <-- reconciliar (pg_cron 10 min)
Calendário --sessão do dono--> md-cancelar --> Zernio DELETE --> apaga posts
```

- Ficheiros novos: `supabase/functions/md-publicar/index.ts`, `supabase/functions/md-cancelar/index.ts`, `supabase/functions/_shared/getlate-contas.ts`, `supabase/functions/_shared/md/{validacao,corpo-zernio,registo,estado}.ts`, `src/test/md-publicar.test.ts`.
- Ficheiros alterados: `publish-to-getlate/index.ts` e `sync-getlate-posts/index.ts` (import do mapa; filtro na sincronização), `supabase/config.toml` (blocos das duas funções), `src/pages/Calendar.tsx` (ler `source` e `workflow_id`, selo, bloqueio de arrasto, cancelar ao apagar), `AGENTS.md`.
- Validação com Zod; caminhos aceites só sob `<dono>/motion-director/`, com verificação de existência no bucket; a função nunca aceita URLs.
- `quando`: exige desvio horário explícito, 5 minutos a 90 dias; enviado em UTC com `timezone: "Europe/Lisbon"` (teste: `2026-07-01T19:00:00+01:00` → `18:00Z`).
- `estado`: `partial` → `published` com as redes falhadas em `error_log`; links por rede em `external_post_ids`, preservando `getlate`.
- `rascunho`: mesma forma de linha que o `nl-conteudos`; atualização sem tocar em `user_id` nem `project_id`.
- Depois das alterações: `scripts/verificar-grafo-edge.py` e `deno check`.

## Riscos e pontos a saber

- Instalar `publish-to-getlate` e `sync-getlate-posts` com o mapa partilhado leva também o que estiver pendente nesses ficheiros na versão local. Antes de instalar, comparo com o que está em produção e digo-lhe o que seguiria junto.
- Vídeos até 200 MB dependem do limite geral de ficheiros do projeto; confirmo-o antes e aviso se for preciso subi-lo.
- Um registo `motion_director` apagado diretamente na base de dados continua agendado no Zernio; o calendário passa a impedir isso, mas outros ecrãs que apaguem publicações serão revistos no mesmo passo.
- O primeiro envio real fica para si.
