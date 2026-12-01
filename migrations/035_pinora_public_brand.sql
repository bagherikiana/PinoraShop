UPDATE public.site_content
SET title = regexp_replace(title, 'AI[ -]+Cartel', 'PINORA', 'gi'),
    subtitle = regexp_replace(subtitle, 'AI[ -]+Cartel', 'PINORA', 'gi'),
    announcement = regexp_replace(announcement, 'AI[ -]+Cartel', 'PINORA', 'gi'),
    updated_at = now(),
    version = version + 1
WHERE concat_ws(' ', title, subtitle, announcement) ~* 'AI[ -]+Cartel';
