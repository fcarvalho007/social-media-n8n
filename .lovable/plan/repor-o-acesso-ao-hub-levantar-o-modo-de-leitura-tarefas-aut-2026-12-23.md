# Repor o acesso ao Hub (levantar o modo de leitura, tarefas automáticas paradas)

## O que foi confirmado agora

- O Hub inteiro está em modo de leitura: existe um bloqueio de escrita em 119 tabelas do Hub, 2 tabelas de contas (utilizadores e identidades) e 4 tabelas de ficheiros.
- A entrada dos dois emails não foi alterada. Falha porque, ao entrar, o Hub tem de gravar o registo da entrada e a sessão, e ambas as gravações são recusadas com «O Hub está em modo de leitura durante a migração.»
- As 8 tarefas automáticas estão paradas.
- Este bloqueio geral não está registado em nenhuma alteração do projeto; foi instalado diretamente na base de dados, fora desta conversa.

## O que vai ser feito

1. Aplicar uma única alteração registada à base de dados que:
   - remove o bloqueio de escrita das 119 tabelas do Hub;
   - neutraliza o bloqueio nas tabelas de contas e de ficheiros (passa a deixar gravar) e remove-o onde a base de dados o permitir.
2. Não tocar nas tarefas automáticas: as 8 continuam paradas.
3. Não tocar nas três pausas da newsletter (envio E-goi, subscrições, entrada de email), em nenhuma função, no site publicado, nem em dados.
4. Verificar:
   - contagem de bloqueios restantes e estado das 8 tarefas;
   - duas gravações de prova que não alteram nenhuma linha (registo de entradas e contas), que hoje são recusadas e têm de passar;
   - registos de erros da entrada depois de um dos dois emails entrar no Hub.
5. Guardar a alteração no histórico do projeto e reportar o resultado.

## Riscos e decisões pendentes

- Tudo o que for gravado neste Hub depois de reaberto não existe na cópia já sincronizada no destino da migração. Será preciso nova sincronização antes de qualquer corte definitivo.
- Com as tarefas paradas, publicações agendadas internamente, retoma do motor de conteúdos, limpeza de ficheiros e reconciliação do Motion Director não correm sozinhas.
- O envio da newsletter pela E-goi, as subscrições e a entrada de email continuam suspensos. Se também for para repor, é um passo separado.
- Se existir outro bloqueio que não seja visível na base de dados (por exemplo, numa função), a entrada pode continuar a falhar; nesse caso reporto a causa exata antes de alterar mais alguma coisa.

## Detalhes técnicos

Estado lido nesta sessão:

```text
esquema  gatilho               função                         n    dono da tabela
public   hub_corte_escritas    hub_corte.recusar_escrita      119  postgres
auth     hub_corte_escritas    hub_corte.recusar_escrita      2    supabase_auth_admin   (users, identities)
storage  hub_corte_escritas    hub_corte.proteger_ficheiros   4    supabase_storage_admin
storage  hub_corte_truncate    hub_corte.recusar_escrita      4    supabase_storage_admin
cron.job: 8 jobs, todos active=false
```

- `postgres` é dono das duas funções e do esquema `hub_corte`, mas não é membro de `supabase_auth_admin` nem de `supabase_storage_admin`, pelo que `DROP TRIGGER` em `auth.*` e `storage.*` pode ser recusado.
- Migração `0081` (uma transação, `lock_timeout` 5s):
  1. `CREATE OR REPLACE` de `hub_corte.recusar_escrita()` e `hub_corte.proteger_ficheiros()` com corpo de passagem (`STATEMENT` devolve `NULL`; `ROW` devolve `OLD` em `DELETE`, senão `NEW`). Isto desativa os 10 gatilhos de `auth`/`storage` sem depender de posse das tabelas.
  2. `DROP TRIGGER hub_corte_escritas` nas 119 tabelas de `public`, por ciclo sobre `pg_trigger` filtrado pela função em `hub_corte`.
  3. Tentativa de `DROP TRIGGER` nos 10 gatilhos de `auth`/`storage` dentro de um bloco que tolera apenas `insufficient_privilege`; os que ficarem são inertes.
  4. Esquema `hub_corte` e funções mantêm-se enquanto houver gatilhos a depender deles.
- Sem `cron.alter_job`, sem alterações a RLS, grants, secrets ou Edge Functions.
- Provas sem efeito em dados: `UPDATE public.auth_entradas SET email = email WHERE false` e `UPDATE auth.users SET email = email WHERE false` (gatilhos de nível de instrução disparam mesmo sem linhas).
- Verificação final em `pg_trigger`, `cron.job`, `postgres_logs` e `auth_logs`.
- Commit apenas com o ficheiro da migração, o journal e o snapshot.
