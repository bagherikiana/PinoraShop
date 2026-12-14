UPDATE public.products
SET category = 'mascara', updated_at = now()
WHERE product_id = 'note-lash-up-click-71251'
  AND category IS DISTINCT FROM 'mascara';
