export type Messages = {
  language: { label: string };
  roles: { owner: string; manager: string; therapist: string; guardian: string };
  header: { skipToContent: string; home: string; logout: string };
  login: {
    metaTitle: string;
    heroLine1: string;
    heroLine2: string;
    heroDescription: string;
    bullet1: string;
    bullet2: string;
    bullet3: string;
    heading: string;
    subtitle: string;
    email: string;
    password: string;
    submit: string;
    errorInvalid: string;
    errorEmpty: string;
    demoSummary: string;
    demoNote: string;
  };
  consentTypes: {
    privacy: { label: string; requirement: string; title: string };
    sensitive: { label: string; requirement: string; title: string };
    voucher: { label: string; requirement: string; title: string };
    legal_rep: { label: string; requirement: string; title: string };
  };
  consent: {
    metaTitle: string;
    historyMetaTitle: string;
    draftNotice: string;
    draftBanner: string;
    historyCrumb: string;
    consentScreenCrumb: string;
    historyTitle: string;
    historyIntro: string;
    age: string;
    ageWithCount: string;
    requirementLine: string;
    therapistReadOnly: string;
    guardianSigns: string;
    itemsAria: string;
    docVersion: string;
    noDocument: string;
    signatureStatus: string;
    signatureStatusDesc: string;
    signed: string;
    revoked: string;
    notSigned: string;
    reconsentDoc: string;
    reconsentSigner: string;
    notApplicable: string;
    signAgain: string;
    signNow: string;
    signAgainDesc: string;
    signNowDesc: string;
    revokeOpen: string;
    therapistCannotSign: string;
    under14Signer: string;
    noSigner: string;
    viewHistory: string;
    savedSign: string;
    savedRevoke: string;
    historyEmpty: string;
    goConsent: string;
    viewSignedText: string;
    signedBy: string;
    recordCount: string;
    statusValid: string;
    statusRevokeRecord: string;
    statusRevoked: string;
    statusPrevious: string;
    statusReconsent: string;
    actionSign: string;
    actionRevoke: string;
    methodInPerson: string;
    methodGuardianLogin: string;
    methodLegalRep: string;
  };
  consentForm: {
    guardianRevoke: string;
    guardianSign: string;
    guardianPlaceholder: string;
    legalRepSuffix: string;
    inPersonSign: string;
    inPersonRevoke: string;
    signerLabel: string;
    legalRepTag: string;
    nameLabel: string;
    nameHint: string;
    revokeConfirm: string;
    signConfirm: string;
    saving: string;
    revokeSubmit: string;
    signSubmit: string;
    serverTime: string;
  };
  guardian: {
    childrenTitle: string;
    childrenDescription: string;
    noChildren: string;
    therapistUnassigned: string;
    consentLink: string;
    guardianCount: string;
  };
  dashboard: {
    title: string;
    loggedInAs: string;
    statLinkedChildren: string;
    statManagedChildren: string;
    statTodaySchedule: string;
    statTodayDone: string;
    statMissingNotes: string;
    hintScheduled: string;
    hintProgress: string;
    hintRecentTwoWeeks: string;
    todayCard: string;
    todayDescGuardian: string;
    todayDescStaff: string;
    thisWeek: string;
    noAppointments: string;
    missingCard: string;
    missingDesc: string;
    noMissing: string;
    missingBadge: string;
  };
  nav: {
    ariaLabel: string;
    today: string;
    clients: string;
    schedule: string;
    payments: string;
    services: string;
  };
  common: {
    monthLabel: string;
    sessions: string;
    cases: string;
    people: string;
    times: string;
    limitNone: string;
    notSet: string;
  };
  services: {
    metaTitle: string;
    title: string;
    intro: string;
    savedCreated: string;
    savedProfile: string;
    addTitle: string;
    addDescription: string;
    currentVersion: string;
    notEffective: string;
    billing: string;
    unitPrice: string;
    monthlyLimit: string;
    termLimit: string;
    formSet: string;
    gradeTable: string;
    grade: string;
    incomeBasis: string;
    governmentSupport: string;
    selfPay: string;
    recordItems: string;
    overlapRules: string;
    noOverlap: string;
    sameArea: string;
    versionSave: string;
    versionHelp: string;
    versionHistory: string;
    versionLine: string;
  };
  serviceForm: {
    effectiveFrom: string;
    unitPrice: string;
    billingCycle: string;
    monthlyLimit: string;
    monthlyPlaceholder: string;
    termLimit: string;
    termPlaceholder: string;
    formSet: string;
    recordItems: string;
    gradeTable: string;
    grade: string;
    gradePlaceholder: string;
    incomeBasis: string;
    incomePlaceholder: string;
    governmentSupport: string;
    selfPay: string;
    emptyRow: string;
    saving: string;
    save: string;
  };
  newService: {
    name: string;
    category: string;
    badge: string;
    clone: string;
    cloneNone: string;
    adding: string;
    submit: string;
  };
  serviceCategories: Record<"voucher" | "local" | "edu" | "school" | "private", string>;
  billingCycles: Record<"evoucher_3period" | "monthly" | "term" | "immediate", string>;
  badgeColors: Record<"sage" | "blue" | "lavender" | "coral" | "sand" | "amber", string>;
  voucher: {
    metaTitle: string;
    back: string;
    title: string;
    intro: string;
    savedOpened: string;
    savedDeducted: string;
    noServices: string;
    registerService: string;
    expired: string;
    expiring: string;
    remaining: string;
    monthlyLimit: string;
    support: string;
    period: string;
    expiresOn: string;
    termLimit: string;
    history: string;
    registerTitle: string;
    candidateDescription: string;
    noGrades: string;
    managerOnly: string;
    auditOpen: string;
    auditDeduct: string;
  };
  voucherForm: {
    grade: string;
    monthlyLimit: string;
    periodStart: string;
    periodEnd: string;
    remaining: string;
    expiresOn: string;
    register: string;
    registering: string;
    supportPreview: string;
    deductAmount: string;
    memo: string;
    deduct: string;
    deducting: string;
  };
  payments: {
    metaTitle: string;
    title: string;
    intro: string;
    previous: string;
    thisMonth: string;
    next: string;
    expected: string;
    expectedHint: string;
    paid: string;
    unpaid: string;
    unpaidCount: string;
    entryTitle: string;
    entryDescription: string;
    unpaidTitle: string;
    unpaidDescription: string;
    noUnpaid: string;
    expectedPaid: string;
    paymentsTitle: string;
    paymentsDescription: string;
    noPayments: string;
    savedPayment: string;
    audit: string;
    private: string;
    copay: string;
    m2Note: string;
  };
  paymentForm: {
    client: string;
    clientPlaceholder: string;
    appointment: string;
    monthLevel: string;
    category: string;
    copay: string;
    private: string;
    amount: string;
    billingMonth: string;
    paidOn: string;
    memo: string;
    saving: string;
    save: string;
  };
  notes: {
    metaTitle: string;
    title: string;
    intro: string;
    recentTab: string;
    missingTab: string;
    missingTitle: string;
    recentTitle: string;
    noMissing: string;
    noRecent: string;
  };
  ownerHome: {
    title: string;
    viewNotes: string;
    todayProgress: string;
    sessionProgress: string;
    missingNotes: string;
    unpaid: string;
    expected: string;
    lowBalance: string;
    sessionAction: string;
    noteAction: string;
    paymentAction: string;
    lowBalanceTitle: string;
    remaining: string;
  };
  validation: {
    profile: {
      unitPrice: string;
      effectiveFrom: string;
      monthlySessionLimit: string;
      termSessionLimit: string;
      billingCycle: string;
      formSet: string;
      recordItems: string;
      gradesRequired: string;
      gradesTooMany: string;
      gradeIncomplete: string;
      gradeMoney: string;
    };
    voucher: {
      gradeRequired: string;
      periodStart: string;
      periodEnd: string;
      periodReversed: string;
      monthlyLimit: string;
      remaining: string;
      expiresOn: string;
      expiresBeforeStart: string;
      amountInvalid: string;
      amountOver: string;
    };
  };
  actions: {
    permission: string;
    serviceNotFound: string;
    profileDuplicateDate: string;
    profileInvalidValues: string;
    profileSaveFailed: string;
    badEffectiveDate: string;
    nameRequired: string;
    nameTooLong: string;
    categoryRequired: string;
    badgeRequired: string;
    cloneInvalid: string;
    voucherDuplicate: string;
    voucherInvalid: string;
    voucherSaveFailed: string;
    clientNotFound: string;
    accountNotFound: string;
    memoTooLong: string;
    paymentClientRequired: string;
    paymentAppointmentInvalid: string;
    paymentCategoryRequired: string;
    paymentAmountInvalid: string;
    paymentMonthInvalid: string;
    paymentPaidOnInvalid: string;
    paymentMismatch: string;
    paymentSaveFailed: string;
  };
};

export const ko: Messages = {
  language: { label: "언어" },
  roles: { owner: "원장", manager: "실장", therapist: "치료사", guardian: "보호자" },
  header: {
    skipToContent: "본문으로 바로가기",
    home: "{app} 홈",
    logout: "로그아웃",
  },
  login: {
    metaTitle: "로그인",
    heroLine1: "오늘 할 일부터",
    heroLine2: "한 화면에.",
    heroDescription: "원장·실장·치료사·보호자가 같은 기록을 역할에 맞게 봅니다.",
    bullet1: "오늘 일정과 미작성 일지",
    bullet2: "아동·보호자 기록",
    bullet3: "휴대폰에서도 같은 화면",
    heading: "로그인",
    subtitle: "센터에서 받은 이메일과 비밀번호를 입력하세요.",
    email: "이메일",
    password: "비밀번호",
    submit: "로그인",
    errorInvalid: "이메일 또는 비밀번호가 맞지 않습니다.",
    errorEmpty: "이메일과 비밀번호를 모두 입력해 주세요.",
    demoSummary: "데모 계정 보기",
    demoNote: "모두 시험용 가짜 데이터입니다.",
  },
  consentTypes: {
    privacy: {
      label: "개인정보 수집·이용",
      requirement: "필수",
      title: "개인정보를 어떻게 쓰는지 확인해 주세요",
    },
    sensitive: {
      label: "상담·치료 기록 등 민감정보",
      requirement: "필수",
      title: "상담·치료 기록은 민감정보입니다",
    },
    voucher: {
      label: "바우처 안내",
      requirement: "안내 확인",
      title: "바우처 이용 안내를 확인해 주세요",
    },
    legal_rep: {
      label: "만 14세 미만 법정대리인 확인",
      requirement: "필수",
      title: "법정대리인 자격을 확인해 주세요",
    },
  },
  consent: {
    metaTitle: "동의서",
    historyMetaTitle: "동의 이력",
    draftNotice: "초안 · 확정 전",
    draftBanner: "법률 검토 전 예시 문구입니다. 센터와 법률 확인을 거치기 전에는 실제 효력이 없습니다.",
    historyCrumb: "동의 이력",
    consentScreenCrumb: "동의서 화면",
    historyTitle: "동의 이력",
    historyIntro:
      "서명자·시점·버전과 서명 당시 문구를 확인합니다. 기록은 수정하거나 삭제할 수 없습니다.",
    age: "{name} · 만 {age}세",
    ageWithCount: "{name} · 만 {age}세 · {count}건",
    requirementLine: "{label} ({requirement} · 구분 확정 전).",
    therapistReadOnly: "치료사는 열람만 할 수 있습니다.",
    guardianSigns: "보호자 본인이 서명합니다.",
    itemsAria: "동의 항목",
    docVersion: "문서 버전 {version}",
    noDocument: "이 항목의 동의 문구가 아직 준비되지 않았습니다. 센터에 문의해 주세요.",
    signatureStatus: "서명 상태",
    signatureStatusDesc:
      "서명 기록은 수정·삭제할 수 없고, 바뀔 때마다 이력에 새로 남습니다.",
    signed: "서명 완료",
    revoked: "철회됨",
    notSigned: "아직 서명하지 않았습니다.",
    reconsentDoc: "동의 문구가 새 버전으로 바뀌었습니다. 다시 동의해 주세요.",
    reconsentSigner: "서명자의 서명 자격이 바뀌었습니다. 다시 동의를 받아 주세요.",
    notApplicable: "만 14세 이상은 법정대리인 확인 항목을 서명하지 않습니다.",
    signAgain: "다시 서명하기",
    signNow: "서명하기",
    signAgainDesc:
      "다시 서명하면 새 서명으로 기록되고, 이전 서명은 이력에 그대로 남습니다.",
    signNowDesc: "성명을 직접 입력하고 확인 항목에 체크한 뒤 저장해 주세요.",
    revokeOpen: "이 동의 철회하기",
    therapistCannotSign: "치료사는 동의 상태를 열람만 할 수 있습니다.",
    under14Signer: "만 14세 미만은 법정대리인으로 표시된 보호자만 서명할 수 있습니다.",
    noSigner: "서명 권한이 있는 보호자가 없습니다. 센터에 문의해 주세요.",
    viewHistory: "동의 이력 보기",
    savedSign: "서명을 저장했습니다.",
    savedRevoke: "철회를 기록했습니다.",
    historyEmpty: "아직 서명한 동의서가 없습니다.",
    goConsent: "동의서 화면으로 가기",
    viewSignedText: "서명 당시 문구 보기",
    signedBy: "서명자 {name}",
    recordCount: "{count}건",
    statusValid: "유효",
    statusRevokeRecord: "철회 기록",
    statusRevoked: "철회됨",
    statusPrevious: "이전 서명",
    statusReconsent: "재동의 필요",
    actionSign: "서명",
    actionRevoke: "철회",
    methodInPerson: "센터 대면 {action} · 진행 직원 {name}",
    methodGuardianLogin: "보호자 로그인 {action}",
    methodLegalRep: "법정대리인 · {method}",
  },
  consentForm: {
    guardianRevoke: "철회하는 보호자",
    guardianSign: "서명할 보호자",
    guardianPlaceholder: "보호자를 선택하세요",
    legalRepSuffix: " (법정대리인)",
    inPersonSign:
      "센터 대면 서명입니다. 보호자가 이 화면에서 직접 입력해 주세요. 진행 직원 {name}의 이름과 시각이 함께 기록됩니다.",
    inPersonRevoke:
      "센터 대면 철회입니다. 보호자가 이 화면에서 직접 입력해 주세요. 진행 직원 {name}의 이름과 시각이 함께 기록됩니다.",
    signerLabel: "서명자: ",
    legalRepTag: " · 법정대리인",
    nameLabel: "서명자 성명",
    nameHint: "보호자 본인이 직접 입력합니다. 연결된 보호자 이름과 같아야 합니다.",
    revokeConfirm: "서명자 본인이 이 동의를 철회합니다. 이전 서명 기록은 지워지지 않습니다.",
    signConfirm: "위 동의 문구를 읽었고, 서명자 본인이 이 내용에 동의합니다.",
    saving: "저장 중…",
    revokeSubmit: "철회 기록 남기기",
    signSubmit: "서명하고 저장",
    serverTime: "시각은 저장하는 순간 서버 시각으로 기록됩니다.",
  },
  guardian: {
    childrenTitle: "연결된 아동",
    childrenDescription: "내 아이로 연결된 아동만 보입니다.",
    noChildren: "연결된 아동이 없습니다. 센터에 연결을 요청해 주세요.",
    therapistUnassigned: "담당 미배정",
    consentLink: "동의서",
    guardianCount: "보호자 {count}명",
  },
  dashboard: {
    title: "오늘 할 일",
    loggedInAs: "{name} {role}으로 로그인했습니다.",
    statLinkedChildren: "연결 아동",
    statManagedChildren: "관리 중인 아동",
    statTodaySchedule: "오늘 일정",
    statTodayDone: "오늘 완료",
    statMissingNotes: "미작성 일지",
    hintScheduled: "예정 {count}건",
    hintProgress: "진행률 {progress}%",
    hintRecentTwoWeeks: "최근 2주",
    todayCard: "오늘 일정",
    todayDescGuardian: "아이의 오늘 회기입니다.",
    todayDescStaff: "회기가 끝나면 일지를 바로 써 주세요.",
    thisWeek: "이번 주",
    noAppointments: "오늘 예정된 회기가 없습니다.",
    missingCard: "미작성 일지",
    missingDesc: "최근 2주 안에 아직 저장하지 않은 일지입니다.",
    noMissing: "밀린 일지가 없습니다.",
    missingBadge: "미작성",
  },
  nav: {
    ariaLabel: "주 메뉴",
    today: "오늘",
    clients: "아동",
    schedule: "일정",
    payments: "수납",
    services: "사업",
  },
  common: {
    monthLabel: "{year}년 {month}월",
    sessions: "{count}회기",
    cases: "{count}건",
    people: "{count}명",
    times: "{count}회",
    limitNone: "제한 없음",
    notSet: "미정",
  },
  services: {
    metaTitle: "사업 프로필",
    title: "사업 프로필",
    intro:
      "단가·등급표·한도·서식·기록 항목을 사업별로 관리합니다. 변경은 적용일이 있는 새 버전으로만 저장되고, 지난 회기와 정산은 이전 버전을 그대로 씁니다.",
    savedCreated: "사업을 추가했습니다. 새 버전으로 세부 값을 조정해 주세요.",
    savedProfile: "새 버전으로 저장했습니다. 과거 회기와 정산은 이전 버전을 그대로 씁니다.",
    addTitle: "사업 추가·복제",
    addDescription:
      "기본 6종 외에 센터 사업을 추가하거나 기존 사업 값을 복제해 새 사업을 만들 수 있습니다.",
    currentVersion: "현재 v{version} · {date} 적용",
    notEffective: "적용 전",
    billing: "청구 묶음 {cycle}",
    unitPrice: "회기 단가",
    monthlyLimit: "월 한도",
    termLimit: "학기 한도",
    formSet: "서식 세트",
    gradeTable: "등급표",
    grade: "등급",
    incomeBasis: "소득기준",
    governmentSupport: "정부지원",
    selfPay: "본인부담",
    recordItems: "기록 항목",
    overlapRules: "중복 제한",
    noOverlap: "설정된 금지 조합이 없습니다.",
    sameArea: "같은 영역",
    versionSave: "새 버전 저장",
    versionHelp:
      "적용일이 지난 회기와 정산은 이전 버전 값을 그대로 사용합니다. 수정·삭제는 없고 새 버전만 추가됩니다.",
    versionHistory: "버전 이력 {count}건",
    versionLine: "{date} · {price} · 월 {limit}",
  },
  serviceForm: {
    effectiveFrom: "적용일",
    unitPrice: "회기 단가(원)",
    billingCycle: "청구 묶음 주기",
    monthlyLimit: "월 회기 한도",
    monthlyPlaceholder: "제한 없으면 비움",
    termLimit: "학기 회기 한도",
    termPlaceholder: "제한 없으면 비움",
    formSet: "서식 세트",
    recordItems: "기록 항목 (쉼표로 구분)",
    gradeTable: "등급표",
    grade: "등급",
    gradePlaceholder: "가형",
    incomeBasis: "소득기준",
    incomePlaceholder: "기준중위 70% 이하",
    governmentSupport: "정부지원(원)",
    selfPay: "본인부담(원)",
    emptyRow: "빈 행은 저장하지 않습니다.",
    saving: "저장 중…",
    save: "새 버전으로 저장",
  },
  newService: {
    name: "사업명",
    category: "사업 유형",
    badge: "배지 색",
    clone: "복제 원본(선택)",
    cloneNone: "복제하지 않고 기본값으로 추가",
    adding: "추가 중…",
    submit: "사업 추가",
  },
  serviceCategories: {
    voucher: "바우처",
    local: "지역·심리",
    edu: "교육청",
    school: "학교",
    private: "자비",
  },
  billingCycles: {
    evoucher_3period: "3구간 청구",
    monthly: "월 청구",
    term: "학기 청구",
    immediate: "수납 즉시",
  },
  badgeColors: {
    sage: "연둣빛",
    blue: "하늘빛",
    lavender: "라벤더",
    coral: "코랄",
    sand: "모래빛",
    amber: "호박빛",
  },
  voucher: {
    metaTitle: "바우처 잔여",
    back: "{name} 상세",
    title: "바우처 잔여",
    intro:
      "사업별 등급·이용 기간·월 한도·잔여를 수기로 관리합니다. 잔여 부족과 소멸 예정을 홈에서도 보여 줍니다.",
    savedOpened: "바우처 잔여를 등록했습니다.",
    savedDeducted: "잔여를 차감하고 감사로그에 남겼습니다.",
    noServices: "이용 중인 사업이 없습니다. 먼저 아동 상세에서 사업을 등록해 주세요.",
    registerService: "사업 등록",
    expired: "소멸",
    expiring: "소멸 임박",
    remaining: "잔여 {remaining}회",
    monthlyLimit: "/ 월 한도 {limit}회",
    support: "{incomeBasis} · 정부지원 {government} · 본인부담 {selfPay}",
    period: "이용 기간",
    expiresOn: "소멸일",
    termLimit: "학기 한도",
    history: "최근 변경 {count}건",
    registerTitle: "잔여 등록",
    candidateDescription:
      "등록된 사업입니다. 등급을 고르고 이용 기간·한도·잔여를 입력해 주세요.",
    noGrades: "이 사업에는 등록된 등급표가 없습니다. 사업 프로필에서 등급표를 먼저 저장해 주세요.",
    managerOnly: "원장·실장만 잔여를 등록할 수 있습니다.",
    auditOpen: "{service} {grade} 잔여 {remaining}회 등록",
    auditDeduct: "{service} {grade} {amount}회 차감 ({before}→{after})",
  },
  voucherForm: {
    grade: "등급",
    monthlyLimit: "월 한도",
    periodStart: "이용 시작일",
    periodEnd: "이용 종료일",
    remaining: "잔여 회기(수기 입력)",
    expiresOn: "소멸일",
    register: "잔여 등록",
    registering: "등록 중…",
    supportPreview: "정부지원 {government} · 본인부담 {selfPay}",
    deductAmount: "차감 회기",
    memo: "메모(선택)",
    deduct: "차감",
    deducting: "차감 중…",
  },
  payments: {
    metaTitle: "수납",
    title: "수납",
    intro: "자비·본인부담 결제를 회기·월 단위로 입력하고 간이 미수금을 확인합니다.",
    previous: "이전",
    thisMonth: "이번 달",
    next: "다음",
    expected: "이번 달 예상 수입(간이)",
    expectedHint: "완료·예정 회기 × 단가·본인부담",
    paid: "수납",
    unpaid: "미수금",
    unpaidCount: "미수 {count}명",
    entryTitle: "수납 입력",
    entryDescription: "회기를 고르면 그 회기의 사업으로 귀속됩니다. 회기를 비우면 월 단위 수납입니다.",
    unpaidTitle: "미수금",
    unpaidDescription: "완료·예정 회기 예상액에서 수납액을 뺀 간이 값입니다.",
    noUnpaid: "미수금이 없습니다.",
    expectedPaid: "예상 {expected} · 수납 {paid}",
    paymentsTitle: "수납 내역",
    paymentsDescription: "{month}에 입력한 수납입니다.",
    noPayments: "수납 내역이 없습니다.",
    savedPayment: "수납을 저장했습니다.",
    audit: "{month} {category} {amount}원 수납",
    private: "자비",
    copay: "본인부담",
    m2Note:
      "이상 결제 감지·3중 대사·급여·명세서는 다음 단계(M2)입니다. 지금은 입력과 간이 집계만 합니다.",
  },
  paymentForm: {
    client: "아동",
    clientPlaceholder: "아동을 선택하세요",
    appointment: "회기(선택)",
    monthLevel: "월 단위 수납",
    category: "구분",
    copay: "본인부담",
    private: "자비",
    amount: "금액(원)",
    billingMonth: "귀속 월",
    paidOn: "수납일",
    memo: "메모(선택)",
    saving: "저장 중…",
    save: "수납 저장",
  },
  notes: {
    metaTitle: "일지",
    title: "일지",
    intro: "끝난 회기의 일지를 확인하고, 아직 쓰지 않은 일지를 바로 작성합니다.",
    recentTab: "최근 일지",
    missingTab: "미작성 일지",
    missingTitle: "미작성 일지",
    recentTitle: "최근 회기 일지",
    noMissing: "밀린 일지가 없습니다.",
    noRecent: "끝난 회기가 없습니다.",
  },
  ownerHome: {
    title: "원장 홈",
    viewNotes: "일지 보기",
    todayProgress: "오늘 회기 진행",
    sessionProgress: "{done} / {total}회기",
    missingNotes: "미작성 일지",
    unpaid: "미수금",
    expected: "이번 달 예상 수입",
    lowBalance: "잔여 부족 아동",
    sessionAction: "회기",
    noteAction: "일지",
    paymentAction: "수납",
    lowBalanceTitle: "잔여 부족·소멸 예정",
    remaining: "{count}회",
  },
  validation: {
    profile: {
      unitPrice: "단가는 0~100,000,000원 사이 숫자로 입력해 주세요.",
      effectiveFrom: "적용일을 YYYY-MM-DD 형식으로 입력해 주세요.",
      monthlySessionLimit: "월 회기 한도는 1 이상 200 이하 숫자로 입력해 주세요.",
      termSessionLimit: "학기 회기 한도는 1 이상 500 이하 숫자로 입력해 주세요.",
      billingCycle: "청구 묶음 주기를 다시 선택해 주세요.",
      formSet: "서식 세트를 200자 이내로 입력해 주세요.",
      recordItems: "기록 항목을 1~30개, 각 40자 이내로 입력해 주세요.",
      gradesRequired: "등급표를 하나 이상 입력해 주세요.",
      gradesTooMany: "등급표는 20행 이내로 입력해 주세요.",
      gradeIncomplete: "등급의 이름과 소득기준을 입력해 주세요.",
      gradeMoney: "등급의 지원금·본인부담을 0 이상 숫자로 입력해 주세요.",
    },
    voucher: {
      gradeRequired: "등급을 선택해 주세요.",
      periodStart: "이용 시작일을 확인해 주세요.",
      periodEnd: "이용 종료일을 확인해 주세요.",
      periodReversed: "이용 종료일은 시작일보다 빠를 수 없습니다.",
      monthlyLimit: "월 한도는 1 이상 숫자로 입력해 주세요.",
      remaining: "잔여 회기를 0 이상 숫자로 입력해 주세요.",
      expiresOn: "소멸일을 확인해 주세요.",
      expiresBeforeStart: "소멸일은 이용 시작일보다 빠를 수 없습니다.",
      amountInvalid: "차감 회기를 1 이상 숫자로 입력해 주세요.",
      amountOver: "잔여 회기보다 많이 차감할 수 없습니다.",
    },
  },
  actions: {
    permission: "권한이 없습니다.",
    serviceNotFound: "사업을 찾을 수 없습니다.",
    profileDuplicateDate: "같은 적용일의 버전이 이미 있습니다. 다른 적용일을 입력해 주세요.",
    profileInvalidValues: "입력한 값을 저장할 수 없습니다. 등급표와 한도를 확인해 주세요.",
    profileSaveFailed: "사업 프로필을 저장하지 못했습니다. 다시 시도해 주세요.",
    badEffectiveDate: "적용일을 확인해 주세요.",
    nameRequired: "사업명을 입력해 주세요.",
    nameTooLong: "사업명은 60자 이내로 입력해 주세요.",
    categoryRequired: "사업 유형을 선택해 주세요.",
    badgeRequired: "배지 색을 선택해 주세요.",
    cloneInvalid: "복제할 사업을 다시 선택해 주세요.",
    voucherDuplicate: "이 사업의 잔여 정보가 이미 있습니다.",
    voucherInvalid:
      "잔여 정보를 저장할 수 없습니다. 이용 기간과 등급을 확인해 주세요.",
    voucherSaveFailed: "잔여 정보를 저장하지 못했습니다. 다시 시도해 주세요.",
    clientNotFound: "아동을 찾을 수 없습니다.",
    accountNotFound: "잔여 정보를 찾을 수 없습니다.",
    memoTooLong: "메모는 200자 이내로 입력해 주세요.",
    paymentClientRequired: "아동을 선택해 주세요.",
    paymentAppointmentInvalid: "회기를 다시 선택해 주세요.",
    paymentCategoryRequired: "수납 구분을 선택해 주세요.",
    paymentAmountInvalid: "금액은 1~10,000,000원 사이 숫자로 입력해 주세요.",
    paymentMonthInvalid: "귀속 월을 선택해 주세요.",
    paymentPaidOnInvalid: "수납일을 확인해 주세요.",
    paymentMismatch: "회기와 아동·사업 정보가 맞지 않습니다. 다시 확인해 주세요.",
    paymentSaveFailed: "수납을 저장하지 못했습니다. 다시 시도해 주세요.",
  },
};
