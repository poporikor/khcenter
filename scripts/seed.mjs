import { randomUUID, scryptSync, randomBytes } from "node:crypto";
import pg from "pg";
import { ADMIN_URL, APP_DB, loadEnv } from "./env.mjs";

loadEnv();

const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";

const hash = (password) => {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
};

const adminUrl = new URL(ADMIN_URL);
adminUrl.pathname = `/${APP_DB}`;
const db = new pg.Client({ connectionString: adminUrl.toString() });
await db.connect();

const id = () => randomUUID();
const today = (hour, minute) =>
  `(date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') + interval '${hour} hours ${minute} minutes') AT TIME ZONE 'Asia/Seoul'`;
const daysAgo = (days, hour, minute) =>
  `(date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') - interval '${days} days' + interval '${hour} hours ${minute} minutes') AT TIME ZONE 'Asia/Seoul'`;
const daysFromNow = (days, hour, minute) =>
  `(date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') + interval '${days} days' + interval '${hour} hours ${minute} minutes') AT TIME ZONE 'Asia/Seoul'`;

try {
  await db.query("BEGIN");
  // Consent and payroll ledger/policy tables are append-only; replacing demo tenants is the one deliberate exception.
  const appendOnlyTables = [
    ["consent_records", "consent_records_append_only"],
    ["consent_documents", "consent_documents_append_only"],
    ["payroll_events", "payroll_events_guard"],
    ["staff_payroll_profiles", "staff_payroll_profiles_append_only"],
    ["payroll_policy_versions", "payroll_policy_versions_append_only"],
    ["retro_payment_cases", "retro_payment_cases_guard"],
    ["cashbook_entries", "cashbook_entries_guard"],
    ["audit_export_packages", "audit_export_packages_guard"],
    ["report_documents", "report_documents_guard"],
    ["session_signatures", "session_signatures_append_only"],
    ["guardian_signatures", "guardian_signatures_append_only"],
  ];
  for (const [table, trigger] of appendOnlyTables) {
    const exists = await db.query("SELECT to_regclass($1) AS name", [`public.${table}`]);
    if (!exists.rows[0]?.name) continue;
    await db.query(`ALTER TABLE ${table} DISABLE TRIGGER ${trigger}`);
    await db.query(`DELETE FROM ${table} WHERE tenant_id = ANY($1)`, [[TENANT_A, TENANT_B]]);
    await db.query(`ALTER TABLE ${table} ENABLE TRIGGER ${trigger}`);
  }
  await db.query("DELETE FROM play_missions WHERE tenant_id = ANY($1)", [[TENANT_A, TENANT_B]]);
  await db.query("DELETE FROM tenants WHERE id = ANY($1)", [[TENANT_A, TENANT_B]]);

  await db.query(
    "INSERT INTO tenants (id, name) VALUES ($1, $2), ($3, $4)",
    [TENANT_A, "경희언어심리지원센터 (데모)", TENANT_B, "2호 테스트 센터 (격리 확인용)"],
  );
  await db.query("SELECT app.seed_consent_documents(id) FROM tenants WHERE id = ANY($1)", [[TENANT_A, TENANT_B]]);
  await db.query("SELECT app.seed_payroll_policy_defaults(id) FROM tenants WHERE id = ANY($1)", [[TENANT_A, TENANT_B]]);
  await db.query("SELECT app.seed_audit_guard_rules_defaults(id) FROM tenants WHERE id = ANY($1)", [[TENANT_A, TENANT_B]]);
  await db.query("SELECT app.seed_audit_checklist_defaults(id) FROM tenants WHERE id = ANY($1)", [[TENANT_A, TENANT_B]]);

  const users = {
    owner: { id: id(), name: "김원장", email: "owner@khcenter.test", role: "owner", pw: "Owner1234!" },
    manager: { id: id(), name: "이실장", email: "manager@khcenter.test", role: "manager", pw: "Manager1234!" },
    therapist1: { id: id(), name: "박치료", email: "therapist@khcenter.test", role: "therapist", pw: "Therapist1234!" },
    therapist2: { id: id(), name: "최치료", email: "therapist2@khcenter.test", role: "therapist", pw: "Therapist1234!" },
    guardian: { id: id(), name: "김보호", email: "guardian@khcenter.test", role: "guardian", pw: "Guardian1234!" },
    ownerB: { id: id(), name: "B센터 원장", email: "owner-b@khcenter.test", role: "owner", pw: "OwnerB1234!" },
  };
  for (const u of Object.values(users)) {
    const tenantId = u.id === users.ownerB.id ? TENANT_B : TENANT_A;
    await db.query(
      `INSERT INTO users (id, tenant_id, email, name, password_hash)
       VALUES ($1, $2, $3, $4, $5)`,
      [u.id, tenantId, u.email, u.name, hash(u.pw)],
    );
    await db.query(
      `INSERT INTO tenant_members (tenant_id, user_id, role, status)
       VALUES ($1, $2, $3, 'active')`,
      [tenantId, u.id, u.role],
    );
  }

  const staff = {
    therapist1: id(),
    therapist2: id(),
    ownerB: id(),
  };
  await db.query(
    `INSERT INTO staff (id, tenant_id, user_id) VALUES
       ($1, $5, $3), ($2, $5, $4), ($6, $7, $8)`,
    [staff.therapist1, staff.therapist2, users.therapist1.id, users.therapist2.id, TENANT_A, staff.ownerB, TENANT_B, users.ownerB.id],
  );

  const guardians = {
    kim: id(),
    park: id(),
    lee: id(),
  };
  await db.query(
    `INSERT INTO guardians (id, tenant_id, user_id, name, relation, phone) VALUES
       ($1, $4, $5, '김보호', 'mother', '010-0000-0001'),
       ($2, $4, NULL, '박보호', 'father', '010-0000-0002'),
       ($3, $4, NULL, '이보호', 'mother', '010-0000-0003')`,
    [guardians.kim, guardians.park, guardians.lee, TENANT_A, users.guardian.id],
  );

  // 사업 6종은 코드가 아니라 설정 데이터다. 단가·등급·한도는 비워 둔다.
  const serviceTypePresets = [
    { code: "dev_rehab", name: "발달재활", category: "voucher", cycle: "evoucher_3period", badge: "sage", order: 1 },
    { code: "infant_dev", name: "영유아발달지원", category: "local", cycle: "evoucher_3period", badge: "blue", order: 2 },
    { code: "edu_office", name: "교육청 바우처", category: "edu", cycle: "monthly", badge: "lavender", order: 3 },
    { code: "child_psy", name: "아동·청소년 심리지원", category: "local", cycle: "evoucher_3period", badge: "coral", order: 4 },
    { code: "private", name: "일반 자비", category: "private", cycle: "immediate", badge: "sand", order: 5 },
    { code: "school_support", name: "학교지원", category: "school", cycle: "term", badge: "amber", order: 6 },
  ];
  const serviceTypes = {};
  for (const preset of serviceTypePresets) {
    const serviceTypeId = id();
    serviceTypes[preset.code] = serviceTypeId;
    await db.query(
      `INSERT INTO service_types
         (id, tenant_id, code, name, category, billing_cycle, badge_key, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        serviceTypeId,
        TENANT_A,
        preset.code,
        preset.name,
        preset.category,
        preset.cycle,
        preset.badge,
        preset.order,
      ],
    );
  }

  for (const tenantId of [TENANT_A, TENANT_B]) {
    for (const [code, label, sortOrder] of [
      ["speech", "언어치료", 1],
      ["play", "놀이치료", 2],
      ["art", "미술치료", 3],
      ["sensory", "감각통합", 4],
      ["cognitive", "인지치료", 5],
      ["counseling", "심리상담", 6],
      ["other", "기타", 7],
    ]) {
      await db.query(
        `INSERT INTO service_areas (id, tenant_id, code, label, sort_order)
         VALUES ($1, $2, $3, $4, $5)`,
        [id(), tenantId, code, label, sortOrder],
      );
    }
  }

  for (const [code, conflictCode, sameAreaOnly, serviceArea, conflictsArea] of [
    ["child_psy", "dev_rehab", false, null, null],
    ["child_psy", "infant_dev", false, null, null],
    ["edu_office", "dev_rehab", true, null, null],
    ["school_support", "dev_rehab", false, null, "speech"],
  ]) {
    await db.query(
      `INSERT INTO service_overlap_rules
         (tenant_id, service_type_id, conflicts_with_service_type_id,
          same_area_only, service_area, conflicts_area)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        TENANT_A,
        serviceTypes[code],
        serviceTypes[conflictCode],
        sameAreaOnly,
        serviceArea,
        conflictsArea,
      ],
    );
  }

  await db.query("SELECT app.seed_service_profile_defaults($1)", [TENANT_A]);

  const clients = {
    haneul: id(),
    seojun: id(),
    jiwoo: id(),
    bChild: id(),
  };
  await db.query(
    `INSERT INTO clients (id, tenant_id, name, birth_date, gender, primary_staff_id, referral_source) VALUES
       ($1, $5, '김하늘', '2019-03-12', 'female', $6, '지역아동센터'),
       ($2, $5, '박서준', '2021-08-04', 'male',   $6, '보호자 소개'),
       ($3, $5, '이지우', '2018-11-23', 'male',   $7, '네이버 예약'),
       ($4, $8, 'B센터 아동', '2020-01-01', 'female', $9, '테스트')`,
    [clients.haneul, clients.seojun, clients.jiwoo, clients.bChild, TENANT_A, staff.therapist1, staff.therapist2, TENANT_B, staff.ownerB],
  );

  await db.query(
    `INSERT INTO client_guardians
       (tenant_id, client_id, guardian_id, role, is_legal_rep, is_payer, is_notifier, is_signer, can_view_report) VALUES
       ($1, $2, $3, 'mother', true, true, true, true, true),
       ($1, $4, $3, 'mother', true, false, true, true, true),
       ($1, $5, $6, 'father', true, true, true, true, true)`,
    [TENANT_A, clients.haneul, guardians.kim, clients.seojun, clients.jiwoo, guardians.lee],
  );

  const registrations = {};
  for (const registration of [
    { client: "haneul", code: "dev_rehab", area: "speech", status: "active", exceptionStatus: "none" },
    {
      client: "haneul",
      code: "child_psy",
      area: "counseling",
      status: "pending",
      exceptionStatus: "pending",
      reason: "보호자 요청으로 심리지원 병행 상담",
      evidence: "보호자 상담 기록(가짜) 2026-12-04",
      requestedBy: users.manager.id,
    },
    { client: "seojun", code: "infant_dev", area: "speech", status: "active", exceptionStatus: "none" },
    { client: "jiwoo", code: "edu_office", area: "speech", status: "active", exceptionStatus: "none" },
    { client: "jiwoo", code: "private", area: null, status: "active", exceptionStatus: "none" },
  ]) {
    const registrationId = id();
    registrations[`${registration.client}:${registration.code}`] = registrationId;
    await db.query(
      `INSERT INTO client_service_registrations
         (id, tenant_id, client_id, service_type_id, area, area_memo, status, exception_status,
          exception_reason, exception_evidence, requested_by, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)`,
      [
        registrationId,
        TENANT_A,
        clients[registration.client],
        serviceTypes[registration.code],
        registration.area,
        registration.areaMemo ?? null,
        registration.status,
        registration.exceptionStatus,
        registration.reason ?? null,
        registration.evidence ?? null,
        registration.requestedBy ?? null,
      ],
    );
  }

  // 바우처 잔여는 수기 입력·차감. 소멸 예정 1건과 잔여 부족을 데모로 둔다.
  for (const account of [
    { key: "haneul:dev_rehab", remaining: 2, expiresIn: 20 },
    { key: "seojun:infant_dev", remaining: 1, expiresIn: 80 },
    { key: "jiwoo:edu_office", remaining: 8, expiresIn: 200 },
  ]) {
    const [, code] = account.key.split(":");
    const version = (
      await db.query(
        `SELECT v.id, v.monthly_session_limit, v.term_session_limit, v.grade_table->0 AS grade
         FROM service_profile_versions v
         JOIN service_types st ON st.id = v.service_type_id AND st.tenant_id = v.tenant_id
         WHERE v.tenant_id = $1 AND st.code = $2
         ORDER BY v.version DESC LIMIT 1`,
        [TENANT_A, code],
      )
    ).rows[0];
    const grade = version.grade;
    await db.query(
      `INSERT INTO voucher_accounts
         (tenant_id, registration_id, profile_version_id, grade_code, grade_label, income_basis,
          government_support, self_pay, period_start, period_end, monthly_limit, term_limit,
          remaining_sessions, expires_on, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
               date_trunc('year', current_date)::date,
               (date_trunc('year', current_date) + interval '1 year - 1 day')::date,
               $9, $10, $11, (current_date + ($12 || ' days')::interval)::date, $13)`,
      [
        TENANT_A,
        registrations[account.key],
        version.id,
        grade.code,
        grade.label,
        grade.incomeBasis,
        grade.governmentSupport,
        grade.selfPay,
        version.monthly_session_limit,
        version.term_session_limit,
        account.remaining,
        String(account.expiresIn),
        users.owner.id,
      ],
    );
  }

  for (const payment of [
    { client: "haneul", code: "dev_rehab", category: "copay", amount: 10000, memo: "본인부담 수납(가짜)" },
    { client: "jiwoo", code: "private", category: "private", amount: 70000, memo: "자비 회기 수납(가짜)" },
  ]) {
    await db.query(
      `INSERT INTO payments
         (tenant_id, client_id, service_registration_id, billing_month, category, amount,
          paid_on, method, memo, created_by)
       VALUES ($1, $2, $3, date_trunc('month', current_date)::date, $4, $5,
               current_date, '카드', $6, $7)`,
      [
        TENANT_A,
        clients[payment.client],
        registrations[`${payment.client}:${payment.code}`],
        payment.category,
        payment.amount,
        payment.memo,
        users.manager.id,
      ],
    );
  }

  // 200명 규모 검색·페이지 나눔 확인용 가짜 아동/보호자.
  const pad3 = (value) => String(value).padStart(3, "0");
  const fakeGuardians = [];
  for (let i = 1; i <= 120; i += 1) {
    const guardianId = id();
    fakeGuardians.push(guardianId);
    await db.query(
      `INSERT INTO guardians (id, tenant_id, user_id, name, relation, phone)
       VALUES ($1, $2, NULL, $3, $4, $5)`,
      [
        guardianId,
        TENANT_A,
        `테스트보호자${pad3(i)}`,
        i % 3 === 0 ? "father" : "mother",
        `010-9000-${pad3(i)}`,
      ],
    );
  }

  for (let i = 1; i <= 200; i += 1) {
    const clientId = id();
    const birthYear = 2014 + (i % 9);
    const month = String((i % 12) + 1).padStart(2, "0");
    const day = String(((i * 7) % 28) + 1).padStart(2, "0");
    await db.query(
      `INSERT INTO clients
         (id, tenant_id, name, birth_date, gender, age_group, status, primary_staff_id, referral_source)
       VALUES ($1, $2, $3, $4, $5, 'child', $6, $7, $8)`,
      [
        clientId,
        TENANT_A,
        `테스트아동${pad3(i)}`,
        `${birthYear}-${month}-${day}`,
        i % 2 === 0 ? "male" : "female",
        i % 11 === 0 ? "prospect" : "active",
        i % 2 === 0 ? staff.therapist2 : staff.therapist1,
        i % 4 === 0 ? "지역아동센터" : "보호자 소개",
      ],
    );
    await db.query(
      `INSERT INTO client_guardians
         (tenant_id, client_id, guardian_id, role, is_legal_rep, is_payer, is_notifier,
          is_signer, can_view_report)
       VALUES ($1, $2, $3, 'mother', true, $4, true, true, true)`,
      [TENANT_A, clientId, fakeGuardians[(i - 1) % fakeGuardians.length], i % 3 === 0],
    );
    if (i % 10 === 0) {
      await db.query(
        `INSERT INTO client_guardians
           (tenant_id, client_id, guardian_id, role, is_legal_rep, is_payer, is_notifier,
            is_signer, can_view_report)
         VALUES ($1, $2, $3, 'father', true, false, false, false, true)`,
        [TENANT_A, clientId, fakeGuardians[(i + 7) % fakeGuardians.length]],
      );
    }
  }

  const appointments = {};
  const rows = [
    ["a1", clients.haneul, staff.therapist1, "1층 언어실", today(10, 0), today(10, 40), "scheduled"],
    ["a2", clients.seojun, staff.therapist1, "1층 언어실", today(11, 0), today(11, 40), "scheduled"],
    ["a3", clients.jiwoo, staff.therapist2, "2층 감각실", today(13, 30), today(14, 10), "scheduled"],
    ["a4", clients.haneul, staff.therapist2, "1층 언어실", today(15, 0), today(15, 40), "scheduled"],
    ["m1", clients.haneul, staff.therapist1, "1층 언어실", daysAgo(1, 10, 0), daysAgo(1, 10, 40), "done"],
    ["m2", clients.seojun, staff.therapist1, "1층 언어실", daysAgo(1, 11, 0), daysAgo(1, 11, 40), "done"],
    ["n1", clients.jiwoo, staff.therapist2, "2층 감각실", daysAgo(2, 13, 30), daysAgo(2, 14, 10), "done"],
    ["b1", clients.bChild, staff.ownerB, "B실", today(10, 0), today(10, 40), "scheduled"],
  ];
  for (const [key, clientId, staffId, room, start, end, status] of rows) {
    const apptId = id();
    appointments[key] = apptId;
    const serviceRegistrationId =
      clientId === clients.haneul
        ? registrations["haneul:dev_rehab"]
        : clientId === clients.seojun
          ? registrations["seojun:infant_dev"]
          : clientId === clients.jiwoo
            ? registrations[`jiwoo:${status === "done" ? "private" : "edu_office"}`]
            : null;
    await db.query(
      `INSERT INTO appointments
         (id, tenant_id, client_id, staff_id, room, start_at, end_at, status, service_registration_id)
       VALUES ($1, $2, $3, $4, $5, ${start}, ${end}, $6, $7)`,
      [
        apptId,
        key === "b1" ? TENANT_B : TENANT_A,
        clientId,
        staffId,
        room,
        status,
        serviceRegistrationId,
      ],
    );
  }

  // 반복 일정·보강 화면 확인용 가짜 회기. 실제 아동 데이터가 아니다.
  const seriesId = id();
  const seriesUntil = new Date(Date.now() + 35 * 86400000).toISOString().slice(0, 10);
  const recurrence = JSON.stringify({ frequency: "weekly", weekdays: [], until: seriesUntil });
  for (const offset of [1, 3, 5]) {
    await db.query(
      `INSERT INTO appointments
         (id, tenant_id, client_id, staff_id, room, start_at, end_at, kind, status,
          series_id, recurrence_rule)
       VALUES ($1, $2, $3, $4, '1층 언어실', ${daysFromNow(offset, 9, 0)}, ${daysFromNow(
         offset,
         9,
         40,
       )}, 'regular', 'scheduled', $5, $6::jsonb)`,
      [id(), TENANT_A, clients.seojun, staff.therapist1, seriesId, recurrence],
    );
  }

  const missedId = id();
  appointments.missed = missedId;
  await db.query(
    `INSERT INTO appointments (id, tenant_id, client_id, staff_id, room, start_at, end_at, status)
     VALUES ($1, $2, $3, $4, '1층 언어실', ${daysAgo(3, 16, 0)}, ${daysAgo(3, 16, 40)}, 'no_show')`,
    [missedId, TENANT_A, clients.seojun, staff.therapist1],
  );

  const noteDraft = {
    domain: "speech",
    domain_memo: "",
    goal: "",
    activity: "그림카드 분류",
    child_response: "",
    evaluation: "",
    next_plan: "",
  };
  const noteFull = {
    domain: "speech",
    domain_memo: "",
    goal: "두 단어 조합 산출",
    activity: "그림카드 분류",
    child_response: "스스로 3회 시도",
    evaluation: "목표 단어 조합 3회 중 2회 성공",
    next_plan: "'왜?' 질문 넣기",
  };

  const noteId = id();
  await db.query(
    `INSERT INTO session_notes
       (id, tenant_id, appointment_id, content, status, approved_by, approved_at, created_by, updated_by)
     VALUES ($1, $2, $3, $4::jsonb, 'approved', $5, now(), $5, $5)`,
    [noteId, TENANT_A, appointments.n1, JSON.stringify(noteFull), users.therapist2.id],
  );
  await db.query(
    "UPDATE session_notes SET content = $1::jsonb, status = 'draft', approved_at = NULL WHERE id = $2",
    [JSON.stringify(noteDraft), noteId],
  );
  await db.query(
    "UPDATE session_notes SET content = $1::jsonb, status = 'approved', approved_by = $2, approved_at = now(), updated_by = $2 WHERE id = $3",
    [JSON.stringify(noteFull), users.therapist2.id, noteId],
  );

  await db.query(
    `INSERT INTO notification_outbox (tenant_id, recipient_guardian_id, channel, category, dedupe_key, payload)
     VALUES ($1, $2, 'push', 'next_day_appointment', $3, '{"children":["김하늘"]}'::jsonb)`,
    [TENANT_A, guardians.kim, "demo:next-day"],
  );

  // 급여 관리 가짜 시드 데이터 (실데이터 금지): 정책 프리셋 + 치료사 개별 프로필 + 근무표·출퇴근 + 전월 마감 + 당월 원장(PE-01~04) + 이의 1건.
  const policyRes = await db.query(
    `SELECT id FROM payroll_policy_versions
     WHERE tenant_id = $1 ORDER BY version DESC LIMIT 1`,
    [TENANT_A],
  );
  const policyId = policyRes.rows[0].id;

  await db.query(
    `INSERT INTO staff_payroll_profiles
       (tenant_id, staff_id, version, effective_from, pay_mode, center_share_percent, therapist_share_percent, note, created_by)
     VALUES ($1, $2, 1, DATE '2026-01-01', 'revenue_share', 50, 50, '가짜 시드: 매출 배분제(50:50) 예시', $3)`,
    [TENANT_A, users.therapist2.id, users.owner.id],
  );

  const shift1Id = id();
  const shift2Id = id();
  await db.query(
    `INSERT INTO staff_shifts (id, tenant_id, staff_id, starts_at, ends_at, kind, note, created_by)
     VALUES
       ($1, $3, $4, ${daysAgo(1, 9, 0)}, ${daysAgo(1, 18, 0)}, 'regular', '정규 근무(가짜)', $6),
       ($2, $3, $5, ${daysAgo(1, 10, 0)}, ${daysAgo(1, 17, 0)}, 'regular', '정규 근무(가짜)', $6),
       ($7, $3, $4, ${today(9, 0)}, ${today(18, 0)}, 'regular', '오늘 근무(가짜)', $6)`,
    [shift1Id, shift2Id, TENANT_A, users.therapist1.id, users.therapist2.id, users.owner.id, id()],
  );

  await db.query(
    `INSERT INTO work_attendance
       (tenant_id, staff_id, shift_id, kind, occurred_at, source, confidence, device_id, verified, adjusted_by, adjust_reason)
     VALUES
       ($1, $2, $4, 'in', ${daysAgo(1, 8, 56)}, 'face_terminal', 0.962, 'dev-front-01', true, NULL, NULL),
       ($1, $2, $4, 'out', ${daysAgo(1, 18, 4)}, 'manual', NULL, NULL, true, $6, '단말기 누락 수동 보정(가짜)'),
       ($1, $3, $5, 'in', ${daysAgo(1, 10, 2)}, 'face_terminal', 0.610, 'dev-front-01', false, NULL, NULL),
       ($1, $3, $5, 'out', ${daysAgo(1, 17, 1)}, 'nfc', NULL, 'dev-nfc-01', true, NULL, NULL)`,
    [TENANT_A, users.therapist1.id, users.therapist2.id, shift1Id, shift2Id, users.owner.id],
  );

  const monthDates = (
    await db.query(
      `SELECT
         date_trunc('month', (now() AT TIME ZONE 'Asia/Seoul')::date)::date AS curr_month,
         to_char(date_trunc('month', (now() AT TIME ZONE 'Asia/Seoul')::date)::date, 'YYYY-MM') AS curr_month_key,
         (date_trunc('month', (now() AT TIME ZONE 'Asia/Seoul')::date) - interval '1 month')::date AS prev_month,
         (date_trunc('month', (now() AT TIME ZONE 'Asia/Seoul')::date) + interval '1 month')::date AS next_month`,
    )
  ).rows[0];

  const prevPeriodId = id();
  const currPeriodId = id();
  await db.query(
    `INSERT INTO payroll_periods (id, tenant_id, period, status, policy_version_id, note)
     VALUES
       ($1, $3, $4, 'open', $6, '전월 마감 완료(가짜 시드)'),
       ($2, $3, $5, 'open', $6, '이번 달 정산 진행 중(가짜 시드)')`,
    [prevPeriodId, currPeriodId, TENANT_A, monthDates.prev_month, monthDates.curr_month, policyId],
  );

  const policySnap = JSON.stringify({
    policyVersion: 1,
    payMode: "per_session",
    defaultSessionUnitAmount: 25000,
    centerSharePercent: 50,
    therapistSharePercent: 50,
    cancelPayRate: 50,
    noShowPayRate: 50,
    requireNoteApproval: false,
  });

  // 전월 확정 원장(마감 전 입력 후 마감 처리)
  const prevCancelId = id();
  await db.query(
    `INSERT INTO payroll_events
       (id, tenant_id, staff_id, kind, pay_period, attribution_period, quantity, unit_amount,
        settled_amount, offset_of_event_id, policy_snapshot, explanation, created_by)
     VALUES
       ($1, $2, $3, 'session', $4, $4, 4, 25000, 100000, NULL, $5::jsonb, '정규 회기 4건 × 25,000원 = 100,000원', $6),
       ($7, $2, $3, 'cancel', $4, $4, 1, 25000, 12500, NULL, $5::jsonb, '당일취소 50% 1건 12,500원', $6),
       ($8, $2, $3, 'makeup', $4, $4, 1, 25000, 25000, NULL, $5::jsonb, '보강 완료 1건 25,000원', $6),
       ($9, $2, $3, 'adjustment', $4, $4, 1, -12500, -12500, $7, $5::jsonb, '취소수당 상계 -12,500원(보강 완료)', $6),
       ($10, $2, $11, 'session', $4, $4, 3, 35000, 105000, NULL, $5::jsonb, '매출 배분(50%) 3건 × 35,000원 = 105,000원', $6)`,
    [
      id(),
      TENANT_A,
      users.therapist1.id,
      monthDates.prev_month,
      policySnap,
      users.owner.id,
      prevCancelId,
      id(),
      id(),
      id(),
      users.therapist2.id,
    ],
  );

  // 전월 마감 + 스냅샷 명세 발행 (원장 세션 컨텍스트로 트리거 규칙 준수)
  await db.query("SELECT set_config('app.tenant_id', $1, true)", [TENANT_A]);
  await db.query("SELECT set_config('app.user_id', $1, true)", [users.owner.id]);
  await db.query(
    `UPDATE payroll_periods
     SET status = 'closed', closed_by = $1, closed_at = now()
     WHERE id = $2`,
    [users.owner.id, prevPeriodId],
  );
  await db.query(
    `INSERT INTO payroll_statements
       (tenant_id, period_id, staff_id, total_amount, gross_amount, external_deduction_amount,
        external_deduction_note, net_reference_amount, breakdown, issued_by)
     VALUES
       ($1, $2, $3, 125000, 125000, 4125, '세무 대리인 3.3% 원천징수 참고 입력(가짜)', 120875,
        '{"byKind":{"session":{"count":1,"amount":100000},"cancel":{"count":1,"amount":12500},"makeup":{"count":1,"amount":25000},"adjustment":{"count":1,"amount":-12500}},"attributionTotal":125000,"payPeriodTotal":125000}'::jsonb, $5),
       ($1, $2, $4, 105000, 105000, 0, '세금·4대보험은 외부 회계·세무 처리 대상', 105000,
        '{"byKind":{"session":{"count":1,"amount":105000}},"attributionTotal":105000,"payPeriodTotal":105000}'::jsonb, $5)`,
    [TENANT_A, prevPeriodId, users.therapist1.id, users.therapist2.id, users.owner.id],
  );

  // 당월 진행 중 원장: PE-01(당일취소/노쇼), PE-02(보강 상계), PE-03(대타 귀속), PE-04(결제월·귀속월 분리), 일지 미승인 경고
  const currCancelId = id();
  const currNoShowId = id();
  await db.query(
    `INSERT INTO payroll_events
       (id, tenant_id, staff_id, appointment_id, kind, pay_period, attribution_period,
        quantity, unit_amount, settled_amount, offset_of_event_id, original_staff_id,
        policy_snapshot, explanation, note_warning, created_by)
     VALUES
       ($1, $2, $3, $4, 'session', $7, $7, 1, 25000, 25000, NULL, NULL, $10::jsonb,
        '회기 완료(김하늘) 1건 × 25,000원 = 25,000원', '일지 미승인(정책 OFF: 경고만 표시)', $11),
       ($12, $2, $3, $5, 'session', $8, $7, 1, 25000, 25000, NULL, NULL, $10::jsonb,
        '회기 완료(박서준) 1건 × 25,000원 = 25,000원 (결제월 익월 이연)', '일지 미승인(정책 OFF: 경고만 표시)', $11),
       ($13, $2, $3, $6, 'no_show', $7, $7, 1, 25000, 12500, NULL, NULL, $10::jsonb,
        '노쇼 50% 1건 12,500원 (박서준)', NULL, $11),
       ($14, $2, $3, NULL, 'cancel', $7, $7, 1, 25000, 12500, NULL, NULL, $10::jsonb,
        '당일취소 50% 1건 12,500원', NULL, $11),
       ($15, $2, $3, NULL, 'makeup', $7, $7, 1, 25000, 25000, NULL, NULL, $10::jsonb,
        '보강 완료 1건 25,000원', NULL, $11),
       ($16, $2, $3, NULL, 'adjustment', $7, $7, 1, -12500, -12500, $14, NULL, $10::jsonb,
        '취소수당 상계 -12,500원(보강 완료)', NULL, $11),
       ($17, $2, $9, $18, 'session', $7, $7, 1, 35000, 35000, NULL, NULL, $10::jsonb,
        '회기 완료(이지우, 매출 70,000원 × 50%) = 35,000원', NULL, $11),
       ($19, $2, $9, NULL, 'substitute', $7, $7, 1, 25000, 25000, NULL, $3, $10::jsonb,
        '대타(박치료→최치료) 귀속: 최치료 25,000원', NULL, $11)`,
    [
      id(),
      TENANT_A,
      users.therapist1.id,
      appointments.m1,
      appointments.m2,
      appointments.missed,
      monthDates.curr_month,
      monthDates.next_month,
      users.therapist2.id,
      policySnap,
      users.owner.id,
      id(),
      currNoShowId,
      currCancelId,
      id(),
      id(),
      id(),
      appointments.n1,
      id(),
    ],
  );

  await db.query(
    `INSERT INTO payroll_disputes
       (tenant_id, staff_id, period_id, event_id, body, status)
     VALUES ($1, $2, $3, $4, '박서준 회기 노쇼 건이 당일 보호자 연락 지연으로 대기 40분 진행되어 확인 요청드립니다.(가짜)', 'open')`,
    [TENANT_A, users.therapist1.id, currPeriodId, currNoShowId],
  );

  // M2.5 지도점검·감사 원스톱 가짜 시드 (실데이터 금지)
  await db.query(
    `INSERT INTO org_profile
       (tenant_id, org_name, representative_name, business_reg_no, provider_reg_no,
        designated_municipality, address, phone, email, opened_on, designation_expires_on,
        facility_area_sqm, therapy_room_count, liability_insurance_carrier,
        liability_insurance_policy_no, liability_insurance_expires_on,
        next_inspection_on, quality_eval_on, designated_services, history, rules_docs, updated_by)
     VALUES (
       $1, '경희언어심리지원센터 (데모)', '김원장', '000-00-00000', 'JEJU-DEMO-2026-001',
       '제주특별자치도 제주시', '제주특별자치도 제주시 테스트로 214, 3층(가짜)', '064-000-0000', 'demo@khcenter.test',
       DATE '2021-03-01', (current_date + interval '240 days')::date,
       132.50, 5, '테스트손해보험(가짜)', 'POL-DEMO-2026-01', (current_date + interval '18 days')::date,
       (current_date + interval '45 days')::date, DATE '2027-06-30',
       '["발달재활","영유아발달지원","교육청 바우처","아동·청소년 심리지원","일반 자비","학교지원"]'::jsonb,
       '[{"date":"2021-03-01","event":"센터 개원 (가짜 시드)"},{"date":"2021-04-15","event":"발달재활·지역사회서비스 제공기관 지정 (가짜)"},{"date":"2026-01-01","event":"사업 프로필 6종 체계 정비 (가짜)"}]'::jsonb,
       '[{"version":"v1.0","effectiveFrom":"2021-03-01","title":"기관 운영규정 제정(가짜)","summary":"조직·인사·급여·회계·물품 기본 규정"},{"version":"v2.0","effectiveFrom":"2026-01-01","title":"기관 운영규정 개정(가짜)","summary":"분리 회계·감사 대비·개인정보 파기 조항 보강"}]'::jsonb,
       $2
     )`,
    [TENANT_A, users.owner.id],
  );

  await db.query(
    `INSERT INTO staff_hr_documents
       (tenant_id, staff_id, doc_type, title, issuer, document_no, issued_on, expires_on,
        status, pii_masked_confirmed, verified_by, verified_at, memo, created_by)
     VALUES
       ($1, $2, 'hr_card', '김원장 인사카드 (가짜)', '자체 작성', 'HR-001', DATE '2026-01-02', NULL, 'verified', true, $2, now(), '가짜 시드', $2),
       ($1, $2, 'liability_insurance', '기관장 배상책임보험 증권 (가짜)', '테스트손해보험', 'LI-2026-01', DATE '2025-12-20', (current_date + interval '18 days')::date, 'verified', true, $2, now(), '만료 D-30 경고 확인용(가짜)', $2),
       ($1, $3, 'employment_contract', '이실장 근로계약서 (가짜)', '센터', 'EC-002', DATE '2026-01-02', DATE '2026-12-31', 'verified', true, $2, now(), '가짜 시드', $2),
       ($1, $4, 'license', '박치료 언어재활사 1급 자격증 (가짜)', '보건복지부', 'LIC-DEMO-101', DATE '2020-02-20', NULL, 'verified', true, $2, now(), '주민번호 뒷자리 마스킹 완료(가짜)', $2),
       ($1, $4, 'employment_contract', '박치료 근로계약서 (가짜)', '센터', 'EC-003', DATE '2026-01-02', DATE '2026-12-31', 'verified', true, $2, now(), '가짜 시드', $2),
       ($1, $4, 'social_insurance', '박치료 4대보험 가입확인서 (가짜)', '국민건강보험공단', 'SI-DEMO-101', DATE '2026-01-10', (current_date + interval '120 days')::date, 'verified', true, $2, now(), '가짜 시드', $2),
       ($1, $4, 'training', '박치료 2026 보수교육 이수증 (가짜)', '언어재활사협회', 'TR-DEMO-101', DATE '2026-03-15', (current_date + interval '6 days')::date, 'verified', true, $2, now(), '만료 D-7 임박 테스트(가짜)', $2),
       ($1, $5, 'license', '최치료 언어재활사 2급 자격증 (가짜)', '보건복지부', 'LIC-DEMO-102', DATE '2022-02-20', NULL, 'pending', true, NULL, NULL, '치료사 제출 확인 대기(가짜)', $5)`,
    [TENANT_A, users.owner.id, users.manager.id, users.therapist1.id, users.therapist2.id],
  );

  await db.query(
    `INSERT INTO facility_safety_logs
       (tenant_id, category, title, inspected_on, cycle_days, next_due_on, inspector_id,
        inspector_name, result, findings, corrective_action, created_by)
     VALUES
       ($1, 'fire_safety', '2026 하반기 소방시설·소화기 정기점검 (가짜)', (current_date - interval '25 days')::date, 180,
        (current_date + interval '155 days')::date, $2, '이실장', 'pass', '소화기 압력·비상구 유도등 정상', '', $2),
       ($1, 'facility_inspection', '치료실 모서리 보호대 및 잠금장치 점검 (가짜)', (current_date - interval '10 days')::date, 180,
        (current_date + interval '170 days')::date, $2, '이실장', 'fix_needed', '2층 감각실 출입문 완충재 교체 필요', '완충재 발주 완료, 주중 부착 예정', $2)`,
    [TENANT_A, users.manager.id],
  );

  await db.query(
    `INSERT INTO case_meetings
       (tenant_id, client_id, client_ids, meeting_type, held_at, duration_minutes, location, title,
        chair_user_id, participant_user_ids, participant_names, agenda, discussion_summary,
        decisions, follow_up_plan, status, approved_by, approved_at, created_by, updated_by)
     VALUES
       ($1, $2, ARRAY[$2, $3]::uuid[], 'regular_case', ${daysAgo(5, 17, 30)}, 60, '3층 회의실',
        '12월 정기 사례회의 — 언어·감각 연계 목표 점검 (가짜)',
        $4, ARRAY[$4, $5, $6]::uuid[], ARRAY['김원장', '박치료', '최치료'],
        '김하늘·박서준 6개월 평가 대비 목표 조정',
        '두 단어 조합 자발 산출 빈도 증가 확인. 가정 연계 5분 놀이 미션 적용 논의.(가짜)',
        '다음 회기부터 의문사 질문 목표 추가, 보호자 월간 피드백 공유',
        '차기 회의 시 6개월 평가표 초안 검토',
        'approved', $4, now(), $5, $4),
       ($1, $3, ARRAY[$3]::uuid[], 'individual_case', ${daysAgo(1, 18, 0)}, 40, '1층 언어실',
        '박서준 개별 사례 검토 초안 (가짜)',
        $5, ARRAY[$5]::uuid[], ARRAY['박치료'],
        '결석 후 보강 회기 집중도 보완',
        '보강 일정 조정 및 보호자 상담 내용 정리 초안.(가짜)',
        '원장 검토 요청', '', 'draft', NULL, NULL, $5, $5)`,
    [TENANT_A, clients.haneul, clients.seojun, users.owner.id, users.therapist1.id, users.therapist2.id],
  );

  await db.query(
    `INSERT INTO satisfaction_surveys
       (tenant_id, survey_period, survey_title, target, service_type_id, client_id, guardian_id,
        is_anonymous, channel, responded_on, sent_count, responded_count, overall_score,
        positive_feedback, improvement_request, action_taken, action_recorded_by, action_recorded_at, created_by)
     VALUES
       ($1, '2026-H2', '2026 하반기 보호자 만족도 조사 (가짜)', 'guardian', $2, NULL, NULL,
        true, 'online', (current_date - interval '7 days')::date, 20, 16, 4.75,
        '치료 후 피드백이 친절하고 이해하기 쉽습니다.(가짜)',
        '대기 공간 의자 추가 요청', '대기 공간 접이식 의자 2개 비치 완료(가짜)', $3, now(), $3),
       ($1, '2026-H2', '2026 하반기 제공인력 만족도 조사 (가짜)', 'staff', NULL, NULL, NULL,
        true, 'paper', (current_date - interval '5 days')::date, 5, 5, 4.50,
        '음성 메모 초안으로 일지 작성 부담이 줄었습니다.(가짜)',
        '사례회의 시간 사전 공지 희망', '매월 1주차 월요일 고정 공지 반영(가짜)', $3, now(), $3)`,
    [TENANT_A, serviceTypes.dev_rehab, users.owner.id],
  );

  await db.query(
    `INSERT INTO retro_payment_cases
       (tenant_id, client_id, appointment_id, service_registration_id, service_date, payment_date,
        is_cancel_repay, amount, approval_no, reason_code, reason_detail, evidence_summary,
        session_note_linked, status, requested_by, guard_snapshot)
     VALUES
       ($1, $2, $3, $4, (current_date - interval '2 days')::date, current_date,
        false, 32500, 'DEMO-RETRO-001', 'card_not_brought',
        '회기 당일 보호자 국민행복카드 미지참으로 2일 뒤 소급결제 진행(가짜 시드)',
        '보호자 확인 완료, 제공기록지 승인 대기', false, 'pending', $5,
        '{"ruleCode":"retro_payment","daysDelayed":2,"flagInPackage":true}'::jsonb)`,
    [TENANT_A, clients.haneul, appointments.m1, registrations["haneul:dev_rehab"], users.manager.id],
  );

  await db.query(
    `INSERT INTO cashbook_entries
       (tenant_id, service_type_id, entry_date, fiscal_month, entry_no, direction, account_type,
        category, summary, counterparty, amount, voucher_doc_no, status, memo, created_by)
     VALUES
       ($1, $2, current_date, $6, 1, 'in', 'evoucher', 'gov_claim', '발달재활 1차 구간 바우처 정산 입금(가짜)', '사회보장정보원', 520000, 'EV-2026-12-01', 'posted', '가짜 시드', $5),
       ($1, $2, current_date, $6, 2, 'in', 'card', 'copay', '김하늘 발달재활 본인부담금 수납(가짜)', '김보호', 10000, 'CP-2026-12-01', 'posted', '가짜 시드', $5),
       ($1, $3, current_date, $6, 3, 'in', 'evoucher', 'gov_claim', '영유아발달지원 1차 구간 바우처 정산 입금(가짜)', '제주지원단', 240000, 'EV-2026-12-02', 'posted', '가짜 시드', $5),
       ($1, $4, current_date, $6, 4, 'in', 'card', 'private', '이지우 자비 회기 수납(가짜)', '이보호', 70000, 'PV-2026-12-01', 'posted', '가짜 시드', $5),
       ($1, $2, current_date, $6, 5, 'out', 'bank', 'payroll', '발달재활 치료사 급여 지급(가짜)', '박치료', 250000, 'PR-2026-12-01', 'posted', '가짜 시드', $5),
       ($1, NULL, current_date, $6, 6, 'out', 'bank', 'operating', '센터 공통 교구·소독용품 구입(가짜)', '테스트상사', 85000, 'OP-2026-12-01', 'posted', '공통 운영비(가짜)', $5)`,
    [
      TENANT_A,
      serviceTypes.dev_rehab,
      serviceTypes.infant_dev,
      serviceTypes.private,
      users.manager.id,
      monthDates.curr_month,
    ],
  );

  // 데모 리포트·가정 놀이 미션 가짜 시드 (실데이터 금지)
  await db.query("ALTER TABLE report_documents DISABLE TRIGGER report_documents_guard");
  await db.query(
    `INSERT INTO report_documents
       (tenant_id, client_id, kind, period_start, period_end, payload, status, approved_by, approved_at, published_at, created_by)
     VALUES
       ($1, $2, 'parent_monthly', date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 month - 1 day')::date,
        '{"summary":"두 단어 조합 자발 발화가 안정적으로 증가하고 있습니다.(가짜 시드)","strengths":["그림 카드 명명 반응이 빠름","순서 지키기 규칙 이해"],"nextFocus":"의문사(무엇·어디) 자발 질문 유도","homeTip":"식사 전 선택 질문 2회 연습"}'::jsonb,
        'published', $4, now() - interval '2 days', now() - interval '1 day', $5),
       ($1, $2, 'growth_6m', (date_trunc('month', current_date) - interval '5 months')::date, (date_trunc('month', current_date) + interval '1 month - 1 day')::date,
        '{"summary":"6개월 누적 언어표현 목표 달성률 82%(가짜 시드)","sessionsCount":24,"trend":"up"}'::jsonb,
        'published', $4, now() - interval '3 days', now() - interval '2 days', $5),
       ($1, $3, 'parent_monthly', date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 month - 1 day')::date,
        '{"summary":"감각통합 활동 후 착석 유지 시간이 15분으로 늘었습니다.(가짜 시드)","strengths":["촉각 탐색 거부감 완화"],"nextFocus":"시각 단서 없이 2단계 지시 따르기"}'::jsonb,
        'draft', NULL, NULL, NULL, $5)`,
    [TENANT_A, clients.haneul, clients.seojun, users.owner.id, users.therapist1.id],
  );
  await db.query("ALTER TABLE report_documents ENABLE TRIGGER report_documents_guard");

  await db.query("ALTER TABLE play_missions DISABLE TRIGGER play_missions_guard");
  await db.query(
    `INSERT INTO play_missions
       (tenant_id, client_id, appointment_id, title, instruction, domain, duration_minutes, status, approved_by, approved_at, created_by)
     VALUES
       ($1, $2, $3, '그림책 보며 누가/무엇을 찾기 (가짜)', '잠자기 전 5분 동안 그림책 한 장을 고르고 아이가 먼저 말할 때까지 3초 기다려 주세요.(가짜)', '언어표현', 5, 'sent', $5, now() - interval '2 days', $6),
       ($1, $2, $4, '장난감 정리하며 색깔 말하기 (가짜)', '블록을 상자에 넣으며 빨강/파랑 두 단어로 말해보기(가짜)', '어휘확장', 3, 'done', $5, now() - interval '5 days', $6)`,
    [TENANT_A, clients.haneul, appointments.m1, appointments.m2, users.owner.id, users.therapist1.id],
  );
  await db.query("ALTER TABLE play_missions ENABLE TRIGGER play_missions_guard");

  // 교육청 청구 서식 데모 이력 (합계: 3건 · 12회기 · ₩480,000, 가짜 마스킹 아동 명세)
  const eduDemoId = "11111111-2026-1218-8400-000000000001";
  const eduOfficeCode = "edu_office";
  const eduPeriodMonth = monthDates.curr_month_key;
  const eduClaimRows = [
    { officeCode: eduOfficeCode, periodMonth: eduPeriodMonth, clientName: "김**", sessions: 5, amount: 200000 },
    { officeCode: eduOfficeCode, periodMonth: eduPeriodMonth, clientName: "박**", sessions: 4, amount: 160000 },
    { officeCode: eduOfficeCode, periodMonth: eduPeriodMonth, clientName: "이**", sessions: 3, amount: 120000 },
  ];
  const eduTotalSessions = eduClaimRows.reduce((sum, r) => sum + r.sessions, 0);
  const eduTotalAmount = eduClaimRows.reduce((sum, r) => sum + r.amount, 0);
  await db.query(
    `INSERT INTO edu_claim_exports
       (id, tenant_id, office_code, period_month, item_count, total_sessions, total_amount, payload, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
     ON CONFLICT (tenant_id, office_code, period_month)
     DO UPDATE SET item_count = EXCLUDED.item_count,
                   total_sessions = EXCLUDED.total_sessions,
                   total_amount = EXCLUDED.total_amount,
                   payload = EXCLUDED.payload,
                   created_by = EXCLUDED.created_by`,
    [
      eduDemoId,
      TENANT_A,
      eduOfficeCode,
      monthDates.curr_month,
      eduClaimRows.length,
      eduTotalSessions,
      eduTotalAmount,
      JSON.stringify({ rows: eduClaimRows }),
      users.manager.id,
    ],
  );

  await db.query("COMMIT");
  console.log("seed ready");
  console.log("owner@khcenter.test / Owner1234!");
  console.log("manager@khcenter.test / Manager1234!");
  console.log("therapist@khcenter.test / Therapist1234!");
  console.log("guardian@khcenter.test / Guardian1234!");
} catch (error) {
  await db.query("ROLLBACK");
  throw error;
} finally {
  await db.end();
}
