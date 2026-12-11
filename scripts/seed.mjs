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
  ];
  for (const [table, trigger] of appendOnlyTables) {
    const exists = await db.query("SELECT to_regclass($1) AS name", [`public.${table}`]);
    if (!exists.rows[0]?.name) continue;
    await db.query(`ALTER TABLE ${table} DISABLE TRIGGER ${trigger}`);
    await db.query(`DELETE FROM ${table} WHERE tenant_id = ANY($1)`, [[TENANT_A, TENANT_B]]);
    await db.query(`ALTER TABLE ${table} ENABLE TRIGGER ${trigger}`);
  }
  await db.query("DELETE FROM tenants WHERE id = ANY($1)", [[TENANT_A, TENANT_B]]);

  await db.query(
    "INSERT INTO tenants (id, name) VALUES ($1, $2), ($3, $4)",
    [TENANT_A, "경희언어심리지원센터 (데모)", TENANT_B, "2호 테스트 센터 (격리 확인용)"],
  );
  await db.query("SELECT app.seed_consent_documents(id) FROM tenants WHERE id = ANY($1)", [[TENANT_A, TENANT_B]]);
  await db.query("SELECT app.seed_payroll_policy_defaults(id) FROM tenants WHERE id = ANY($1)", [[TENANT_A, TENANT_B]]);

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
