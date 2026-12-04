-- ============================================================================
-- RukunKu: Skema SQL Notifikasi Push (PWA Web Push & APK Android FCM)
-- Jalankan 1x di Supabase SQL Editor (https://supabase.com/dashboard)
-- Project: tiaracandi-source (jzskyaftklluymxjnxwy)
-- ============================================================================

-- 1. Tabel langganan perangkat (PWA Browser & APK Android FCM Token)
CREATE TABLE IF NOT EXISTS public.rt_push_subscriptions (
  id TEXT PRIMARY KEY,
  resident_id TEXT,
  role TEXT NOT NULL DEFAULT 'warga',
  blok TEXT DEFAULT '',
  nama TEXT DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'pwa', -- 'pwa' | 'android'
  endpoint TEXT NOT NULL,
  p256dh TEXT DEFAULT '',
  auth TEXT DEFAULT '',
  fcm_token TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rt_push_sub_resident
  ON public.rt_push_subscriptions (resident_id);

CREATE INDEX IF NOT EXISTS idx_rt_push_sub_platform
  ON public.rt_push_subscriptions (platform);

-- 2. Tabel riwayat & antrean notifikasi (juga dipakai untuk notifikasi in-app & realtime)
CREATE TABLE IF NOT EXISTS public.rt_notifications (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL DEFAULT 'unpaid', -- 'resident' | 'unpaid' | 'all'
  target_resident_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  kategori TEXT NOT NULL DEFAULT 'tagihan_iuran', -- 'tagihan_iuran' | 'tgl10_reminder' | 'verifikasi'
  periode_bulan INTEGER,
  periode_tahun INTEGER,
  sent_by TEXT DEFAULT 'Pengurus RT',
  sent_role TEXT DEFAULT 'pengurus',
  delivered_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rt_notifications_created
  ON public.rt_notifications (created_at DESC);

-- 3. Aktifkan Row Level Security & Policy (konsisten dengan tabel RukunKu lainnya)
ALTER TABLE public.rt_push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rt_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow All rt_push_subscriptions" ON public.rt_push_subscriptions;
CREATE POLICY "Allow All rt_push_subscriptions"
  ON public.rt_push_subscriptions
  FOR ALL
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow All rt_notifications" ON public.rt_notifications;
CREATE POLICY "Allow All rt_notifications"
  ON public.rt_notifications
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- 4. Daftarkan ke publikasi Supabase Realtime agar warga/APK langsung menerima alert
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.rt_notifications;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END $$;
