# Após agendar, abrir o Histórico

## Resultado pretendido
Quando um agendamento termina com sucesso em todas as redes selecionadas, fechar o modal de progresso e abrir automaticamente o Histórico de publicações, no separador «Tudo», com a lista atualizada. Confirmar claramente «Publicação agendada», sem apresentar o agendamento como publicação já realizada.

Falhas, resultados parciais e publicações imediatas mantêm o resumo aberto. Não haverá envios reais durante os testes.

## Alterações
1. Guardar o modo da tentativa efetivamente submetida, para distinguir agendamento de publicação imediata sem depender de alterações posteriores no formulário.
2. Executar a transição apenas depois de terminar a tentativa e as operações locais existentes, com ambas as fases em sucesso e todas as redes concluídas sem erros. Fechar/repor o progresso e abrir `/publication-history?tab=all`, uma única vez.
3. Atualizar os dados do Histórico antes da navegação, para não apresentar uma lista antiga.
4. Usar texto de agendamento no resumo do modal quando aplicável; preservar os detalhes de erros e resultados parciais.
5. Cobrir também a continuação após confirmação de duplicado e após confirmação de compressão, sem alterar as respetivas regras.

## Detalhes técnicos
- O fluxo está em `ManualCreate.tsx`, `usePublishOrchestrator.ts`, `usePublishWithProgress.ts` e `ManualCreateModals.tsx`; a apresentação do resultado está em `PublishProgressModal.tsx`.
- `executePublish` devolve `true` também em sucessos parciais: esse valor isolado não pode autorizar a navegação.
- O progresso pode marcar todas as redes concluídas antes de terminarem as operações finais. A saída deve esperar também pelo fim da execução, evitando desmontar o ecrã prematuramente.
- Invalidar as consultas existentes `publication-attempts` e `publication-posts`. Reutilizar a navegação e o cliente de consultas atuais, sem novas dependências.
- Limitar as alterações ao fluxo e apresentação associados; sem alterações a funções instaladas, autenticação, fornecedores, tabelas ou regras de envio.

## Validação
- Testes da regra: agendamento com sucesso total abre o Histórico; parcial, falha, progresso incompleto e publicação imediata não abrem; a transição não se repete.
- Verificar os caminhos normal, confirmação de duplicado e compressão.
- Verificação no ecrã com respostas simuladas e chamadas de envio bloqueadas: agendamento abre Histórico atualizado, falha/parcial mantêm detalhes, publicação imediata mantém o resumo; computador e telemóvel de 375 px.
- Consultar a compilação e executar os testes relevantes; registar eventuais problemas antigos separadamente.

## Entrega e limites
Guardar o trabalho local e atualizar a lista de pendentes. Não publicar a app, instalar funções ou executar agendamentos/envios reais. A disponibilização na app publicada fica dependente de autorização expressa posterior.
