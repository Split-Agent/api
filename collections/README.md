# Collections para Testes

## Postman / Insomnia

Importe o arquivo `split-agent.postman_collection.json` no Postman ou Insomnia.

### Variáveis

Configure as variáveis antes de usar:

| Variável | Descrição | Exemplo |
|----------|-----------|---------|
| `baseUrl` | URL base da API | `http://localhost:3000` |
| `groupId` | UUID de um grupo existente | `123e4567-e89b-...` |
| `userId1` | UUID do primeiro usuário | `123e4567-e89b-...` |
| `userId2` | UUID do segundo usuário | `123e4567-e89b-...` |
| `userId3` | UUID do terceiro usuário (Carlos) | `123e4567-e89b-...` |
| `expenseId` | UUID de uma expense (após criar) | `123e4567-e89b-...` |
| `settlementId` | UUID de um settlement (após criar) | `123e4567-e89b-...` |

### Endpoints Admin Dashboard

| Endpoint | Descrição |
|----------|-----------|
| `GET /admin/dashboard/summary` | Cards de resumo (dados globais) |
| `GET /admin/dashboard/stats` | Estatísticas para gráficos |
| `GET /admin/dashboard/groups` | Lista de todos os grupos |

### Fluxo de Teste Sugerido

#### Admin Dashboard (Dados Globais)
1. **Get Admin Summary** - Ver cards de resumo (Total Expenses, Active Groups, Average Split, Pending Transactions)
2. **Get Admin Stats** - Ver gráficos (Expenses Over Time, Expenses by Category)
3. **Get Admin Groups** - Ver lista de todos os grupos com membros e total gasto

#### Expenses e Settlements
1. **Health Check** - Verificar se API está rodando
2. **List Groups** - Obter um `groupId` existente
3. **Get Group Members** - Obter `userId1` e `userId2`
4. **Create Expense** - Criar despesa com `userId1` como pagador
5. **Create Expense** - Criar outra despesa com `userId2` como pagador
6. **Get Group Balance** - Ver saldo de cada membro
7. **Calculate Settlements** - Gerar acertos automaticamente
8. **List Settlements** - Ver os acertos gerados
9. **Update Settlement Status** - Marcar como `paid`

### Exemplo de Cenário

```
Grupo: Viagem SP
Membros: Ana, Beto, Carlos

Despesas:
- Ana pagou R$ 150,00 (jantar)
- Beto pagou R$ 90,00 (transporte)
- Carlos pagou R$ 60,00 (lanche)

Total: R$ 300,00
Por pessoa: R$ 100,00

Balances:
- Ana: +R$ 50,00 (pagou 150, deve 100)
- Beto: -R$ 10,00 (pagou 90, deve 100)
- Carlos: -R$ 40,00 (pagou 60, deve 100)

Settlements gerados:
- Beto paga R$ 10,00 para Ana
- Carlos paga R$ 40,00 para Ana
```
