# Corrigir a autenticação do `md-publicar`

## O que foi confirmado

Em `supabase/functions/md-publicar/index.ts`, o valor de `MD_PUBLICAR_SEGREDO` é comparado tal como é lido, sem remover espaços ou quebras de linha nas extremidades. Não foi consultado nem exposto o valor guardado.

## Passos

1. Aplicar `.trim()` apenas ao valor lido de `MD_PUBLICAR_SEGREDO`, mantendo a comparação em tempo constante, o comprimento mínimo e as respostas 401 inalteradas.
2. Executar `scripts/verificar-grafo-edge.py` e a verificação Deno aplicável à função.
3. Abrir novamente o formulário seguro para substituir `MD_PUBLICAR_SEGREDO`; aguardar a gravação antes de instalar.
4. Instalar apenas a função `md-publicar`, conforme autorizado neste pedido. Não publicar a aplicação nem alterar outras funções.
5. Confirmar que a função instalada responde e continua a recusar pedidos sem chave ou com chave errada. A confirmação com a chave correta deve ser feita a partir do Motion Director com `so_validar`, sem envio real, porque o formulário seguro não me revela o valor.
6. Guardar a correção na branch local, sem a integrar noutra branch.

## Verificação do segredo

Não serão apresentados o número de caracteres, prefixos, sufixos, hashes ou qualquer outra informação derivada do segredo. Também não será acrescentado código temporário para ler ou resumir o valor, pelo que não haverá código de inspeção para remover. O relatório final limitar-se-á a confirmar a substituição, a instalação e os resultados dos testes de autenticação.
