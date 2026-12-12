# Calendário: tornar claro o que está agendado

## O que se verificou
- Hoje (12/12) há 3 publicações e todas já foram publicadas (10:51, 11:20 e 14:19). Não há nenhum post agendado para hoje nem para os próximos dias.
- O modal engana: diz «Agendada para…» sempre que o post tem data, mesmo quando já foi publicado (todos os posts têm data guardada). Por isso um post publicado parece agendado.
- A etiqueta «Agendada» só aparece num estado antigo; posts agendados pelo Getlate não a recebem.
- No mês, os cartões são estreitos e só a cor distingue o estado (verde, laranja, azul tracejado); não há texto nem hora visível.

## Alterações
1. Um único estado por publicação, calculado num só sítio: Agendada (data futura e ainda não publicada), A publicar, Publicada, Falhou, Rascunho.
2. Modal: no topo, faixa grande com o estado e a hora certa — «Agendada para hoje às 18:30», «Publicada hoje às 14:19», «Falhou às …». Para agendadas, contagem «faltam 2 h 10 min» e as redes de destino.
3. Calendário: cada cartão mostra a hora e um ícone de estado (relógio = agendada, visto = publicada, alerta = falhou), não só cor.
4. Faixa «Hoje» acima do calendário: «Hoje: 2 agendadas · 3 publicadas» ou «Nada agendado para hoje», com clique para abrir cada uma.
5. Legenda das cores alinhada com os novos estados.

## Detalhes técnicos
- Novo `src/lib/calendario/estadoPublicacao.ts` (função pura, fuso de Lisboa) usado por `eventStyleGetter`, pelo modal e pela faixa «Hoje» em `src/pages/Calendar.tsx`.
- Testes unitários: publicado com data passada → «Publicada»; pendente com data futura → «Agendada»; falhado → «Falhou».
- Só alterações de ecrã; sem mudanças na base de dados nem nas publicações.
