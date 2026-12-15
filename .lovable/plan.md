# Concluir os pendentes seguros do Motion Director no calendário

## Objetivo

Fechar as falhas de interface e de verificação do Motion Director sem fazer envios reais, alterar publicações, instalar funções ou publicar a app.

## Estado confirmado

- As publicações com `source = motion_director` já mostram o selo «Motion Director».
- O arrasto destas publicações já é interceptado e apresenta o aviso «Muda a data a partir do Motion Director».
- O botão «Editar» continua visível no modal e abre o editor normal do Hub, apesar de a data e o cancelamento serem geridos pelo Motion Director.
- Existem testes para identificar publicações do Motion Director e decidir quando é obrigatório cancelar remotamente, mas o bloqueio do arrasto ainda não foi verificado no ecrã.

## Alterações

1. Impedir que o botão «Editar» abra o editor normal para publicações do Motion Director.
2. Mostrar no modal uma indicação curta de que a edição e a alteração da data se fazem no Motion Director.
3. Manter inalterados os botões «Eliminar» e «Fechar», incluindo o cancelamento remoto já existente.
4. Não mudar o comportamento das publicações das restantes origens nem dos rascunhos.
5. Atualizar a lista de pendentes com o resultado da verificação, sem marcar como concluído o primeiro envio real.

## Verificação

- Acrescentar um teste à regra que decide quando a edição normal deve ficar indisponível.
- Executar os testes existentes do calendário e do Motion Director.
- Na pré-visualização, com uma publicação simulada do Motion Director e todas as escritas bloqueadas:
  - confirmar que «Editar» já não abre o editor normal;
  - confirmar a indicação para editar no Motion Director;
  - tentar arrastar a publicação e confirmar o aviso, sem qualquer atualização da data;
  - confirmar que o modal continua a permitir fechar e iniciar o cancelamento previsto.
- Repetir a verificação principal em computador e numa largura de 375 px.
- Confirmar que não existem erros de compilação nem erros de execução relacionados com a alteração.

## Detalhes técnicos

- Alteração limitada a `src/pages/Calendar.tsx`, às regras em `src/lib/calendario/motionDirector.ts` e aos respetivos testes.
- Sem novas dependências, migrações, alterações de autenticação, segredos, quotas ou funções Edge.
- O trabalho fica apenas na branch local e na pré-visualização.

## Fora deste passo

- Primeiro envio real e carregamento de um vídeo grande: ficam para o proprietário.
- Publicação da app e qualquer instalação no servidor: aguardam autorização explícita.
- Alteração da frequência da confirmação automática: mantém-se como está.
- Brevo, newsletter e outros pendentes antigos: não fazem parte deste plano.
