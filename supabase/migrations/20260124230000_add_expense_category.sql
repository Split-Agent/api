-- Adicionar coluna category como nullable (não quebra dados existentes)
ALTER TABLE public.expenses 
  ADD COLUMN IF NOT EXISTS category text DEFAULT NULL;

-- Adicionar constraint de valores permitidos
ALTER TABLE public.expenses 
  ADD CONSTRAINT expenses_category_check 
  CHECK (category IS NULL OR category IN (
    'food', 
    'transport', 
    'accommodation', 
    'entertainment', 
    'shopping', 
    'services', 
    'health', 
    'other'
  ));

-- Criar índice para filtros por categoria
CREATE INDEX IF NOT EXISTS idx_expenses_category ON public.expenses(category);
