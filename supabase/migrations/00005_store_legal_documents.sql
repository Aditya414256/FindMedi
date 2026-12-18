-- =============================================================================
-- FindMedicine — Store Owner Legal Documents at Signup
-- =============================================================================

-- 1. Add legal document columns to public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS drug_license_number text,
  ADD COLUMN IF NOT EXISTS store_certificate_path text,
  ADD COLUMN IF NOT EXISTS legal_document_path text,
  ADD COLUMN IF NOT EXISTS verification_status text DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'rejected'));

-- 2. Update handle_new_user trigger to persist drug_license_number if provided
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, phone, role, drug_license_number)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'phone', ''),
    COALESCE(NEW.raw_user_meta_data->>'role', 'customer'),
    NULLIF(COALESCE(NEW.raw_user_meta_data->>'drug_license_number', ''), '')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Create private storage bucket for store legal documents
INSERT INTO storage.buckets (id, name, public)
VALUES ('store-documents', 'store-documents', false)
ON CONFLICT (id) DO NOTHING;

-- 4. Storage RLS policies: store owners can upload and view their own documents
DROP POLICY IF EXISTS "Store owners can upload own legal documents" ON storage.objects;
CREATE POLICY "Store owners can upload own legal documents"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'store-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Store owners can view own legal documents" ON storage.objects;
CREATE POLICY "Store owners can view own legal documents"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'store-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
