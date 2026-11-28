# Envio automático de posts e vídeos para um grupo de WhatsApp

## Objetivo
Quando uma publicação ou um vídeo fica pronto no Estúdio, o sistema envia-o, sozinho ou à hora marcada, para um grupo de WhatsApp escolhido. O envio passa por um serviço não oficial que liga um número de WhatsApp por código QR.

## Decisões
- Serviço proposto: Whapi.cloud. Envia vídeo, imagem e texto para grupos que já existem, aceita o ficheiro por ligação e tem um período de teste. A alternativa é a Green API.
- Usar um número secundário. Há risco de a Meta bloquear o número. O número principal não deve ser usado.
- A chave do serviço fica guardada numa ligação segura. Nunca aparece no ecrã nem no código.

## Passos
1. Preparação pelo proprietário: criar a conta Whapi, ligar o número secundário por QR e guardar a chave na ligação segura.
2. Grupos: nas Definições, a secção «Grupos de WhatsApp» lista os grupos do número ligado. Escolhem-se os grupos autorizados, a que se pode dar um nome curto.
3. No Estúdio, cada publicação ou vídeo terá a opção «Enviar para grupo de WhatsApp». Permite escolher o grupo, editar a legenda e decidir entre «Agora» e uma data/hora (fuso de Lisboa, DD/MM/AAAA).
4. Envio automático: um trabalho do servidor verifica de minuto a minuto os envios agendados. Cada envio é reservado antes de chamar o serviço, para evitar duplicados.
5. Estado visível: cada envio fica marcado como «Agendado», «Enviado» ou «Falhou», com o motivo em linguagem simples e a ação «Tentar de novo».
6. Proteções: há um limite diário de envios por grupo e um intervalo mínimo entre mensagens, para reduzir o risco de bloqueio. Não se envia nada a contactos individuais.

## Restrições do proprietário
- O trabalho decorre no ramo local, sem deploy nem publicação até haver pedido explícito.
- Os testes reais usam só um grupo de teste e precisam de autorização.

## Detalhes técnicos
- Uma ligação personalizada à API Whapi (`gate.whapi.cloud`) e uma função servidor `whatsapp-grupos` com `listar-grupos`, `enviar` e `processar-agendados`, chamadas só por sessões autenticadas ou pelo cron.
- Tabelas novas com RLS por dono:
  - `wa_grupos`: id do grupo, nome, ativo, dono.
  - `wa_envios`: publicação/rascunho, grupo, legenda, url do media, agendado_para, estado, tentativa, erro, enviado_em.
- O media segue por URL pública temporária do armazenamento. O vídeo tem de ser MP4 H.264 com até 100 MB.
- Envios incertos (timeout) ficam «Por confirmar», sem reenvio automático, tal como no Getlate.
- Testes: a transição de estados e o bloqueio de duplicados.

## Riscos
- O número pode ser bloqueado pela Meta.
- O serviço é pago (cerca de 20 a 40 €/mês, valor a confirmar).
- Se o telemóvel desligar a sessão, os envios falham até se ler de novo o QR.
