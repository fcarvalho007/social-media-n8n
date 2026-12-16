# Roadmap

## Após agendar, abrir o Histórico — 16/12/2026
- [x] Distinguir a tentativa submetida e abrir o Histórico só após sucesso total e conclusão local, incluindo duplicados/compressão
- [x] Texto do modal adequado ao agendamento e atualização das consultas do Histórico
- [x] 30 testes: regra de saída, progresso real, calendário e diagnósticos; compilação OK
- [x] Oito percursos no ecrã: sucesso, hoje, parcial, falha, imediato, duplicados, compressão e 375 px; escritas simuladas, sem envios reais
- [x] Revisão independente: corrigido reconhecimento de hora futura no próprio dia; preservado resumo parcial após confirmação
- [x] Registados avisos anteriores: lint nos ficheiros existentes e avisos de acessibilidade/ref no ecrã; fora desta intervenção
- [ ] Disponibilizar na app publicada — aguarda autorização expressa

## Motion Director → redes pelo Hub (md-publicar) — 15/12/2026
- [x] Autenticação: trim do segredo, substituição segura e reinstalação de md-publicar; testes com valores fictícios
- [ ] Confirmar chave correta a partir do Motion Director com so_validar — aguarda o proprietário
- [x] Funções md-publicar e md-cancelar instaladas; contas num só sítio; sincronização ignora estas publicações
- [x] Índices únicos, chave privada da confirmação automática e tarefa de 10 em 10 minutos (ligada)
- [x] Calendário: selo, arrasto bloqueado e eliminar com cancelamento no Zernio
- [x] Calendário: edição normal indisponível; modal e arrasto verificados no ecrã, em computador e telemóvel, com dados simulados e sem escritas
- [x] MD_DONO_USER_ID preenchido
- [x] MD_PUBLICAR_SEGREDO guardado; 401, 422, carregamento de teste e so_validar confirmados na função instalada
- [x] Registo permanente de envios (repetidos e limite diário não dependem do calendário)
- [ ] Carregamento de um vídeo grande (até 200 MB) e primeiro envio real — feitos pelo proprietário
- [ ] Dois ficheiros de teste em motion-director/teste-instalacao/ podem ser apagados — aguarda autorização

## Envio pela Brevo, em alternativa ao E-goi — 28/11/2026
- [x] Ligar a Brevo (ligação segura); remetente verificado frederico.carvalho@digitalfc.pt; plano Starter
- [x] Escolha «Serviço de envio» (E-goi/Brevo) na janela de envio; listas Brevo em Definições
- [x] Motor: criar/actualizar/disparar/estado pela Brevo; só «sent» conta como enviada; reconciliação por serviço
- [x] Cancelamentos e reactivações reflectidos também na Brevo
- [ ] Importação inicial: exportar do E-goi os contactos activos com consentimento e importar numa lista Brevo nova — aguarda o proprietário
- [ ] Aplicar supabase/pendente/brevo_fornecedor_listas.sql e instalar funções nl-* — aguarda autorização
- [ ] Cópia automática das novas subscrições E-goi → Brevo e webhook de cancelamentos da Brevo — depois da instalação
- [ ] Mostrar na janela de envio o número de contactos da lista Brevo
- [ ] Primeiro envio de teste para um único email — aguarda autorização

## Envio: o que falta, atalhos e «Enviar mesmo assim» — 27/11/2026

- [x] Lista do que falta agrupada por Destaque, em linguagem simples, com atalho para o painel de Briefs na peça certa
- [x] «Enviar mesmo assim» com confirmação; só os pontos dos Briefs deixam de travar; registado no histórico
- [ ] Experimentar no ecrã (janela de envio e atalho) — aguarda sessão de verificação
- [ ] Instalar no servidor — aguarda autorização

## Erro nos Destaques com Brief — 27/11/2026
- [x] Localizar a contagem por associações e a sincronização anterior à gravação
- [x] Corrigir sincronização após gravação, reconciliação sem apagar Briefs e aviso editorial em vez de 500
- [x] Executar 41 testes, lint do teste e grafo de 257 ficheiros; newsletter com sessão em 1454 px/375 px sem erros de execução ou transbordo horizontal
- [x] Confirmar visualmente três Destaques atuais, sem mudar a edição; todas as tentativas de escrita bloqueadas durante a verificação
- [ ] Instalar correção — aguarda autorização própria
- [ ] Validar gravação completa no servidor — aguarda instalação e autorização para modificar uma escolha de teste

## Instalação e teste do processamento 26/11/2026
- [x] Instalar apenas nl-api, com a correção de prazos e seleção recente, conforme autorização explícita
- [x] Executar 22 testes da Curadoria e verificar o grafo de 257 ficheiros
- [x] Processar um único lote autorizado de 10 itens: 15 notícias pendentes, 14 ferramentas, zero falhas; fila de 175 para 165
- [x] Confirmar os cartões na Curadoria com sessão iniciada e o trinco libertado; não aprovar notícias nem enviar/publicar
- [ ] Restantes integrações locais — aguardam autorização própria; este pedido não as inclui

## Instalação autorizada campanhas e isolamento 18/10/2026
- [x] Confirmar HEAD e árvore autorizados
- [x] Auditar dependências e aplicar pré-requisitos e DDL 0064/0065 em falta (0064–0066 Cloud)
- [x] Instalar duas funções Hub e dez funções sociais autorizadas
- [x] Verificar HTTP, isolamento real com rollback e leituras sociais sem publicação
- [x] Verificar entradas autenticadas: bloqueadas na pré-visualização sem variável de produção; sem campanha sintética
- [x] Executar 115 testes, 51 repetidos e grafo Edge de 255 ficheiros; consultar segurança e cron/worker
- [ ] Desativar send-scheduled-posts em Cloud → Jobs — bloqueado: UPDATE cron.job recusado por ambas as ferramentas (42501); endpoint retirado instalado, sem invocação

## Instalação consolidada Hub 18/10/2026
- [x] Confirmar commit/árvore e auditar compatibilidade Cloud
- [x] Aplicar 0062/0063 compatíveis, bucket privado e cron desligado
- [x] Publicar as duas funções Hub da correção 958ccf05, sem regenerar código
- [x] Validar HTTP real: API anónima 401, worker anónimo 401, origem estranha 403
- [x] URL pública já configurada em .env.production e preservada; operacao/estado autenticado 200 em 18/10/2026
- [x] Instalar configuração privada do worker desligado; auditar RLS/bucket/cron privado/inativo e zero jobs
- [x] Executar 26 testes isolados; auditar RLS, bucket privado, cron inativo e ausência de jobs
- [x] Relatar publicação manual e limitação de importação privada

## Complemento obrigatório 319 — verificação final
- [x] Confirmar três Briefs anónimos com noindex/nofollow e proteção dos restantes
- [x] Verificar HTML/texto/site/preview backup, fontes, formação e leituras literais; leitura direta LearnDash devolve 403, sem nova escrita
- [x] Verificar desktop/375px, navegação por teclado, Security e testes; 41 testes e grafo de 243 ficheiros aprovados
- [x] Confirmar ausência de envios e preservação de campanha970, crónica99178 e backup5264; reportar URLs e limitações

## Briefs em Compor e publicação de teste 319
- [x] Integrar gerar/rever/aprovar/abrir apenas os três destaques; preservar leituras prontas sem custos
- [x] Garantir destaques aprovados → Brief e restantes notícias → fonte em HTML/texto/web/backup
- [x] Propagar noindex/nofollow da edição pública de teste e proteger todos os rascunhos
- [x] Atualizar publicação web/snapshot público 319 pelo motor sem alterar campanha histórica/E-goi
- [x] Atualizar somente backup existente 5264 com os links; preservar crónica 99178
- [x] Testar acesso anónimo, Compor e renderizadores; nenhum email/campanha nova

## Briefs dos três destaques da edição 319
- [x] Confirmar conteúdos aprovados, fontes e destinos de formação
- [x] Apresentar plano para ativação e publicação limitada aos três Briefs existentes
- [x] Implementar ligações, acesso público seguro e formação após análise
- [x] Preencher e publicar somente os três Briefs, preservando leituras literalmente
- [x] Testar percurso público e ausência de exposição de rascunhos; verificar condições dos renderizadores sem enviar emails

- [x] Instalar PR #2 (commit a5a5f214): migração 0040, funções Edge e validações sem efeitos externos
- [x] Refinar o ecrã «Criar» com percursos Manual/IA, formatos reais e n8n discreto
- [x] Formatação parcial de texto com paridade no compositor e exportação
- [x] Simplificar a área Imagens e retirar Logótipo do seletor
- [x] Pesquisa e inserção de stickers GIPHY pelo servidor
- [x] Reprodução de stickers e duração editável no slide
- [x] Exportação MP4 por slide animado
- [x] Passagem de PNG/MP4 para o rascunho social
- [ ] Validar visualmente num documento real em desktop e 375 px — bloqueado por sessão de pré-visualização sem acesso ao projeto
- [x] Ajustar caixas de texto, edição imediata e seleção múltipla por área
- [x] Separar Giphy com GIFs, stickers e Clips (capa + animação)
- [x] Expor opções reais de imagem IA, quantidade, custo e modo profissional
- [x] Acrescentar duas direções IA editáveis, sem texto gerado na imagem, com custo explícito e aprovação

## Design das peças (plano aprovado 08/10/2026)
- [x] Etapa 1a: tipografia independente (Montserrat+Inter por defeito), 5 famílias de paleta, painel com Tipografia
- [x] Etapa 1b: funções de cor por elemento (papelCor) em vez de troca por hexadecimal; preferência por projeto no backend
- [x] Etapa 2: cinco direções (Impacto novo) e dez composições próprias; Minimalista/Contraste em "Estilos anteriores"
- [x] Etapa 3: ponto focal, ritmo pela narrativa, vista da sequência
- [x] Etapa 4: painel completo (alcance, comparação capa+interior+fecho, lista de páginas recompostas)
- [x] Decisão do dono: DM Serif só tem peso normal
- [x] Didático «Cartões» reais, zonas de leitura de story, comparação antes/depois e alcance por página/elemento
- [ ] Validação no ecrã com sessão iniciada (desktop e 375 px)

- [x] Redesenhar: imagens IA visíveis em slides de dados, recuperação ao reabrir e galeria de imagens já geradas do carrossel
- [x] Retirar visualmente notícias candidatas apenas da edição atual, com reposição sem afetar a curadoria comum
- [x] Corrigir Curar → Compor com fila «Por organizar» e ações de aprovação com dimensões iguais
- [x] Tornar «Aprovar» definitivo e «Remover da newsletter» específico da edição, preservando a curadoria
- [x] Permitir eliminar conteúdos no Painel e alternar entre conteúdos próprios e carrosséis da crónica
- [x] Adicionar título, subtítulo e nota editorial formatados a «Esta semana recomendo»
- [x] Refinar os Destaques numerados: categoria alinhada ao título e ritmo compacto no email e web
- [x] Impedir que uma imagem antiga inacessível da crónica provoque erro 500 e ecrã em branco
- [x] Corrigir o recorte de imagens da crónica e automatizar o URL após publicação

## Carrossel impactante (plano 22/10)
- [x] Ronda 1 (parcial): capa na zona segura com título Black, ícone por função, barra de progresso, seta de deslizar, avisos de carga (função)
- [ ] Ronda 0: auditoria visual com capturas do carrossel real
- [ ] Ronda 1: mostrar avisos de carga no ecrã; composição «segundo gancho» própria no slide 2
- [ ] Ronda 2: imagens gratuitas sugeridas por slide (proposta)
- [ ] Ronda 3: guias de zona segura no editor, dividir slide, texto alternativo por slide
- [ ] Ronda 4: validação nos seis estilos, desktop e 375 px
- [x] Capa: 3 propostas (Manifesto, Choque de dado, Fotografia imersiva) no passo Design
- [ ] Capa: validação visual desktop/375 px; «Trocar fotografia» com pesquisa gratuita diretamente na capa
- [x] Aviso de carga + «Dividir em dois slides» na Narrativa; segundo gancho no slide 2; «Zonas seguras» no editor; capas no painel Direção visual
- [ ] Ronda 2: fotografia gratuita sugerida por slide (aceitar/trocar) e «Trocar fotografia» na capa
- [ ] Ronda 4: validação dos seis estilos e exportação PNG/PDF de teste
- [x] Ronda 2: «Sugerir 3 fotografias» por slide; «Trocar fotografia» na capa
- [x] Carga de leitura no indicador de avisos; divisão com pré-visualização; «Em uso» nas capas; legenda das zonas seguras
- [ ] Ronda 4: capturas fiáveis dos seis estilos no canvas principal + exportação PNG/PDF de teste

- [x] Instalada no servidor a correção do limite diário de newsletters; lote de teste de 10: 10 notícias RSS, 0 falhas, newsletters adiadas sem IA

## Calendário: estado claro — 12/12/2026
- [x] Unificar estado de apresentação, faixa Hoje e detalhes
- [x] Validar 9 testes e ecrã real em desktop e 375 px; agendamento simulado sem escritas
- [ ] Integração/publicação — aguarda autorização própria
