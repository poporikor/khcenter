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
  // Consent tables are append-only; replacing the demo tenants is the one deliberate exception.
  const consentTables = ["consent_records", "consent_documents"];
  for (const table of consentTables) {
    await db.query(`ALTER TABLE ${table} DISABLE TRIGGER ${table}_append_only`);
    await db.query(`DELETE FROM ${table} WHERE tenant_id = ANY($1)`, [[TENANT_A, TENANT_B]]);
    await db.query(`ALTER TABLE ${table} ENABLE TRIGGER ${table}_append_only`);
  }
  await db.query("DELETE FROM tenants WHERE id = ANY($1)", [[TENANT_A, TENANT_B]]);

  await db.query(
    "INSERT INTO tenants (id, name) VALUES ($1, $2), ($3, $4)",
    [TENANT_A, "경희언어심리지원센터 (데모)", TENANT_B, "2호 테스트 센터 (격리 확인용)"],
  );
  await db.query("SELECT app.seed_consent_documents(id) FROM tenants WHERE id = ANY($1)", [[TENANT_A, TENANT_B]]);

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
