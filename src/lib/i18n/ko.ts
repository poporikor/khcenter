export type Messages = {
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
