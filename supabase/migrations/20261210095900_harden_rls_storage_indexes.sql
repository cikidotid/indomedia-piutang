-- Security & Performance Hardening Migration for Indomedia Piutang
-- 1. Remove open testing_all_* policies (closes anon full-access & role bypass)
-- 2. Enforce admin vs kasir (user) RLS on clients, accounts, payments, transactions
-- 3. Restrict bukti-pembayaran bucket (5 MB, image/PDF only, admin-only delete)
-- 4. Revoke public/anon/authenticated EXECUTE on rls_auto_enable() & optimize indexes

-- [A] Drop all testing_all_* policies
DROP POLICY IF EXISTS testing_all_accounts ON public.accounts;
DROP POLICY IF EXISTS testing_all_clients ON public.clients;
DROP POLICY IF EXISTS testing_all_payments ON public.payments;
DROP POLICY IF EXISTS testing_all_products ON public.products;
DROP POLICY IF EXISTS testing_all_transaction_details ON public.transaction_details;
DROP POLICY IF EXISTS testing_all_transactions ON public.transactions;
DROP POLICY IF EXISTS testing_all_users ON public.users;

-- [B] Tighten RLS policies for admin vs user (kasir)
-- Clients: authenticated can SELECT/INSERT; UPDATE/DELETE remain admin-only
DROP POLICY IF EXISTS "authenticated all clients" ON public.clients;
DROP POLICY IF EXISTS "authenticated select clients" ON public.clients;
DROP POLICY IF EXISTS "authenticated insert clients" ON public.clients;
CREATE POLICY "authenticated select clients"
  ON public.clients FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "authenticated insert clients"
  ON public.clients FOR INSERT TO authenticated
  WITH CHECK (true);

-- Accounts: authenticated can SELECT; INSERT/UPDATE/DELETE admin-only
DROP POLICY IF EXISTS "authenticated all accounts" ON public.accounts;
DROP POLICY IF EXISTS "authenticated select accounts" ON public.accounts;
DROP POLICY IF EXISTS "admin insert accounts" ON public.accounts;
DROP POLICY IF EXISTS "admin update accounts" ON public.accounts;
DROP POLICY IF EXISTS "admin delete accounts" ON public.accounts;
CREATE POLICY "authenticated select accounts"
  ON public.accounts FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "admin insert accounts"
  ON public.accounts FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY "admin update accounts"
  ON public.accounts FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY "admin delete accounts"
  ON public.accounts FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- Payments: authenticated can SELECT & INSERT (non-Cash for kasir, all for admin); UPDATE/DELETE admin-only
DROP POLICY IF EXISTS "authenticated all payments" ON public.payments;
DROP POLICY IF EXISTS "authenticated select payments" ON public.payments;
DROP POLICY IF EXISTS "authenticated insert payments" ON public.payments;
DROP POLICY IF EXISTS "admin update payments" ON public.payments;
DROP POLICY IF EXISTS "admin delete payments" ON public.payments;
CREATE POLICY "authenticated select payments"
  ON public.payments FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "authenticated insert payments"
  ON public.payments FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT private.is_admin())
    OR lower(coalesce(metode, '')) <> 'cash'
  );
CREATE POLICY "admin update payments"
  ON public.payments FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));
CREATE POLICY "admin delete payments"
  ON public.payments FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- Transactions: add admin DELETE policy
DROP POLICY IF EXISTS "admin delete transactions" ON public.transactions;
CREATE POLICY "admin delete transactions"
  ON public.transactions FOR DELETE TO authenticated
  USING ((SELECT private.is_admin()));

-- [C] Storage bukti-pembayaran: 5 MB limit, image/PDF MIME types, admin-only delete
UPDATE storage.buckets
SET file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
WHERE id = 'bukti-pembayaran';

DROP POLICY IF EXISTS "authenticated hapus bukti" ON storage.objects;
DROP POLICY IF EXISTS "authenticated update bukti" ON storage.objects;
DROP POLICY IF EXISTS "admin hapus bukti" ON storage.objects;
CREATE POLICY "admin hapus bukti"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'bukti-pembayaran' AND (SELECT private.is_admin()));

-- [D] Function hardening & index optimization
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

DROP INDEX IF EXISTS public.users_auth_user_id_idx;
CREATE INDEX IF NOT EXISTS idx_payments_tanggal ON public.payments (tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_rekening_id ON public.transactions (rekening_id);
CREATE INDEX IF NOT EXISTS idx_transactions_created_by ON public.transactions (created_by);
