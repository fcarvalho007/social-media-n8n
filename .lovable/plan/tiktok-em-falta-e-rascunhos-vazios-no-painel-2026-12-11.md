# TikTok em falta e rascunhos vazios no Painel

## O que verifiquei (só leitura)
- **TikTok:** ainda não foi publicado. A única tentativa é a das 11:35, que ficou marcada como recusada. Não há nenhum envio posterior. A conta TikTok aparece como ligada e válida no Getlate. O LinkedIn, o YouTube e o Instagram foram aceites às 11:35.
- **«Sem imagem associada» no Painel:** são rascunhos guardados, não publicações. Há 15 rascunhos abertos:
  - 5 estão completamente vazios, sem legenda nem imagem (26/11, 28/11, 01/12, 08/12 e 11/12 às 10:00). Parecem gravações automáticas feitas ao abrir o editor e sair sem escrever nada, ou seja, restos de testes ou de sessões abandonadas.
  - 3 são cópias repetidas do post do Google Trends (10:05, 10:56 e 11:37), criadas em cada tentativa de publicação.
  - Os restantes têm conteúdo real.

## Passos
1. **Republicar o vídeo só no TikTok**, com a sua autorização expressa: um único envio para a conta TikTok através do Getlate, reutilizando o vídeo e a legenda do post do Google Trends. Confirmo o resultado no histórico. Não volto a enviar para as outras redes.
2. **Limpar rascunhos**, também só com autorização:
   - apagar os 5 rascunhos vazios;
   - apagar as 2 cópias mais antigas do Google Trends e manter a das 11:37.
   - Os rascunhos com conteúdo real não são apagados.
3. **Evitar que voltem a aparecer:**
   - o editor deixa de guardar automaticamente rascunhos sem legenda e sem ficheiros;
   - uma nova tentativa de publicação atualiza o rascunho que já existe, em vez de criar uma cópia.
4. **Painel:** os cartões sem imagem e sem legenda passam a dizer «Rascunho vazio» e mostram um botão para apagar.

## Detalhes técnicos
- Rascunhos estão em `posts_drafts` (status `draft`) e o Painel lê-os através de `usePendingContent` / `PendingThumbnail`.
- Para que o passo 3 respeite a autoria, a gravação do editor deve atualizar pelo id existente, sem reescrever `user_id` ou `project_id`.
- Testes: um rascunho sem legenda e sem ficheiros não é gravado, e repetir a publicação não duplica o rascunho.
