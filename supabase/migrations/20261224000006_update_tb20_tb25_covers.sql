-- Upgrade TB 20 cover from SVG fallback to verified photorealistic tb-20-v2.jpg
-- (heat gun upright in metal safety stand + red tear strip pointing straight UP)
-- and replace TB 25 generic cartoon clipart with SOL-branded editorial cover-tb-25.svg.

UPDATE public.toolboxes
SET cover_image_url = '/toolbox-images/covers/tb-20-v2.jpg',
    thumbnail_url = '/toolbox-images/covers/tb-20-v2.jpg',
    updated_at = now()
WHERE sort_order = 20
  AND lower(title) LIKE '%warmtepistol%';

UPDATE public.toolboxes
SET cover_image_url = '/toolbox-images/diagrams/cover-tb-25.svg',
    thumbnail_url = '/toolbox-images/diagrams/cover-tb-25.svg',
    updated_at = now()
WHERE sort_order = 25
  AND lower(title) LIKE '%psychosociale%';
