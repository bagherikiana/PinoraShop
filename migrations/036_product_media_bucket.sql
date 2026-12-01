INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('pinora-product-media', 'pinora-product-media', true, 48000000,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4'])
ON CONFLICT (id) DO NOTHING;
