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
    demoQuick: string;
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
    actionSectionTitle: string;
    summarySectionTitle: string;
    summarySectionGuardianTitle: string;
    summarySectionDesc: string;
    weeklyReportToggle: string;
    viewAllMissing: string;
  };

  workflow: {
    ariaLabel: string;
    title: string;
    progress: string;
    done: string;
    pending: string;
    signed: string;
    unsigned: string;
    auditLink: string;
    shortcut: string;
    owner: {
      schedule: string;
      notes: string;
      payments: string;
      reportsAudit: string;
    };
    ownerDesc: {
      schedule: string;
      notes: string;
      payments: string;
      reportsAudit: string;
    };
    therapist: {
      schedule: string;
      notes: string;
      missions: string;
    };
    therapistDesc: {
      schedule: string;
      notes: string;
      missions: string;
    };
    guardian: {
      reports: string;
      missions: string;
      signature: string;
    };
    guardianDesc: {
      reports: string;
      missions: string;
      signature: string;
    };
  };

  billing: {
    title: string;
    intro: string;
    savedPlan: string;
    savedDoc: string;
    currentPlan: string;
    planStatus: string;
    billingProvider: string;
    trialEnds: string;
    childrenUsage: string;
    staffUsage: string;
    aiMinutes: string;
    limitReached: string;
    limitOk: string;
    changePlan: string;
    changePlanIntro: string;
    currentBadge: string;
    switchTo: string;
    securityDocs: string;
    securityDocsIntro: string;
    noDocs: string;
    docConfirmed: string;
    docPending: string;
    docConfirm: string;
    error_same_plan: string;
    error_owner_only: string;
    error_unknown_doc: string;
    error_unknown_plan: string;
    error_unknown: string;
    process: { ariaLabel: string; step1: string; step2: string; step3: string };
  },

  onboarding: {
    title: string;
    intro: string;
    formTitle: string;
    formIntro: string;
    centerName: string;
    ownerName: string;
    email: string;
    password: string;
    passwordHint: string;
    submit: string;
    doneTitle: string;
    doneIntro: string;
    doneTrial: string;
    doneBusiness: string;
    doneDocs: string;
    goLogin: string;
    error_invalid_name: string;
    error_invalid_email: string;
    error_weak_password: string;
    error_email_taken: string;
  },

  nav: {
    ariaLabel: string;
    today: string;
    clients: string;
    schedule: string;
    notes: string;
    payments: string;
    services: string;
    payroll: string;
    audit: string;
    billing: string;
    onboarding: string;
    settings: string;
    reports: string;
    guardian: string;
    groups: {
      daily: string;
      communicate: string;
      operations: string;
      settings: string;
    };
    more: string;
    close: string;
    openMenu: string;
  };
  reconcile: {
    metaTitle: string;
    title: string;
    intro: string;
    ingestTitle: string;
    ingestDescription: string;
    fintechUseNum: string;
    accountNumber: string;
    txnDate: string;
    amount: string;
    counterparty: string;
    ingest: string;
    reconcileNow: string;
    summary: string;
    colDate: string;
    colAccount: string;
    colAmount: string;
    colCounterparty: string;
    colStatus: string;
    statusMatched: string;
    statusUnmatched: string;
    noTxns: string;
    eduTitle: string;
    eduDescription: string;
    officeCode: string;
    createExport: string;
    exportsTitle: string;
    noExports: string;
    print: string;
    printClaim: string;
    backToPayments: string;
    savedDone: string;
    savedError: string;
    process: { ariaLabel: string; step1: string; step2: string; step3: string };
  };
  guardianApp: {
    metaTitle: string;
    title: string;
    intro: string;
    scheduleTitle: string;
    noSchedule: string;
    reportsTitle: string;
    noReports: string;
    missionsTitle: string;
    noMissions: string;
    signatureTitle: string;
    signed: string;
    notSigned: string;
    pwaHint: string;
  };
  common: {
    monthLabel: string;
    sessions: string;
    cases: string;
    people: string;
    times: string;
    limitNone: string;
    notSet: string;
    save: string;
    saving: string;
    previous: string;
    next: string;
    today: string;
    name: string;
    email: string;
    phone: string;
    relation: string;
    noItems: string;
    edit: string;
    nextStep: string;
  };
  status: {
    appointment: Record<"scheduled" | "done" | "no_show" | "canceled", string>;
    note: Record<"draft" | "review" | "approved", string>;
    client: Record<"prospect" | "active" | "closed", string>;
    service: Record<"active" | "pending" | "rejected" | "ended", string>;
    exception: Record<"pending" | "approved" | "rejected", string>;
  };
  weekdays: Record<"sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat", string>;
  genders: Record<"none" | "female" | "male" | "other", string>;
  ageGroups: Record<"child" | "adult", string>;
  relations: Record<"mother" | "father" | "legal_rep" | "grandparent" | "self" | "other", string>;
  clients: {
    metaTitle: string;
    title: string;
    introStaff: string;
    introGuardian: string;
    total: string;
    add: string;
    listTitle: string;
    listDesc: string;
    searchPlaceholder: string;
    searchAria: string;
    search: string;
    showAll: string;
    emptySearchTitle: string;
    emptyNoneTitle: string;
    emptySearchDesc: string;
    emptyNoneDesc: string;
    colName: string;
    colBirth: string;
    colTherapist: string;
    colGuardian: string;
    colStatus: string;
    ageLabel: string;
    unassigned: string;
    unlinked: string;
    guardianNames: string;
    guardianCount: string;
    pageOf: string;
  };
  clientDetail: {
    metaTitle: string;
    back: string;
    edit: string;
    voucher: string;
    consent: string;
    basicInfo: string;
    therapist: string;
    birthDate: string;
    gender: string;
    referral: string;
    memo: string;
    none: string;
    notRecorded: string;
    guardiansTitle: string;
    guardiansDesc: string;
    noGuardians: string;
    linkGuardian: string;
    guardianEdit: string;
    payer: string;
    signer: string;
    notifier: string;
    legalRep: string;
    noContact: string;
    reportView: string;
    reportAllowed: string;
    reportDenied: string;
    appointmentsTitle: string;
    appointmentsDesc: string;
    notesTitle: string;
    notesDesc: string;
    noNotes: string;
    viewNote: string;
  };
  clientForm: {
    intro: string;
    name: string;
    birthDate: string;
    therapist: string;
    status: string;
    extra: string;
    gender: string;
    ageGroup: string;
    referral: string;
    referralPlaceholder: string;
    memo: string;
    saveUpdate: string;
    create: string;
    newMeta: string;
    newTitle: string;
    newIntro: string;
    basicInfo: string;
    newDesc: string;
    editMeta: string;
    editBack: string;
    editTitle: string;
    editIntro: string;
    editBasicDesc: string;
    saved: string;
    savedService: string;
    savedServicePending: string;
    savedServiceApproved: string;
    savedServiceRejected: string;
    guardianSectionTitle: string;
    guardianSectionMeta: string;
    guardianSectionDesc: string;
    noGuardians: string;
    noGuardiansRegistered: string;
    newGuardian: string;
  };
  guardianLink: {
    guardian: string;
    choose: string;
    relation: string;
    extra: string;
    extraHelp: string;
    legalRep: string;
    payer: string;
    notifier: string;
    signer: string;
    reportView: string;
    linking: string;
    link: string;
    editPermissions: string;
    saveLink: string;
    guardianRelationAria: string;
  };
  serviceReg: {
    title: string;
    intro: string;
    none: string;
    perSession: string;
    reason: string;
    evidence: string;
    requested: string;
    decided: string;
    approve: string;
    reject: string;
    waiting: string;
    add: string;
    formEmpty: string;
    service: string;
    chooseService: string;
    area: string;
    areaNone: string;
    otherMemo: string;
    otherPlaceholder: string;
    start: string;
    exceptionSummary: string;
    exceptionHelp: string;
    reasonLabel: string;
    reasonPlaceholder: string;
    evidenceLabel: string;
    evidencePlaceholder: string;
    submit: string;
    submitting: string;
  };
  guardianAdmin: {
    metaNew: string;
    metaEdit: string;
    backToClientEdit: string;
    backToList: string;
    newTitle: string;
    newIntro: string;
    infoTitle: string;
    newInfoDesc: string;
    editInfoDesc: string;
    editTitle: string;
    editIntro: string;
    saved: string;
    create: string;
    saveUpdate: string;
  };
  schedule: {
    metaTitle: string;
    title: string;
    intro: string;
    add: string;
    week: string;
    month: string;
    savedCreated: string;
    savedSeries: string;
    savedUpdated: string;
    savedCanceled: string;
    savedMakeup: string;
    errorNotFound: string;
    errorCancel: string;
    errorGeneric: string;
    emptyTitle: string;
    emptyDescManage: string;
    emptyDescView: string;
    todayBadge: string;
    sessionCount: string;
    weekSummaryAria: string;
    dayAria: string;
    more: string;
    monthEmptyTitle: string;
    dayCountAria: string;
    timetableCaption: string;
    timeColumn: string;
    todayAria: string;
    sessionTitle: string;
    selectedSession: string;
    backToSchedule: string;
    newMeta: string;
    newTitle: string;
    newIntro: string;
    sessionInfo: string;
    newDesc: string;
    editMeta: string;
    editTitle: string;
    editDesc: string;
    makeupBadge: string;
    weeklyBadge: string;
    cancelTitle: string;
    cancelDesc: string;
    cancelOne: string;
    cancelOneConfirm: string;
    cancelFuture: string;
    cancelFutureConfirm: string;
    makeupLink: string;
    viewNote: string;
    writeNote: string;
    writeSessionNoteNow: string;
    makeupMeta: string;
    makeupTitle: string;
    makeupEligibleIntro: string;
    originalSession: string;
    makeupInfo: string;
    makeupDesc: string;
  };
  appointmentForm: {
    client: string;
    chooseClient: string;
    therapist: string;
    chooseTherapist: string;
    room: string;
    roomPlaceholder: string;
    date: string;
    startTime: string;
    duration: string;
    durationHelp: string;
    repeat: string;
    single: string;
    weekly: string;
    repeatWeekday: string;
    repeatUntil: string;
    scope: string;
    scopeOne: string;
    scopeOneHelp: string;
    scopeFuture: string;
    scopeFutureHelp: string;
    scopeFutureCount: string;
    saveMakeup: string;
    save: string;
  };
  attendance: {
    label: string;
    unsaved: string;
    saving: string;
    saved: string;
    error: string;
    connection: string;
  };
  noteDetail: {
    metaTitle: string;
    backHome: string;
    title: string;
    missing: string;
    saved: string;
    printLink: string;
    audioTitle: string;
    audioDesc: string;
    audioUploaded: string;
    audioRecorded: string;
    audioSeconds: string;
    audioKeepUntil: string;
    audioPlay: string;
    writeTitle: string;
    writeDesc: string;
    versionNow: string;
    historyTitle: string;
    historyDesc: string;
    noHistory: string;
    fieldArea: string;
    nextStepTitle: string;
    nextStepDesc: string;
    nextStepMission: string;
    nextStepReport: string;
    signaturesTitle: string;
    signaturesDesc: string;
    signaturesBothDone: string;
    signaturesIncomplete: string;
    signaturesSaved: string;
    providerSigTitle: string;
    guardianSigTitle: string;
    methodGuardianLogin: string;
    methodInPerson: string;
    methodProviderLogin: string;
    notSignedYet: string;
    providerSignerPlaceholder: string;
    guardianSignerPlaceholder: string;
    reSignToggle: string;
  };
  noteForm: {
    domain: string;
    areaNone: string;
    otherMemo: string;
    otherPlaceholder: string;
    hint: string;
    save: string;
    otherStatus: string;
    saveReview: string;
    saveDraft: string;
  };
  noteFields: Record<
    "goal" | "activity" | "child_response" | "evaluation" | "next_plan",
    { label: string; placeholder: string }
  >;
  voice: {
    modelBrowser: string;
    modelMock: string;
    modelManual: string;
    fallback: string;
    keepFailed: string;
    converting: string;
    converted: string;
    keptBoth: string;
    keptFailed: string;
    convertFailed: string;
    fileKept: string;
    fileFailed: string;
    noRecorder: string;
    noMic: string;
    recording: string;
    validationProblem: string;
    audioEmpty: string;
    audioTooLarge: string;
    audioUnsupported: string;
    audioMismatch: string;
    keptText: string;
    keepTextFailed: string;
    pasted: string;
    title: string;
    draftTag: string;
    introBefore: string;
    introStrong: string;
    introAfter: string;
    privacy: string;
    stop: string;
    timerAria: string;
    start: string;
    upload: string;
    uploadAria: string;
    memoLabel: string;
    memoPlaceholder: string;
    keepText: string;
    targetLabel: string;
    paste: string;
    historyTitle: string;
    fileKeptTag: string;
    loadText: string;
  };
  notePrint: {
    metaTitle: string;
    back: string;
    notApproved: string;
    title: string;
    child: string;
    datetime: string;
    therapist: string;
    approval: string;
    signatureTherapist: string;
    signatureOwner: string;
    signSuffix: string;
    printButton: string;
    serviceName: string;
    clientBirthDate: string;
    providerBirthDate: string;
    location: string;
    durationMinutes: string;
    guardianSignature: string;
    providerSignature: string;
    blankSignature: string;
    signedAtLabel: string;
    hashLabel: string;
    dualSignatureWarning: string;
    monthlyPrintLink: string;
    singlePrintBadge: string;
  };
  monthlyNotePrint: {
    metaTitle: string;
    title: string;
    subtitle: string;
    backToNotes: string;
    backToGuardian: string;
    selectClient: string;
    selectMonth: string;
    applyFilter: string;
    noClient: string;
    noSessions: string;
    orgName: string;
    targetMonth: string;
    clientName: string;
    clientBirthDate: string;
    providerName: string;
    providerBirthDate: string;
    serviceName: string;
    totalSessions: string;
    minutesUnit: string;
    dualSigWarningTitle: string;
    dualSigWarningBody: string;
    colDate: string;
    colTime: string;
    colLocation: string;
    colContent: string;
    colGuardianSign: string;
    colProviderSign: string;
    missingNote: string;
    blankHandwritten: string;
    unsignedShort: string;
    hashShort: string;
    sessionOptionPrint: string;
    totalRowLabel: string;
    signedBothSummary: string;
    ownerConfirmTitle: string;
    ownerConfirmStamp: string;
  };
  eduClaimPrint: {
    metaTitle: string;
    title: string;
    subtitle: string;
    back: string;
    orgName: string;
    regNo: string;
    officeCode: string;
    periodMonth: string;
    createdAt: string;
    summaryLabel: string;
    colNo: string;
    colClient: string;
    colSessions: string;
    colAmount: string;
    noRows: string;
    totalRow: string;
    authorConfirm: string;
    ownerConfirm: string;
    stampSuffix: string;
  };
  errors: {
    problem: string;
    appTitle: string;
    appDesc: string;
    retry: string;
    goHome: string;
    code: string;
    scheduleTitle: string;
    notesTitle: string;
    notesDesc: string;
  };
  notFound: {
    title: string;
    desc: string;
    dashboard: string;
  };
  loading: {
    app: string;
    clients: string;
    schedule: string;
    notes: string;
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
    nextStepTitle: string;
    nextStepDesc: string;
    nextStepAction: string;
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
    monthlyPrintButton: string;
    singlePrintOption: string;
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
    payrollEstimate: string;
    payrollHint: string;
    auditTitle: string;
    auditReady: string;
    auditIncomplete: string;
    auditDdayHint: string;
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
    forms: Record<string, string>;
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
  reports: {
    process: { ariaLabel: string; step1: string; step2: string; step3: string };
    goalTrend: {
      title: string;
      desc: string;
      noData: string;
      latest: string;
      trendUp: string;
      trendDown: string;
      trendFlat: string;
      trendNone: string;
    };
    weekly: {
      title: string;
      desc: string;
      conversionRate: string;
      missingNotes: string;
      outstanding: string;
      usageRate: string;
      actionsTitle: string;
      action: { missing_notes: string; outstanding: string; conversion: string; usage: string; all_good: string };
      mockNotice: string;
    };
    status: { draft: string; review: string; approved: string; rejected: string; published: string };
    parent: {
      title: string;
      desc: string;
      generateTitle: string;
      generateDesc: string;
      client: string;
      clientPlaceholder: string;
      month: string;
      generate: string;
      clientRequired: string;
      monthInvalid: string;
      saveFailed: string;
      noClients: string;
      listTitle: string;
      empty: string;
      aiDraftBadge: string;
      rejectedReason: string;
      previewTitle: string;
      previewDesc: string;
      sessionCount: string;
      submitReview: string;
      decisionTitle: string;
      approve: string;
      reject: string;
      publish: string;
      publishNote: string;
    };
    mission: {
      title: string;
      desc: string;
      status: { draft: string; approved: string; sent: string; done: string; skipped: string };
      minutes: string;
      approve: string;
      send: string;
      done: string;
      skip: string;
      empty: string;
      suggestTitle: string;
      add: string;
    };
    guardianPackage: {
      title: string;
      desc: string;
      staffDesc: string;
      send: string;
      voucherTitle: string;
      remaining: string;
      expired: string;
      expiringSoon: string;
      ok: string;
      noVoucher: string;
      missionTitle: string;
      noMissions: string;
      minutes: string;
      done: string;
      changeTitle: string;
      sessions: string;
      score: string;
    };
    sign: {
      title: string;
      signed: string;
      button: string;
      signerLabel: string;
      signerPlaceholder: string;
      padLabel: string;
      padHint: string;
      clear: string;
      requiredError: string;
      previewAlt: string;
      imageHash: string;
      contentHash: string;
      version: string;
      errors: {
        permission: string;
        invalid_request: string;
        invalid_month: string;
        invalid_name: string;
        empty: string;
        invalid_format: string;
        too_large: string;
        invalid_png: string;
        already_signed: string;
        saveFailed: string;
      };
    };
    matching: { title: string; desc: string; noCandidate: string; useSlot: string; mockNotice: string };
    growth: {
      title: string;
      desc: string;
      open: string;
      dueTitle: string;
      dueDesc: string;
      noDue: string;
      d30: string;
      generate: string;
      mockNotice: string;
      sessionCount: string;
      child: string;
      period: string;
      goalTrendTitle: string;
      noGoalData: string;
      summaryTitle: string;
      printTitle: string;
      back: string;
      signatureCenter: string;
      signatureGuardian: string;
    };
  };
  settingsPage: {
    metaTitle: string;
    title: string;
    intro: string;
    accessibilityTitle: string;
    accessibilityDesc: string;
    pinchZoomLabel: string;
    pinchZoomDesc: string;
    pinchZoomStatusOn: string;
    pinchZoomStatusOff: string;
    pinchZoomNotice: string;
    pinchZoomSavedOn: string;
    pinchZoomSavedOff: string;
    languageLabel: string;
    languageDesc: string;
    operationsTitle: string;
    operationsDesc: string;
    openLink: string;
    servicesTitle: string;
    servicesDesc: string;
    servicesStatus: string;
    payrollTitle: string;
    payrollDesc: string;
    payrollStatus: string;
    billingTitle: string;
    billingDesc: string;
    billingStatus: string;
    billingDocsStatus: string;
    onboardingTitle: string;
    onboardingDesc: string;
    onboardingStatus: string;
    municipalityTitle: string;
    municipalityDesc: string;
    municipalitySelectLabel: string;
    municipalitySave: string;
    municipalitySaving: string;
    municipalityYearBadge: string;
    municipalityLawSourceLabel: string;
    municipalityDualSignatureBadge: string;
    municipalitySaved: string;
    municipalitySavedMigrated: string;
    municipalityErrorInvalid: string;
    municipalityErrorForbidden: string;
    municipalityErrorGeneric: string;
    municipalityOpenAudit: string;
    payModes: {
      per_session: string;
      revenue_share: string;
      hourly: string;
      mixed: string;
    };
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
    demoQuick: "바로 로그인",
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
    actionSectionTitle: "지금 해야 할 일",
    summarySectionTitle: "센터 현황 요약",
    summarySectionGuardianTitle: "내 현황 요약",
    summarySectionDesc: "오늘 실행 목록과 분리된 센터 지표·월말 요약입니다.",
    weeklyReportToggle: "주간 개선 리포트 보기",
    viewAllMissing: "미작성 전체 보기",
  },

  workflow: {
    ariaLabel: "오늘의 업무 플로우 가이드",
    title: "오늘의 업무 플로우",
    progress: "{done}/{total} 완료",
    done: "완료",
    pending: "확인",
    signed: "서명 완료",
    unsigned: "서명 필요",
    auditLink: "감사",
    shortcut: "바로가기",
    owner: {
      schedule: "오늘 일정·출결",
      notes: "일지 확인·승인",
      payments: "수납·바우처",
      reportsAudit: "리포트·감사",
    },
    ownerDesc: {
      schedule: "오늘 회기 출결 및 진행 확인",
      notes: "미작성·임시 일지 확인",
      payments: "미수금·잔여 부족 바우처 확인",
      reportsAudit: "월간 리포트·점검 서류 확인",
    },
    therapist: {
      schedule: "오늘 내 회기",
      notes: "일지 작성",
      missions: "놀이 미션",
    },
    therapistDesc: {
      schedule: "오늘 진행할 내 회기 확인",
      notes: "완료된 회기 일지 바로 작성",
      missions: "가정 연계 놀이 미션 확인",
    },
    guardian: {
      reports: "이번 달 리포트",
      missions: "놀이 미션",
      signature: "전자서명",
    },
    guardianDesc: {
      reports: "이번 달 발달 리포트 읽기",
      missions: "가정 놀이 미션 수행하기",
      signature: "동의서·리포트 전자서명",
    },
  },

  billing: {
    title: "구독·요금제",
    intro: "센터 구독 상태와 사용량 한도를 확인하고 플랜을 전환합니다. 결제는 mock 제공자만 사용합니다.",
    savedPlan: "플랜을 전환했습니다.",
    savedDoc: "보안문서 확인 상태를 갱신했습니다.",
    currentPlan: "현재 구독",
    planStatus: "상태",
    billingProvider: "결제 제공자",
    trialEnds: "체험 만료",
    childrenUsage: "아동 수",
    staffUsage: "직원 수",
    aiMinutes: "AI 사용 시간(분)",
    limitReached: "요금제 한도에 도달했습니다. 플랜 업그레이드가 필요합니다.",
    limitOk: "요금제 한도 내입니다.",
    changePlan: "플랜 전환",
    changePlanIntro: "실결제 없이 플랜을 즉시 전환합니다(mock).",
    currentBadge: "현재",
    switchTo: "이 플랜으로 전환",
    securityDocs: "보안문서 체크리스트",
    securityDocsIntro: "개인정보처리방침·위탁운영·접근통제 등 보안문서 확인 상태를 관리합니다.",
    noDocs: "보안문서 항목이 없습니다.",
    docConfirmed: "확인",
    docPending: "미확인",
    docConfirm: "확인 처리",
    error_same_plan: "이미 선택된 플랜입니다.",
    error_owner_only: "원장만 변경할 수 있습니다.",
    error_unknown_doc: "알 수 없는 보안문서입니다.",
    error_unknown_plan: "알 수 없는 플랜입니다.",
    error_unknown: "요청을 처리할 수 없습니다.",
    process: {
      ariaLabel: "구독·보안 점검 절차",
      step1: "현재 요금제·한도 확인",
      step2: "플랜 변경(mock)",
      step3: "보안문서 5종 점검",
    },
  },
  onboarding: {
    title: "센터 셀프 온보딩",
    intro: "2호 센터 정보를 입력하면 테넌트와 기본 사업 6종, 체험 구독이 즉시 생성됩니다.",
    formTitle: "센터 등록",
    formIntro: "원장 계정으로 사용할 이메일과 비밀번호를 설정하세요.",
    centerName: "센터 이름",
    ownerName: "원장 이름",
    email: "이메일",
    password: "비밀번호",
    passwordHint: "8자 이상",
    submit: "센터 만들기",
    doneTitle: "온보딩이 완료되었습니다",
    doneIntro: "새 센터 테넌트가 생성되었습니다.",
    doneTrial: "starter 플랜 30일 체험 구독이 시작되었습니다.",
    doneBusiness: "기본 사업 6종이 등록되었습니다.",
    doneDocs: "보안문서 체크리스트가 준비되었습니다.",
    goLogin: "로그인하러 가기",
    error_invalid_name: "이름은 2자 이상 입력하세요.",
    error_invalid_email: "이메일 형식이 올바르지 않습니다.",
    error_weak_password: "비밀번호는 8자 이상이어야 합니다.",
    error_email_taken: "이미 사용 중인 이메일입니다.",
  },
  nav: {
    ariaLabel: "주 메뉴",
    today: "오늘",
    clients: "아동",
    schedule: "일정",
    notes: "일지",
    payments: "수납",
    services: "사업",
    payroll: "급여",
    audit: "감사",
    billing: "구독·요금제",
    onboarding: "온보딩",
    settings: "설정",
    reports: "리포트",
    groups: {
      daily: "매일 쓰는 업무",
      communicate: "리포트·소통",
      operations: "월말·운영 관리",
      settings: "센터 설정",
    },
    more: "더보기",
    close: "닫기",
    openMenu: "메뉴 열기",
    guardian: "보호자 앱",
  },
  reconcile: {
    metaTitle: "오픈뱅킹 대사·교육청 서식",
    title: "입금 대사 · 교육청 청구",
    intro: "오픈뱅킹 mock 거래와 결제 원장을 대사하고 교육청 청구 서식을 만듭니다. 외부 기관 실연동은 없습니다.",
    ingestTitle: "오픈뱅킹 mock 거래 적재",
    ingestDescription: "거래 내역을 직접 입력해 적재합니다(가짜 데이터). 계좌번호는 자동 마스킹됩니다.",
    fintechUseNum: "핀테크 이용번호",
    accountNumber: "계좌번호",
    txnDate: "거래일",
    amount: "금액",
    counterparty: "거래자 메모",
    ingest: "거래 적재",
    reconcileNow: "자동 대사 실행",
    summary: "{matched}건 대사 · {unmatched}건 미대사",
    colDate: "거래일",
    colAccount: "계좌",
    colAmount: "금액",
    colCounterparty: "거래자",
    colStatus: "상태",
    statusMatched: "대사 완료",
    statusUnmatched: "미대사",
    noTxns: "이번 달 적재된 mock 거래가 없습니다.",
    eduTitle: "교육청 청구 서식",
    eduDescription: "사업코드와 청구월을 지정해 서식을 집계·저장합니다. 인쇄 버튼으로 제출용 서식을 출력할 수 있습니다.",
    officeCode: "교육청 사업코드",
    createExport: "서식 생성",
    exportsTitle: "제출 이력",
    noExports: "제출 이력이 없습니다.",
    print: "인쇄",
    printClaim: "청구서 인쇄",
    backToPayments: "수납으로 돌아가기",
    savedDone: "저장했습니다.",
    savedError: "저장하지 못했습니다. 입력을 확인하세요.",
    process: {
      ariaLabel: "오픈뱅킹 대사 절차",
      step1: "mock 거래 적재",
      step2: "자동 대사 매칭",
      step3: "교육청 청구 서식 출력",
    },
  },
  guardianApp: {
    metaTitle: "보호자 앱",
    title: "보호자 포털",
    intro: "일정·리포트·미션·전자서명을 한 화면에서 확인합니다.",
    scheduleTitle: "이번 주 일정",
    noSchedule: "예정된 일정이 없습니다.",
    reportsTitle: "리포트",
    noReports: "공개된 리포트가 없습니다.",
    missionsTitle: "놀이 미션",
    noMissions: "미션이 없습니다.",
    signatureTitle: "이번 달 전자서명",
    signed: "서명 완료",
    notSigned: "미서명",
    pwaHint: "브라우저 '홈 화면에 추가'로 앱처럼 사용할 수 있습니다.",
  },
  common: {
    monthLabel: "{year}년 {month}월",
    sessions: "{count}회기",
    cases: "{count}건",
    people: "{count}명",
    times: "{count}회",
    limitNone: "제한 없음",
    notSet: "미정",
    save: "저장",
    saving: "저장 중…",
    previous: "이전",
    next: "다음",
    today: "오늘",
    name: "이름",
    email: "이메일",
    phone: "연락처",
    relation: "관계",
    noItems: "표시할 일정이 없습니다.",
    edit: "수정",
    nextStep: "다음 단계",
  },
  status: {
    appointment: { scheduled: "예정", done: "완료", no_show: "결석", canceled: "취소" },
    note: { draft: "초안", review: "검토", approved: "승인" },
    client: { prospect: "상담 전", active: "이용 중", closed: "종결" },
    service: { active: "이용 중", pending: "승인 대기", rejected: "거절됨", ended: "종료" },
    exception: { pending: "예외 승인 대기", approved: "예외 승인", rejected: "예외 거절" },
  },
  weekdays: { sun: "일", mon: "월", tue: "화", wed: "수", thu: "목", fri: "금", sat: "토" },
  genders: { none: "선택 안 함", female: "여", male: "남", other: "기타" },
  ageGroups: { child: "아동", adult: "성인" },
  relations: {
    mother: "모",
    father: "부",
    legal_rep: "법정대리인",
    grandparent: "조부모",
    self: "본인",
    other: "기타",
  },
  clients: {
    metaTitle: "아동",
    title: "아동",
    introStaff: "아동 기록을 찾고, 담당 치료사와 보호자를 확인합니다.",
    introGuardian: "내 아이로 연결된 아동만 보입니다.",
    total: "총 {count}명",
    add: "아동 등록",
    listTitle: "아동 명단",
    listDesc: "이름을 누르면 보호자와 최근 일지를 볼 수 있습니다.",
    searchPlaceholder: "아동 이름, 보호자 이름·연락처",
    searchAria: "아동 검색",
    search: "검색",
    showAll: "전체 보기",
    emptySearchTitle: "검색 결과가 없습니다.",
    emptyNoneTitle: "아직 등록된 아동이 없습니다.",
    emptySearchDesc: "다른 이름이나 연락처로 찾아보세요.",
    emptyNoneDesc: "아동을 등록하면 일정과 일지를 이어서 관리할 수 있습니다.",
    colName: "이름",
    colBirth: "생년월일",
    colTherapist: "담당 치료사",
    colGuardian: "보호자",
    colStatus: "상태",
    ageLabel: "만 {age}세",
    unassigned: "미배정",
    unlinked: "미연결",
    guardianNames: "보호자 {names}",
    guardianCount: "{count}명",
    pageOf: "페이지 {page} / {total}",
  },
  clientDetail: {
    metaTitle: "아동 상세",
    back: "아동 목록",
    edit: "수정",
    voucher: "바우처 잔여",
    consent: "동의서",
    basicInfo: "기본 정보",
    therapist: "담당 치료사",
    birthDate: "생년월일",
    gender: "성별",
    referral: "유입 경로",
    memo: "메모",
    none: "없음",
    notRecorded: "미기재",
    guardiansTitle: "보호자 연결",
    guardiansDesc: "아이와 연결된 보호자와 권한입니다.",
    noGuardians: "연결된 보호자가 없습니다.",
    linkGuardian: "보호자 연결하기",
    guardianEdit: "보호자 수정",
    payer: "결제",
    signer: "서명",
    notifier: "알림",
    legalRep: "법정대리인",
    noContact: "연락처 없음",
    reportView: "리포트 열람",
    reportAllowed: "가능",
    reportDenied: "제한",
    appointmentsTitle: "최근 일정",
    appointmentsDesc: "최근 20건입니다.",
    notesTitle: "회기 일지",
    notesDesc: "저장할 때마다 이전 내용이 남습니다.",
    noNotes: "작성된 일지가 없습니다.",
    viewNote: "일지 보기",
  },
  clientForm: {
    intro: "이름과 생년월일은 꼭 필요합니다. 나머지는 나중에 채워도 됩니다.",
    name: "이름",
    birthDate: "생년월일",
    therapist: "담당 치료사",
    status: "상태",
    extra: "추가 정보 (선택)",
    gender: "성별",
    ageGroup: "아동/성인",
    referral: "유입 경로",
    referralPlaceholder: "예: 지역아동센터, 보호자 소개",
    memo: "메모",
    saveUpdate: "아동 정보 저장",
    create: "아동 등록",
    newMeta: "아동 등록",
    newTitle: "아동 등록",
    newIntro: "이름과 생년월일을 등록한 뒤 담당 치료사와 보호자를 연결할 수 있습니다.",
    basicInfo: "기본 정보",
    newDesc: "주민등록번호는 받지 않습니다.",
    editMeta: "아동 수정",
    editBack: "{name} 상세",
    editTitle: "{name} 수정",
    editIntro: "기본 정보와 사업·보호자 연결을 이 화면에서 관리합니다.",
    editBasicDesc: "저장한 내용은 아동 목록과 상세에 바로 반영됩니다.",
    saved: "저장했습니다.",
    savedService: "사업을 등록했습니다.",
    savedServicePending: "중복 예외 승인 요청을 등록했습니다. 원장 승인 후 이용할 수 있습니다.",
    savedServiceApproved: "중복 예외를 승인했습니다.",
    savedServiceRejected: "중복 예외를 거절했습니다.",
    guardianSectionTitle: "보호자 연결",
    guardianSectionMeta: "{count}명",
    guardianSectionDesc:
      "한 아이에 여러 보호자, 한 보호자에 여러 아이를 연결할 수 있습니다. 법정대리인과 수신·결제 역할을 보호자별로 지정합니다.",
    noGuardians: "연결된 보호자가 없습니다.",
    noGuardiansRegistered: "등록된 보호자가 없습니다. 먼저 보호자를 등록해 주세요.",
    newGuardian: "새 보호자 등록",
  },
  guardianLink: {
    guardian: "보호자",
    choose: "보호자 선택",
    relation: "관계",
    extra: "추가 권한 (선택)",
    extraHelp: "보통은 그대로 두어도 됩니다. 리포트 열람만 켜져 있습니다.",
    legalRep: "법정대리인",
    payer: "결제",
    notifier: "알림",
    signer: "서명",
    reportView: "리포트 열람",
    linking: "연결 중…",
    link: "보호자 연결",
    editPermissions: "권한 수정",
    saveLink: "연결 저장",
    guardianRelationAria: "보호자 관계",
  },
  serviceReg: {
    title: "사업 등록",
    intro:
      "한 아동에 여러 사업을 등록할 수 있습니다. 정해진 중복 조합은 예외 사유·증빙을 입력하고 원장 승인을 받아야 합니다.",
    none: "등록된 사업이 없습니다.",
    perSession: "회당 정산 · {cycle} · 시작 {date}",
    reason: "사유",
    evidence: "증빙",
    requested: "요청 {name}",
    decided: "결정 {name}",
    approve: "예외 승인",
    reject: "거절",
    waiting: "원장 승인을 기다리고 있습니다.",
    add: "사업 추가",
    formEmpty: "등록 가능한 사업이 없습니다. 승인 대기·이용 중인 사업은 아래 목록에서 확인해 주세요.",
    service: "사업",
    chooseService: "사업을 선택하세요",
    area: "영역",
    areaNone: "선택 안 함",
    otherMemo: "기타 영역 메모",
    otherPlaceholder: "예: 심리지원, 학습지원",
    start: "시작일",
    exceptionSummary: "중복 예외 요청 (중복 조합일 때만)",
    exceptionHelp:
      "사유와 증빙 설명을 모두 입력하면 원장 승인 대기로 등록됩니다. 실장은 승인할 수 없습니다.",
    reasonLabel: "예외 사유",
    reasonPlaceholder: "예: 보호자 요청으로 두 사업을 병행합니다.",
    evidenceLabel: "증빙 설명",
    evidencePlaceholder: "예: 보호자 상담 기록 2026-12-04, 기관 승인 메일",
    submit: "사업 등록",
    submitting: "등록 중…",
  },
  guardianAdmin: {
    metaNew: "보호자 등록",
    metaEdit: "보호자 수정",
    backToClientEdit: "아동 수정으로 돌아가기",
    backToList: "아동 목록",
    newTitle: "보호자 등록",
    newIntro: "보호자를 먼저 등록한 뒤 아동 수정 화면에서 연결과 역할을 정합니다.",
    infoTitle: "보호자 정보",
    newInfoDesc: "이름과 연락처만으로 등록합니다.",
    editInfoDesc: "연결된 아동의 목록과 역할은 아동 상세에서 확인합니다.",
    editTitle: "{name} 수정",
    editIntro: "보호자 연락처와 관계를 수정합니다.",
    saved: "저장했습니다.",
    create: "보호자 등록",
    saveUpdate: "보호자 정보 저장",
  },
  schedule: {
    metaTitle: "일정",
    title: "일정",
    intro: "주 단위로 회기를 확인하고, 출결·보강·반복 일정을 관리합니다.",
    add: "일정 등록",
    week: "주",
    month: "월",
    savedCreated: "일정을 등록했습니다.",
    savedSeries: "반복 일정을 등록했습니다.",
    savedUpdated: "일정을 저장했습니다.",
    savedCanceled: "일정을 취소했습니다.",
    savedMakeup: "보강 일정을 등록했습니다.",
    errorNotFound: "일정을 찾을 수 없습니다.",
    errorCancel: "일정을 취소하지 못했습니다. 다시 시도해 주세요.",
    errorGeneric: "요청을 처리하지 못했습니다.",
    emptyTitle: "이번 주에는 예정된 회기가 없습니다.",
    emptyDescManage: "다른 주로 이동하거나 새 일정을 등록해 보세요.",
    emptyDescView: "다른 주로 이동해 보세요.",
    todayBadge: "오늘",
    sessionCount: "{count}회기",
    weekSummaryAria: "이번 주 요약",
    dayAria: "{label}요일 {day}일, {count}회기",
    more: "+{count}개 더 보기",
    monthEmptyTitle: "이 달에는 예정된 회기가 없습니다.",
    dayCountAria: "회기 {count}건",
    timetableCaption: "주간 시간표. 회기를 선택하면 아래에 상세가 열립니다.",
    timeColumn: "시각",
    todayAria: "오늘",
    sessionTitle: "{date} · {name} 회기",
    selectedSession: "선택한 회기",
    backToSchedule: "일정으로 돌아가기",
    newMeta: "일정 등록",
    newTitle: "일정 등록",
    newIntro:
      "단발 회기 또는 매주 반복 회기를 등록합니다. 치료사·치료실 시간이 겹치면 저장되지 않습니다.",
    sessionInfo: "회기 정보",
    newDesc: "반복 등록은 같은 요일·시간으로 종료일까지 회기를 만듭니다.",
    editMeta: "일정 수정",
    editTitle: "일정 수정",
    editDesc: "시간·치료사·치료실을 바꾸면 저장 전에 겹침을 확인합니다.",
    makeupBadge: "보강",
    weeklyBadge: "주 반복",
    cancelTitle: "일정 취소",
    cancelDesc:
      "취소한 회기는 출결 기록은 남지만 시간표 자리는 비워집니다. 보강은 취소·결석 회기에서 만들 수 있습니다.",
    cancelOne: "이 회기 취소",
    cancelOneConfirm: "이 회기를 취소할까요? 취소한 회기는 보강 일정을 만들 수 있습니다.",
    cancelFuture: "이 회기부터 전체 취소",
    cancelFutureConfirm:
      "이 회기부터 예정된 반복 회기를 모두 취소할까요? 이미 완료·결석 처리된 회기는 그대로 남습니다.",
    makeupLink: "보강 일정 만들기",
    viewNote: "일지 보기",
    writeNote: "일지 작성",
    writeSessionNoteNow: "이 회기 일지 바로 작성",
    makeupMeta: "보강 일정",
    makeupTitle: "보강 일정",
    makeupEligibleIntro: "결석하거나 취소된 회기만 보강 일정을 만들 수 있습니다.",
    originalSession: "{name} · 원래 회기 {date} {time}",
    makeupInfo: "보강 정보",
    makeupDesc: "결석·취소 회기 한 건에는 보강 일정 한 건을 만들 수 있습니다.",
  },
  appointmentForm: {
    client: "아동",
    chooseClient: "아동을 선택하세요",
    therapist: "담당 치료사",
    chooseTherapist: "치료사를 선택하세요",
    room: "치료실",
    roomPlaceholder: "예: 1층 언어실 (선택)",
    date: "날짜",
    startTime: "시작 시각",
    duration: "회기 길이(분)",
    durationHelp: "보강은 원래 회기와 같은 길이로 잡힙니다.",
    repeat: "반복",
    single: "단발 회기",
    weekly: "매주 반복",
    repeatWeekday: "반복 요일",
    repeatUntil: "반복 종료일",
    scope: "수정 범위",
    scopeOne: "이 회기만 (반복에서 분리)",
    scopeOneHelp: "이 회기만 바꾸면 반복에서 분리됩니다.",
    scopeFuture: "이 회기부터 전체",
    scopeFutureHelp: "날짜는 그대로 두고 시작 시각·길이·치료사·치료실만 바뀝니다.",
    scopeFutureCount:
      " 예정 {changing}회가 바뀌고, 이미 완료·결석·취소된 {kept}회와 지난 회기는 그대로 둡니다.",
    saveMakeup: "보강 일정 저장",
    save: "일정 저장",
  },
  attendance: {
    label: "출결",
    unsaved: "아직 저장 전 · Enter를 누르면 저장",
    saving: "저장 중…",
    saved: "✓ 저장됨",
    error: "저장 실패: {error} 이전 값으로 되돌렸습니다.",
    connection: "연결을 확인해 주세요.",
  },
  noteDetail: {
    metaTitle: "회기 일지",
    backHome: "오늘 할 일",
    title: "{name} 회기 일지",
    missing: "미작성",
    saved: "일지를 저장했습니다.",
    printLink: "인쇄용 서식 보기",
    audioTitle: "보관한 음성 파일",
    audioDesc: "담당 치료사·원장·실장만 들을 수 있어요. 보관 기간이 지나면 지워집니다.",
    audioUploaded: "올린 파일",
    audioRecorded: "녹음",
    audioSeconds: " · {seconds}초",
    audioKeepUntil: " · {date}까지 보관",
    audioPlay: "보관한 음성 파일 재생",
    writeTitle: "일지 작성",
    writeDesc: "영역을 고르고 내용을 채운 뒤 저장하세요. 저장할 때마다 이전 내용이 남습니다.",
    versionNow: " 현재 v{version}",
    historyTitle: "수정 이력",
    historyDesc: "이전 내용은 읽기만 할 수 있습니다.",
    noHistory: "아직 이전 버전이 없습니다.",
    fieldArea: "영역",
    nextStepTitle: "다음 단계로 이어서 진행하세요",
    nextStepDesc: "승인된 회기 일지입니다. 놀이 미션을 제안하거나 보호자 리포트를 생성할 수 있습니다.",
    nextStepMission: "놀이 미션 제안",
    nextStepReport: "부모 리포트 생성하기",
    signaturesTitle: "회기 전자서명 (양측 확인)",
    signaturesDesc: "제주지역사회서비스지원단 기준에 따라 매 회기 제공인력과 보호자(이용자) 양측의 서명을 불변 원장으로 보관합니다.",
    signaturesBothDone: "양측 서명 완료",
    signaturesIncomplete: "서명 대기",
    signaturesSaved: "전자서명이 불변 원장에 기록되었습니다.",
    providerSigTitle: "제공인력 서명",
    guardianSigTitle: "보호자 현장 서명",
    methodGuardianLogin: "보호자 로그인",
    methodInPerson: "현장 서명",
    methodProviderLogin: "제공인력 로그인",
    notSignedYet: "미서명",
    providerSignerPlaceholder: "제공인력 성명",
    guardianSignerPlaceholder: "보호자(이용자) 성명",
    reSignToggle: "정정 재서명",
  },
  noteForm: {
    domain: "영역",
    areaNone: "선택 안 함",
    otherMemo: "기타 영역 메모",
    otherPlaceholder: "예: 표현언어, 학습지원",
    hint: "저장하면 승인으로 기록되고, 미작성 목록에서 빠집니다.",
    save: "저장",
    otherStatus: "다른 상태로 저장",
    saveReview: "검토로 저장",
    saveDraft: "초안으로 저장",
  },
  noteFields: {
    goal: { label: "목표", placeholder: "이번 회기의 목표" },
    activity: { label: "활동", placeholder: "진행한 활동과 자료" },
    child_response: { label: "아동 반응", placeholder: "아동이 보인 반응과 수행" },
    evaluation: { label: "평가", placeholder: "목표 대비 평가" },
    next_plan: { label: "다음 계획", placeholder: "다음 회기 계획" },
  },
  voice: {
    modelBrowser: "브라우저 음성 인식",
    modelMock: "예시(더미) 변환",
    modelManual: "직접 입력",
    fallback: "아래 칸에 직접 입력해 주세요.",
    keepFailed: "보관하지 못했습니다.",
    converting: "텍스트로 옮기는 중입니다…",
    converted: "{model}로 옮겼어요. {kept} 내용을 확인하고 고쳐 주세요.",
    keptBoth: "원본 파일도 보관했어요.",
    keptFailed: "파일 보관은 실패했어요.",
    convertFailed: "텍스트로 옮기지 못했어요. {stored} {fallback}",
    fileKept: "파일은 보관했어요.",
    fileFailed: "파일 보관도 실패했어요.",
    noRecorder: "이 브라우저는 녹음을 지원하지 않아요. 오디오 파일을 올리거나 {fallback}",
    noMic: "마이크를 쓸 수 없어요(권한 거부 또는 마이크 없음). 오디오 파일을 올리거나 {fallback}",
    recording: "녹음 중입니다. 최대 {seconds}초, 핵심 3가지만 말해 주세요.",
    validationProblem: "{problem} {fallback}",
    audioEmpty: "빈 파일입니다.",
    audioTooLarge: "파일이 너무 큽니다. 10MB 이하만 올릴 수 있어요.",
    audioUnsupported: "오디오 파일(webm, ogg, wav, mp3, m4a)만 올릴 수 있어요.",
    audioMismatch: "파일 내용이 오디오 형식과 맞지 않습니다.",
    keptText: "원문 메모를 보관했어요.",
    keepTextFailed: "원문을 보관하지 못했어요. 내용은 이 화면에 그대로 남아 있습니다.",
    pasted: "{label} 칸 끝에 붙였어요. 필요한 만큼 나눠 옮기고 다듬은 뒤 저장해 주세요.",
    title: "음성·메모로 시작하기",
    draftTag: "(초안 · 확정 전)",
    introBefore: "말하거나 적은 내용이 아래 칸에 ",
    introStrong: "원문 그대로",
    introAfter:
      " 들어갑니다. AI가 쓴 글이 아니고 여섯 칸에 자동으로 나누지 않아요. 직접 옮겨 주세요.",
    privacy:
      "아동 음성은 민감정보입니다. 브라우저 음성 인식은 음성을 브라우저 제공업체 서버로 보낼 수 있어요. 시험 단계라 실제 아동 데이터에는 쓰지 마세요.",
    stop: "녹음 끝내기",
    timerAria: "녹음 시간 {time}",
    start: "녹음 시작",
    upload: "오디오 파일 올리기",
    uploadAria: "오디오 파일 올리기 ({size}MB 이하)",
    memoLabel: "원문 메모 (직접 입력도 됩니다)",
    memoPlaceholder:
      "예: 낱말 카드로 3어문 두 번 스스로 말함. 눈맞춤 좋아짐. 다음엔 '왜?' 질문 넣기.",
    keepText: "원문 보관하기",
    targetLabel: "원문을 옮길 칸",
    paste: "선택한 칸 끝에 붙이기",
    historyTitle: "보관한 원문",
    fileKeptTag: " · 파일 보관",
    loadText: "이 원문 불러오기",
  },
  notePrint: {
    metaTitle: "회기 일지 서식",
    back: "회기 일지로 돌아가기",
    notApproved: "승인된 일지만 서식으로 출력할 수 있습니다. 먼저 일지를 승인해 주세요.",
    title: "회기 일지",
    child: "아동",
    datetime: "일시",
    therapist: "담당 치료사",
    approval: "승인",
    signatureTherapist: "담당 치료사",
    signatureOwner: "원장",
    signSuffix: "(서명)",
    printButton: "인쇄 · PDF로 저장",
    serviceName: "사업명",
    clientBirthDate: "이용자 생년월일",
    providerBirthDate: "제공인력 생년월일",
    location: "제공장소",
    durationMinutes: "{minutes}분",
    guardianSignature: "이용자(보호자) 서명",
    providerSignature: "제공인력 서명",
    blankSignature: "자필 서명란 (미서명)",
    signedAtLabel: "서명시각",
    hashLabel: "검증해시",
    dualSignatureWarning:
      "제주지역사회서비스지원단 기준: 매 회기 이용자(보호자)·제공인력 양측 서명이 필요합니다. 미서명 항목을 확인하세요.",
    monthlyPrintLink: "[서식 제11호] 월 합본 인쇄",
    singlePrintBadge: "단건 인쇄 옵션",
  },
  monthlyNotePrint: {
    metaTitle: "[서식 제11호] 발달재활서비스 제공 기록지(월)",
    title: "[서식 제11호] 발달재활서비스 제공 기록지(월)",
    subtitle: "월별 제공 회기 합본 인쇄 양식 (양측 전자서명 및 SHA-256 검증 요약 포함)",
    backToNotes: "← 일지 목록으로 돌아가기",
    backToGuardian: "← 보호자 포털로 돌아가기",
    selectClient: "이용자(아동)",
    selectMonth: "대상 월",
    applyFilter: "조회",
    noClient: "선택할 수 있는 이용자(아동)가 없습니다.",
    noSessions: "해당 월에 완료된 제공 회기가 없습니다.",
    orgName: "제공기관명",
    targetMonth: "대상 월",
    clientName: "이용자 성명",
    clientBirthDate: "이용자 생년월일",
    providerName: "제공인력 성명",
    providerBirthDate: "제공인력 생년월일",
    serviceName: "사업명",
    totalSessions: "월 합계",
    minutesUnit: "분",
    dualSigWarningTitle: "양측 서명 누락 주의",
    dualSigWarningBody:
      "제주지역사회서비스지원단 매 회기 양측 서명 필수 기준에 따라 미서명 회기 {count}건이 감지되었습니다.",
    colDate: "제공일",
    colTime: "시간·분",
    colLocation: "장소·인력",
    colContent: "서비스 영역·내용·특이사항",
    colGuardianSign: "이용자(보호자) 서명",
    colProviderSign: "제공인력 서명",
    missingNote: "일지 미작성",
    blankHandwritten: "자필 서명란",
    unsignedShort: "미서명",
    hashShort: "해시",
    sessionOptionPrint: "단건 인쇄",
    totalRowLabel: "월 총계",
    signedBothSummary: "양측 서명 완료: {signed} / {total}회기",
    ownerConfirmTitle: "위와 같이 서비스를 제공하였음을 확인합니다.",
    ownerConfirmStamp: "제공기관장 확인 (서명/직인)",
  },
  eduClaimPrint: {
    metaTitle: "교육청 청구 확인서 · 출석부 인쇄",
    title: "교육청 청구 확인서 · 출석부",
    subtitle: "교육청 바우처 청구 집계 명세 전용 A4 인쇄 서식",
    back: "← 입금 대사 · 교육청 청구로 돌아가기",
    orgName: "제공기관명",
    regNo: "지정/사업자번호",
    officeCode: "교육청 사업코드",
    periodMonth: "대상 월",
    createdAt: "집계 시각",
    summaryLabel: "합계",
    colNo: "번호",
    colClient: "이용자(마스킹)",
    colSessions: "회기 수",
    colAmount: "청구 금액",
    noRows: "집계된 청구 명세가 없습니다.",
    totalRow: "합계",
    authorConfirm: "작성자 확인",
    ownerConfirm: "제공기관장 확인",
    stampSuffix: "(서명/직인)",
  },
  errors: {
    problem: "문제가 발생했습니다",
    appTitle: "화면을 불러오지 못했습니다",
    appDesc: "잠시 후 다시 시도해 주세요. 같은 문제가 반복되면 센터 관리자에게 알려 주세요.",
    retry: "다시 시도",
    goHome: "오늘 할 일로",
    code: "오류 코드: {digest}",
    scheduleTitle: "일정을 불러오지 못했습니다",
    notesTitle: "회기 일지를 불러오지 못했습니다",
    notesDesc: "네트워크 상태를 확인한 뒤 다시 시도해 주세요. 저장하지 않은 내용은 남지 않습니다.",
  },
  notFound: {
    title: "찾을 수 없는 화면입니다.",
    desc: "주소가 바뀌었거나 열람 권한이 없을 수 있습니다.",
    dashboard: "대시보드로",
  },
  loading: {
    app: "화면을 불러오는 중입니다.",
    clients: "아동 목록을 불러오는 중입니다.",
    schedule: "일정을 불러오는 중입니다.",
    notes: "회기 일지를 불러오는 중입니다.",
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
    nextStepTitle: "오픈뱅킹 대사 · 교육청 서식 확인",
    nextStepDesc: "수납 내역을 확인한 뒤 입금 거래 자동 대사와 교육청 청구 서식을 출력하세요.",
    nextStepAction: "오픈뱅킹 대사 · 서식 확인",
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
    monthlyPrintButton: "[서식 제11호] 월 합본 인쇄",
    singlePrintOption: "단건 인쇄",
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
    payrollEstimate: "이번 달 급여 예상",
    payrollHint: "치료사 {staff}명 · 예외 {exceptions}건 · 상세는 급여 화면",
    auditTitle: "지도점검·감사 대비",
    auditReady: "준비 완료",
    auditIncomplete: "미완료 {count}건",
    auditDdayHint: "정기점검 {inspection} · 2027 품질평가 {quality}",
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
    forms: {
      clientNameRequired: "이름을 입력해 주세요.",
      clientNameTooLong: "이름은 80자 이내로 입력해 주세요.",
      clientBirthRequired: "생년월일을 입력해 주세요.",
      clientBirthFormat: "생년월일을 YYYY-MM-DD 형식으로 입력해 주세요.",
      clientBirthFuture: "생년월일은 오늘보다 미래일 수 없습니다.",
      clientGender: "성별을 다시 선택해 주세요.",
      clientAgeGroup: "아동·성인 구분을 선택해 주세요.",
      clientStatus: "상태를 다시 선택해 주세요.",
      clientTherapist: "담당 치료사를 다시 선택해 주세요.",
      clientReferralTooLong: "유입 경로는 200자 이내로 입력해 주세요.",
      clientMemoTooLong: "메모는 2000자 이내로 입력해 주세요.",
      guardianNameRequired: "보호자 이름을 입력해 주세요.",
      guardianRelation: "관계를 다시 선택해 주세요.",
      guardianPhone: "연락처는 숫자 7~15자리로 입력해 주세요.",
      guardianEmail: "이메일 형식을 확인해 주세요.",
      scheduleClient: "아동을 선택해 주세요.",
      scheduleStaff: "담당 치료사를 선택해 주세요.",
      scheduleRoom: "치료실 이름은 40자 이내로 입력해 주세요.",
      scheduleDate: "날짜를 YYYY-MM-DD 형식으로 입력해 주세요.",
      scheduleStartTime: "시작 시각을 HH:MM 형식으로 입력해 주세요.",
      scheduleDuration: "회기 길이는 10분에서 240분 사이로 입력해 주세요.",
      scheduleRepeat: "반복 방식을 선택해 주세요.",
      scheduleWeekdaysRequired: "반복할 요일을 하나 이상 선택해 주세요.",
      scheduleWeekdaysInvalid: "요일 값을 다시 선택해 주세요.",
      scheduleUntilRequired: "반복 종료일을 입력해 주세요.",
      scheduleUntilBeforeStart: "반복 종료일은 시작일보다 빠를 수 없습니다.",
      scheduleNoOccurrences: "선택한 요일에 해당하는 회기가 없습니다.",
      scheduleMakeupSource: "보강할 원래 회기를 찾을 수 없습니다.",
      scheduleConflictStaff: "선택한 치료사는 {when}에 이미 다른 회기가 있습니다.",
      scheduleConflictRoom: "선택한 치료실({room})은 {when}에 이미 사용 중입니다.",
      scheduleConflictSaved: "치료사 또는 치료실 시간이 겹쳐 저장하지 못했습니다.",
      scheduleDuplicate: "이미 같은 보강 일정이 있거나 중복된 일정입니다.",
      scheduleMissingRefs: "선택한 아동이나 치료사를 찾을 수 없습니다.",
      scheduleMakeupDuration: "보강 회기 길이는 원래 회기와 같아야 합니다.",
      scheduleInvalidValues: "일정 값을 다시 확인해 주세요.",
      scheduleSaveFailed: "저장하지 못했습니다. 다시 시도해 주세요.",
      scheduleSeriesMissing: "수정할 반복 회기를 찾을 수 없습니다.",
      scheduleDateTimeInvalid: "날짜와 시각을 확인해 주세요.",
      scheduleMakeupOnlyMissed: "결석하거나 취소된 회기만 보강할 수 있습니다.",
      scheduleNotFound: "일정을 찾을 수 없습니다.",
      schedulePermission: "권한이 없습니다.",
      attendanceInvalid: "출결 상태를 다시 선택해 주세요.",
      attendanceNotYours: "본인 일정인지 확인해 주세요.",
      serviceTypeRequired: "사업을 선택해 주세요.",
      serviceAreaRequired: "영역을 목록에서 선택해 주세요.",
      serviceAreaMemoTooLong: "기타 영역 메모는 120자 이내로 입력해 주세요.",
      serviceAreaMemoRequired: "기타 영역은 메모를 입력해 주세요.",
      serviceStartDateInvalid: "시작일을 YYYY-MM-DD 형식으로 입력해 주세요.",
      serviceReasonTooLong: "예외 사유는 1000자 이내로 입력해 주세요.",
      serviceEvidenceTooLong: "증빙 설명은 1000자 이내로 입력해 주세요.",
      serviceExceptionPair: "예외 사유와 증빙 설명을 모두 입력해 주세요.",
      serviceOverlap:
        "{name} 사업과 함께 등록할 수 없습니다. 예외 사유와 증빙 설명을 입력하면 원장 승인 후 등록할 수 있습니다.",
      serviceOverlapBlocked:
        "중복 지원 조합입니다. 예외 사유와 증빙 설명을 입력하면 원장 승인 후 등록할 수 있습니다.",
      serviceDuplicate: "이미 등록했거나 승인 대기 중인 사업입니다.",
      servicePermission: "권한이 없습니다. 원장만 중복 예외를 승인할 수 있습니다.",
      serviceMissingRefs: "아동·사업·영역 설정을 찾을 수 없습니다.",
      serviceSaveFailed: "사업을 등록하지 못했습니다. 다시 시도해 주세요.",
      noteInvalid: "영역과 메모를 확인해 주세요.",
      noteSaveFailed: "일지를 저장하지 못했습니다. 다시 시도해 주세요.",
      consentItemNotFound: "동의 항목을 찾을 수 없습니다.",
      consentTherapistCannotSign: "치료사는 동의서를 서명할 수 없습니다.",
      consentConfirmRequired: "확인 항목에 체크해 주세요.",
      consentSignerRequired: "서명 권한이 있는 보호자를 선택해 주세요.",
      consentUnder14: "만 14세 미만은 법정대리인으로 표시된 보호자만 서명할 수 있습니다.",
      consentNameMismatch: "서명자 성명이 연결된 보호자 이름과 같아야 합니다.",
      consentDocumentChanged:
        "동의 문구나 이력이 바뀌었습니다. 화면을 새로 고쳐 다시 확인해 주세요.",
      consentPermission:
        "서명 권한이 없습니다. 보호자 연결과 법정대리인 지정을 확인해 주세요.",
      consentInvalid: "동의 문구와 서명 내용이 맞지 않습니다. 화면을 새로 고쳐 주세요.",
      consentSaveFailed: "저장하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      dbTherapistOrGuardianMissing: "선택한 담당 치료사나 보호자가 이 센터에 없습니다.",
      dbGuardianLinkDuplicate: "이미 같은 보호자 연결이 있습니다. 관계를 확인해 주세요.",
      dbSaveFailed: "저장하지 못했습니다. 입력값을 확인해 주세요.",
      guardianNotFound: "보호자를 찾을 수 없습니다.",
      guardianRequired: "보호자를 선택해 주세요.",
      linkNotFound: "연결 정보를 찾을 수 없습니다.",
      loginRequired: "로그인이 필요합니다.",
      requestUnreadable: "요청을 읽지 못했습니다.",
      memoEmpty: "저장할 메모나 파일이 없습니다.",
      audioModelInvalid: "변환 방식을 확인해 주세요.",
      sessionNotFound: "회기를 찾을 수 없습니다.",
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
  reports: {
    process: {
      ariaLabel: "리포트 작성 절차",
      step1: "대상 아동·월 선택",
      step2: "초안 생성·검토",
      step3: "승인 후 보호자 발행",
    },
    goalTrend: {
      title: "목표 달성도",
      desc: "승인된 일지의 목표 점수 변화를 보여줍니다. (최대 3개 목표)",
      noData: "아직 승인된 목표 점수 기록이 없습니다.",
      latest: "최근",
      trendUp: "↑ 상승",
      trendDown: "↓ 하락",
      trendFlat: "→ 변화 없음",
      trendNone: "기록 부족",
    },
    weekly: {
      title: "주간 개선 리포트",
      desc: "이번 주 센터 운영 지표와 다음 주 조치 3가지입니다.",
      conversionRate: "상담 전환율",
      missingNotes: "미작성 일지",
      outstanding: "미수금",
      usageRate: "회기 사용률",
      actionsTitle: "다음 주 조치 3가지",
      action: {
        missing_notes: "미작성 일지를 먼저 작성·승인하세요.",
        outstanding: "미수금 상위 아동에게 수납을 요청하세요.",
        conversion: "상담 이후 예약 전환을 다시 확인하세요.",
        usage: "미사용 회기가 있는 아동의 일정을 채우세요.",
        all_good: "이번 주는 놓친 항목이 없습니다.",
      },
      mockNotice: "규칙 기반 계산 결과입니다. (AI 초안 · mock)",
    },
    status: {
      draft: "초안",
      review: "검토 중",
      approved: "승인",
      rejected: "반려",
      published: "발행",
    },
    parent: {
      title: "부모 리포트",
      desc: "승인된 일지를 바탕으로 보호자용 월간 리포트를 만듭니다. 전문용어는 생활언어로 바꾸고 진단·예후 표현은 넣지 않습니다.",
      generateTitle: "리포트 초안 만들기",
      generateDesc: "아동과 월을 고르면 승인된 일지로 AI 초안(규칙 기반 mock)을 만듭니다.",
      client: "아동",
      clientPlaceholder: "아동을 선택하세요",
      month: "월",
      generate: "초안 생성",
      clientRequired: "아동을 선택해 주세요.",
      monthInvalid: "월 형식이 올바르지 않습니다.",
      saveFailed: "저장에 실패했습니다.",
      noClients: "먼저 아동을 등록해 주세요.",
      listTitle: "리포트 목록",
      empty: "리포트가 없습니다.",
      aiDraftBadge: "AI 초안",
      rejectedReason: "반려 사유",
      previewTitle: "보호자 화면 미리보기",
      previewDesc: "실제 보호자에게 보이는 문장입니다.",
      sessionCount: "참여 회기",
      submitReview: "검토 요청",
      decisionTitle: "승인·반려·발행",
      approve: "승인",
      reject: "반려",
      publish: "발행",
      publishNote: "발행하면 보호자 링크에서 열람할 수 있고 알림 발송 대기 행이 쌓입니다. 실제 문자 발송은 다음 단계에서 연결됩니다.",
    },
    mission: {
      title: "5분 놀이 미션",
      desc: "이번 회기 영역에서 집에서 5분 이하로 할 수 있는 놀이 미션을 제안합니다.",
      status: { draft: "초안", approved: "승인", sent: "발송", done: "완료", skipped: "보류" },
      minutes: "{count}분",
      approve: "승인",
      send: "발송",
      done: "완료 체크",
      skip: "보류",
      empty: "아직 미션이 없습니다.",
      suggestTitle: "미션 제안",
      add: "미션 추가",
    },
    guardianPackage: {
      title: "보호자 리포트 패키지",
      desc: "소멸 예정 잔여 횟수, 놀이 미션, 서식 11호 전자서명, 지난달 대비 변화를 한 화면에서 확인합니다.",
      staffDesc: "아동과 월을 고르면 패키지를 발행하고, 미서명 보호자에게 원장 알림을 등록합니다.",
      send: "패키지 발행",
      voucherTitle: "① 소멸 예정 잔여 횟수",
      remaining: "잔여 {count}회",
      expired: "소멸됨",
      expiringSoon: "소멸 임박",
      ok: "이용 가능",
      noVoucher: "등록된 바우처가 없습니다.",
      missionTitle: "② 집에서 이어가는 놀이 미션",
      noMissions: "발송된 미션이 아직 없습니다.",
      minutes: "{count}분",
      done: "완료",
      changeTitle: "④ 지난달 대비 변화",
      sessions: "이번 달 {thisMonth}회 (지난달 {prevMonth}회)",
      score: "목표 점수 {diff}",
    },
    sign: {
      title: "③ [서식 11호] 부모 확인 전자서명",
      signed: "서명이 기록되었습니다.",
      button: "서명하기",
      signerLabel: "서명자 성명",
      signerPlaceholder: "보호자 성명을 입력하세요",
      padLabel: "전자서명 패드",
      padHint: "위 영역에 마우스 또는 손가락으로 서명해 주세요.",
      clear: "다시 쓰기",
      requiredError: "서명자 성명과 전자서명을 모두 입력해 주세요.",
      previewAlt: "전자서명 이미지",
      imageHash: "이미지 해시",
      contentHash: "문서 해시",
      version: "v{version}",
      errors: {
        permission: "서명 권한이 없습니다.",
        invalid_request: "잘못된 서명 요청입니다.",
        invalid_month: "대상 월 형식이 올바르지 않습니다.",
        invalid_name: "서명자 성명을 1~80자로 입력해 주세요.",
        empty: "전자서명 이미지가 비어 있습니다. 서명 패드에 다시 서명해 주세요.",
        invalid_format: "지원하지 않는 서명 형식입니다(PNG만 허용).",
        too_large: "서명 이미지 용량이 허용 한도(200KB)를 초과했습니다.",
        invalid_png: "유효한 PNG 서명 이미지가 아닙니다.",
        already_signed: "이미 서명이 완료되어 중복 등록할 수 없습니다.",
        saveFailed: "서명을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      },
    },
    matching: {
      title: "노쇼 회기 보강 추천",
      desc: "결석한 회기마다 같은 치료사의 빈 시간에 보강 후보 3개를 제안합니다. 확정은 기존 보강 일정 등록으로 진행됩니다.",
      noCandidate: "2주 안에 비어 있는 후보 시간이 없습니다. 일정을 직접 등록해 주세요.",
      useSlot: "이 시간으로 보강",
      mockNotice: "제약 기반 추천입니다. (AI 추천 · 규칙 · LLM 없음)",
    },
    growth: {
      title: "6개월 성장 리포트",
      desc: "첫 회기부터 6개월마다 회기 수·목표 점수 추이·변화 요약을 모아 보호자와 함께 봅니다. [서식 11-1호 · 제공(중간/종결) 보고서]로 인쇄할 수 있습니다.",
      open: "성장 리포트 화면 열기",
      dueTitle: "6개월 도래 아동",
      dueDesc: "6개월 주기가 D-30에 들어온 아동입니다. 초안을 만들면 원장 승인 후 발행할 수 있습니다.",
      noDue: "지금 작성이 필요한 6개월 도래 아동이 없습니다.",
      d30: "D-30 도래 ({date})",
      generate: "초안 생성",
      mockNotice: "규칙 기반 계산 결과입니다. (AI 초안 · mock · 유료 LLM 호출 없음)",
      sessionCount: "참여 회기",
      child: "아동",
      period: "기간",
      goalTrendTitle: "목표 점수 추이",
      noGoalData: "이 기간의 목표 점수 기록이 없습니다.",
      summaryTitle: "변화 요약",
      printTitle: "[서식 11-1호 · 제공(중간/종결) 보고서] 6개월 성장 리포트 인쇄",
      back: "리포트로 돌아가기",
      signatureCenter: "센터 (원장)",
      signatureGuardian: "보호자",
    },
  },
  settingsPage: {
    metaTitle: "설정",
    title: "설정",
    intro: "화면·웹 접근성 환경과 센터 운영 설정을 한곳에서 관리합니다.",
    accessibilityTitle: "화면·웹 접근성",
    accessibilityDesc: "모든 사용자가 기기 환경에 맞게 화면 확대·축소와 언어를 설정할 수 있습니다.",
    pinchZoomLabel: "핀치줌 확대/축소 허용",
    pinchZoomDesc: "두 손가락 핀치 제스처로 화면을 확대·축소할 수 있도록 허용합니다.",
    pinchZoomStatusOn: "허용 (웹 접근성)",
    pinchZoomStatusOff: "기본 차단",
    pinchZoomNotice:
      "기본값(OFF)에서는 일정·일지 터치 입력 중 의도치 않은 화면 확대를 방지합니다. 저시력·확대 보기가 필요한 경우 ON으로 켜면 즉시 반영됩니다.",
    pinchZoomSavedOn: "핀치줌 확대/축소를 허용했습니다. 지금부터 두 손가락 확대가 동작합니다.",
    pinchZoomSavedOff: "핀치줌 기본 차단을 적용했습니다.",
    languageLabel: "표시 언어",
    languageDesc: "상단 헤더와 동일한 언어를 여기서도 바로 변경할 수 있습니다.",
    operationsTitle: "센터 운영·관리 설정",
    operationsDesc: "권한에 맞는 센터 운영 정책과 요금·온보딩 화면으로 바로 이동합니다.",
    openLink: "관리 열기",
    servicesTitle: "사업·단가·등급",
    servicesDesc: "바우처·일반 사업 유형과 회기 단가, 급여 등급 기준을 관리합니다.",
    servicesStatus: "등록 {count}건",
    payrollTitle: "급여 정책",
    payrollDesc: "급여 방식, 배분율, 당일취소·일지 승인 기준을 적용일 버전으로 관리합니다.",
    payrollStatus: "v{version} · {mode}",
    billingTitle: "구독·요금제·보안문서",
    billingDesc: "현재 요금제 사용량과 플랜 변경, 보안 점검 문서 확인을 관리합니다.",
    billingStatus: "{plan} · {status}",
    billingDocsStatus: "보안문서 확인 {confirmed}/{total}",
    onboardingTitle: "2호 센터 셀프 온보딩",
    onboardingDesc: "추가 센터 개설과 14일 무료 체험을 셀프로 시작합니다.",
    onboardingStatus: "14일 무료 체험",
    municipalityTitle: "관할 지자체 자체 점검표 선택",
    municipalityDesc: "선택한 지자체 기준이 감사·지도점검 체크리스트, 패키지 생성, 인쇄/공유 화면 전체에 즉시 반영됩니다. 전환 시 동일 항목의 수동 확인 상태는 자동 이관됩니다.",
    municipalitySelectLabel: "관할 지자체 점검표",
    municipalitySave: "점검표 기준 저장",
    municipalitySaving: "저장 중…",
    municipalityYearBadge: "{year}년 기준",
    municipalityLawSourceLabel: "근거 법령",
    municipalityDualSignatureBadge: "매 회기 양측 서명 필수",
    municipalitySaved: "관할 지자체 자체 점검표를 {municipality} 기준으로 저장했습니다.",
    municipalitySavedMigrated: "기존 수동 판정 {count}건을 안전 이관했습니다.",
    municipalityErrorInvalid: "올바른 지자체 점검표 코드를 선택해 주세요.",
    municipalityErrorForbidden: "원장 또는 실장만 관할 지자체 점검표를 변경할 수 있습니다.",
    municipalityErrorGeneric: "관할 지자체 점검표를 저장하지 못했습니다. 다시 시도해 주세요.",
    municipalityOpenAudit: "지도점검·감사 화면 열기",
    payModes: {
      per_session: "회기당 단가제",
      revenue_share: "매출 배분제",
      hourly: "시급제",
      mixed: "혼합제",
    },
  },
};
