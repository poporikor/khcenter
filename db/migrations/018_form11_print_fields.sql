-- 감사 개편 3단계: [서식 제11호] 제공기록지 인쇄 필수 필드 보강
-- 기존 마이그레이션(001~017) 및 기존 데모 데이터 무훼손, 100% 멱등(idempotent) 설계.
-- 개인정보 최소 수집 원칙: 제공인력 생년월일(birth_date)은 선택 입력(nullable)으로 추가.
-- 미입력 시 인쇄 뷰에서는 빈 기재란('________')으로 표시한다.

ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS birth_date date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'staff_birth_date_range_check'
      AND conrelid = 'public.staff'::regclass
  ) THEN
    ALTER TABLE public.staff
      ADD CONSTRAINT staff_birth_date_range_check
      CHECK (
        birth_date IS NULL
        OR (birth_date >= DATE '1900-01-01' AND birth_date <= DATE '2100-12-31')
      );
  END IF;
END $$;

COMMENT ON COLUMN public.staff.birth_date IS
  '제공인력 생년월일(선택 입력/nullable, 개인정보 최소 수집 원칙). [서식 제11호] 미입력 시 빈 기재란 표시.';
