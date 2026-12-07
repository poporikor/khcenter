(function () {
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var header = document.getElementById("header");

  /* ---------- 다국어 도우미 ---------- */
  var I18N = window.KHC_I18N || null;

  function tr(key, fallback) {
    if (I18N) {
      var value = I18N.t(key);
      if (value) return value;
    }
    return fallback;
  }

  function currentPack() {
    return I18N && I18N.pack ? I18N.pack() : null;
  }

  function quizData(key) {
    var pack = currentPack();
    if (pack && pack.quiz && pack.quiz[key]) return pack.quiz[key];
    return QUIZZES[key] || null;
  }

  function onScrollHeader() {
    if (!header) return;
    if (window.scrollY > 12) header.classList.add("is-scrolled");
    else header.classList.remove("is-scrolled");
  }
  onScrollHeader();
  window.addEventListener("scroll", onScrollHeader, { passive: true });

  /* ---------- 좁은 화면 접이 메뉴 ---------- */
  var navToggle = document.querySelector(".nav-toggle");
  var siteNav = document.getElementById("site-nav");

  function setMenu(open) {
    if (!navToggle || !header) return;
    header.classList.toggle("is-menu-open", open);
    navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    navToggle.setAttribute("aria-label", open ? tr("menu.close", "메뉴 닫기") : tr("menu.open", "메뉴 열기"));
  }

  if (navToggle) {
    navToggle.addEventListener("click", function () {
      setMenu(!header.classList.contains("is-menu-open"));
    });
    if (siteNav) {
      siteNav.addEventListener("click", function (e) {
        if (e.target.closest("a")) setMenu(false);
      });
    }
    document.addEventListener("click", function (e) {
      if (!header.classList.contains("is-menu-open")) return;
      if (e.target.closest(".nav-toggle") || e.target.closest("#site-nav")) return;
      setMenu(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && header.classList.contains("is-menu-open")) {
        setMenu(false);
        navToggle.focus({ preventScroll: true });
      }
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 960) setMenu(false);
    });
  }

  /* ---------- 주소 복사 ---------- */
  var copyBtn = document.querySelector("[data-copy]");
  var copyStatus = document.getElementById("copy-status");
  var copyTimer = null;

  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }).catch(function () {
        return legacyCopy(text);
      });
    }
    return Promise.resolve(legacyCopy(text));
  }

  if (copyBtn) {
    copyBtn.addEventListener("click", function () {
      var text = copyBtn.getAttribute("data-copy") || "";
      var label = copyBtn.querySelector(".copy-label");
      copyText(text).then(function (ok) {
        if (ok) {
          copyBtn.classList.add("is-copied");
          if (label) label.textContent = tr("copy.done", "복사됨 ✓");
          if (copyStatus) copyStatus.textContent = tr("copy.ok", "주소가 복사되었습니다.");
        } else {
          if (copyStatus) copyStatus.textContent = tr("copy.fail", "복사가 되지 않았어요. 주소를 길게 눌러 직접 복사해 주세요.");
        }
        window.clearTimeout(copyTimer);
        copyTimer = window.setTimeout(function () {
          copyBtn.classList.remove("is-copied");
          if (label) label.textContent = tr("visit.copyLabel", "주소 복사");
          if (copyStatus) copyStatus.textContent = "";
        }, 2200);
      });
    });
  }

  /* ---------- 바우처 대상 확인 퀴즈 ---------- */
  var QUIZZES = {
    rehab: {
      name: "발달재활서비스",
      org: "보건복지부 · 만 18세 미만 장애아동",
      questions: [
        {
          label: "연령",
          q: "아이가 만 18세 미만인가요?",
          hint: "재학 중이라면 만 20세가 되는 달까지 이용할 수 있습니다."
        },
        {
          label: "장애 등록 또는 의뢰서",
          q: "시각·청각·언어·지적·자폐성·뇌병변 중 하나로 장애 등록이 되어 있나요?",
          hint: "장애 등록 전이라도 만 9세 미만이면 전문의 의뢰서와 검사자료로 신청할 수 있습니다."
        },
        {
          label: "소득 기준",
          q: "우리 가구 소득이 기준 중위소득 180% 이하인가요?",
          hint: "건강보험료로 확인합니다. 2026년 4인 가구 직장가입자 기준 월 43만 2,308원 이하면 해당됩니다."
        }
      ],
      highLede: "세 조건이 모두 맞으면 발달재활서비스 대상 가능성이 높습니다. 월 18~26만 원 바우처에 본인부담은 0~8만 원입니다.",
      next: [
        "주민센터(행정복지센터)에서 신청 — 신분증, 건강보험료 납부확인서, (만 9세 미만) 의뢰서·검사자료",
        "센터에 먼저 전화하시면 검사 일정과 필요 서류를 함께 정리해 드립니다. 064-756-1010"
      ]
    },
    infant: {
      name: "영유아발달지원서비스",
      org: "제주 지역사회서비스 · 만 0~6세",
      questions: [
        {
          label: "연령",
          q: "아이가 만 0~6세인가요?",
          hint: "출생연도 기준으로 만 0세부터 만 6세까지 신청할 수 있습니다."
        },
        {
          label: "발달 평가 근거",
          q: "영유아 건강검진 발달평가에서 ‘추후 검사 필요’를 받았거나, 발달검사 결과 지연·경계이거나, 의사 소견이 있나요?",
          hint: "건강검진 결과통보서, 기관장 추천서와 검사결과지, 의사 진단서·소견서 중 하나가 있으면 됩니다."
        },
        {
          label: "소득 기준",
          q: "기준 중위소득 160% 이하인가요?",
          hint: "제주 지역 기준이며, 건강보험료로 확인합니다."
        }
      ],
      highLede: "세 조건이 모두 맞으면 영유아발달지원서비스 대상 가능성이 높습니다. 월 24만 원 기준 서비스 중 16.8~21.6만 원을 지원받고, 본인부담은 월 2.4~7.2만 원입니다.",
      next: [
        "동 주민센터에서 신청 — 건강검진 결과통보서, 또는 추천서·검사결과지, 또는 의사 소견서",
        "센터 상담에서 발달검사와 수업 방향을 함께 정리해 드립니다. 064-756-1010"
      ]
    },
    edu: {
      name: "교육청 재활치료지원",
      org: "제주특별자치도교육청 · 특수교육대상자",
      questions: [
        {
          label: "특수교육대상자 여부",
          q: "도내 유치원·초·중·고 또는 특수학교에 재학 중인 특수교육대상자(또는 장애 영아)인가요?",
          hint: "특수교육대상자로 선정되어 있어야 신청할 수 있습니다."
        },
        {
          label: "학교를 통한 신청",
          q: "담임·특수교사와 상의해 학교를 통해 신청할 수 있나요?",
          hint: "보호자가 신청서를 작성해 학교에 제출하면, 학교가 교육(지원)청으로 보냅니다."
        },
        {
          label: "다른 치료지원과 중복 여부",
          q: "병·의원 치료지원, 순회·내방 치료지원과 겹치지 않게 한 가지만 선택해도 괜찮나요?",
          hint: "세 가지 지원 중 한 가지만 받을 수 있습니다."
        }
      ],
      highLede: "세 조건이 모두 맞으면 교육청 재활치료지원 대상 가능성이 높습니다. 월 최대 16만 원까지 지원되고, 16만 원을 넘는 치료비만 본인부담입니다.",
      next: [
        "보호자가 신청서를 작성해 학교에 제출 → 학교에서 교육(지원)청으로 공문 제출",
        "제주희망나눔카드 발급 후 센터에서 결제 — 월 20만 원 수업이면 본인부담은 4만 원입니다."
      ]
    },
    psych: {
      name: "아동·청소년 심리지원서비스",
      org: "제주 지역사회서비스 · 만 3~18세",
      questions: [
        {
          label: "연령",
          q: "아이가 만 3세~18세인가요?",
          hint: "출생연도 기준입니다. 고등학교 재학 중이면 만 19세까지 인정되는 경우가 있습니다."
        },
        {
          label: "정서·행동 어려움",
          q: "불안·우울, 주의집중, 또래관계, 반항·행동 등 정서·행동의 어려움이 있나요?",
          hint: "문제행동 위험군으로 확인되면 신청할 수 있습니다."
        },
        {
          label: "확인 서류",
          q: "의사 진단서·소견서, 전문가(임상심리사·전문상담교사·언어재활사 1급) 소견서와 검사결과지, 학교·기관 추천서 중 하나를 준비할 수 있나요?",
          hint: "센터에서 검사 후 소견서를 준비하는 방법도 있습니다."
        }
      ],
      highLede: "세 조건이 모두 맞으면 아동·청소년 심리지원서비스 대상 가능성이 높습니다. 소득 기준이 없고, 월 12.6~16.2만 원을 지원받아 본인부담은 월 1.8~5.4만 원입니다(소득 160% 초과 시 14.4만 원).",
      next: [
        "동 주민센터에서 신청 — 신분증, 건강보험료 납부확인서, 진단서·소견서·추천서 중 하나와 검사결과지",
        "선정되면 12개월 이용, 1회 재신청할 수 있습니다. 센터 상담 064-756-1010"
      ]
    },
    dyslexia: {
      name: "난독·난산 치료비 지원",
      org: "제주특별자치도교육청 · 초1~중3",
      questions: [
        {
          label: "학년",
          q: "초등학교 1학년 ~ 중학교 3학년 재학생인가요?",
          hint: "제주도내 학교에 다니고 있어야 합니다."
        },
        {
          label: "읽기·쓰기 어려움",
          q: "읽기·쓰기(또는 셈하기)에 뚜렷한 어려움이 있나요?",
          hint: "비슷한 글자를 혼동하거나 받침을 자주 빠뜨리는 경우도 포함됩니다."
        },
        {
          label: "검사 결과·의견서",
          q: "1년 이내 검사결과서(언어·지능·읽기쓰기평가) 또는 의사 진단서와, 담임교사 의견서를 준비할 수 있나요?",
          hint: "센터에서 검사를 받아 결과서를 준비할 수 있습니다."
        }
      ],
      highLede: "세 조건이 모두 맞으면 난독·난산 치료비 지원 대상 가능성이 높습니다. 검사비 포함 연 최대 150만 원까지 지원되어, 한도 안에서는 본인부담이 없습니다.",
      next: [
        "담임교사 의견서와 검사결과서를 준비해 학교에 신청 → 학교에서 교육청 초등교육과로 제출",
        "학습종합클리닉 학습바우처, 발달재활서비스(언어)와는 중복 지원이 되지 않습니다.",
        "센터에서 난독검사와 수업을 함께 진행합니다. 064-756-1010"
      ]
    }
  };

  var modal = document.getElementById("quiz-modal");
  var quizBody = document.getElementById("quiz-body");
  var dialog = modal ? modal.querySelector(".quiz-dialog") : null;
  var currentKey = null;
  var answers = [];
  var lastFocus = null;

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  /* display:none 이거나 hidden 인 요소는 Tab 순서에서 뺀다 */
  function visibleFocusables(container) {
    var nodes = container.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    return Array.prototype.filter.call(nodes, function (el) {
      if (el.disabled || el.hidden) return false;
      if (el.getAttribute("aria-hidden") === "true") return false;
      return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    });
  }

  function focusDialogTitle() {
    var title = quizBody ? quizBody.querySelector(".quiz-title") : null;
    if (title) title.focus({ preventScroll: true });
  }

  function renderQuestion() {
    var quiz = quizData(currentKey);
    if (!quiz) return;
    var i = answers.length;
    var item = quiz.questions[i];
    var pct = Math.round(((i + 1) / quiz.questions.length) * 100);
    quizBody.innerHTML =
      '<p class="quiz-org">' + esc(quiz.org) + "</p>" +
      '<h3 class="quiz-title" id="quiz-title" tabindex="-1">' + esc(quiz.name) + " " + esc(tr("quiz.titleSuffix", "대상 확인")) + "</h3>" +
      '<div class="quiz-progress">' +
        '<span class="quiz-track"><i style="width:' + pct + '%"></i></span>' +
        "<span>" + (i + 1) + " / " + quiz.questions.length + "</span>" +
      "</div>" +
      '<p class="quiz-q">' + esc(item.q) + "</p>" +
      '<p class="quiz-hint">' + esc(item.hint) + "</p>" +
      '<div class="quiz-options">' +
        '<button type="button" data-answer="yes">' + esc(tr("quiz.yes", "예")) + "</button>" +
        '<button type="button" data-answer="no">' + esc(tr("quiz.no", "아니오")) + "</button>" +
        '<button type="button" data-answer="unknown">' + esc(tr("quiz.unknown", "잘 모르겠어요")) + "</button>" +
      "</div>" +
      '<div class="quiz-nav">' +
        '<button type="button" data-quiz-back' + (i === 0 ? " hidden" : "") + ">" + esc(tr("quiz.back", "이전 질문")) + "</button>" +
        "<span>" + esc(tr("quiz.time", "2~3문항 · 약 30초")) + "</span>" +
      "</div>";
    var first = quizBody.querySelector('[data-answer="yes"]');
    if (first) first.focus({ preventScroll: true });
  }

  function renderResult() {
    var quiz = quizData(currentKey);
    if (!quiz) return;
    var allYes = answers.every(function (a) { return a === "yes"; });
    var checks = "";
    quiz.questions.forEach(function (q, idx) {
      var a = answers[idx];
      if (a === "yes") return;
      var reason = a === "no"
        ? tr("quiz.reasonNo", "이번 조건에는 해당하지 않아요.")
        : tr("quiz.reasonUnknown", "확인되지 않았어요. 상담 때 함께 확인해 드립니다.");
      checks += "<li><strong>" + esc(q.label) + "</strong> — " + esc(reason) + "</li>";
    });

    var next = quiz.next.map(function (t, n) {
      return "<li><b>" + (n + 1) + "</b><span>" + esc(t) + "</span></li>";
    }).join("");

    quizBody.innerHTML =
      '<div class="quiz-result ' + (allYes ? "is-high" : "is-partial") + '">' +
        '<span class="quiz-badge">' + esc(allYes ? tr("quiz.badgeHigh", "대상 가능성이 높아요") : tr("quiz.badgePartial", "일부 조건 확인이 필요해요")) + "</span>" +
        '<h3 class="quiz-title" id="quiz-title" tabindex="-1">' + esc(quiz.name) + "</h3>" +
        '<p class="quiz-result-lede">' +
          (allYes ? esc(quiz.highLede) : esc(tr("quiz.partialLede", "답변 중 확인이 필요한 항목이 있어요. 아래 내용을 보시고, 주민센터나 센터 상담에서 마저 확인해 보세요."))) +
        "</p>" +
        (checks ? '<ul class="quiz-checks">' + checks + "</ul>" : "") +
        '<p class="quiz-next-label">' + esc(tr("quiz.nextLabel", "다음 단계")) + "</p>" +
        '<ol class="quiz-next">' + next + "</ol>" +
        '<div class="quiz-actions">' +
          '<a class="btn btn-primary" href="tel:0647561010">' + esc(tr("quiz.cta", "064-756-1010 상담")) + "</a>" +
          '<button class="btn btn-ghost" type="button" data-quiz-restart>' + esc(tr("quiz.restart", "다시 확인")) + "</button>" +
        "</div>" +
        '<p class="quiz-fine">' + esc(tr("quiz.fine", "이 결과는 간단한 확인용입니다. 실제 대상 여부와 지원 금액은 주민센터·교육청 심사와 소득 구간에 따라 정해집니다.")) + "</p>" +
      "</div>";

    var restart = quizBody.querySelector("[data-quiz-restart]");
    if (restart) restart.focus({ preventScroll: true });
  }

  function openQuiz(key, trigger) {
    if (!modal || !quizData(key)) return;
    currentKey = key;
    answers = [];
    lastFocus = trigger || document.activeElement;
    modal.hidden = false;
    document.body.classList.add("is-locked");
    quizBody.scrollTop = 0;
    renderQuestion();
    focusDialogTitle();
  }

  function closeQuiz() {
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove("is-locked");
    currentKey = null;
    answers = [];
    if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus({ preventScroll: true });
  }

  if (modal) {
    document.addEventListener("click", function (e) {
      var trigger = e.target.closest("[data-quiz]");
      if (trigger) {
        openQuiz(trigger.getAttribute("data-quiz"), trigger);
        return;
      }
      if (e.target.closest("[data-quiz-close]")) {
        closeQuiz();
        return;
      }
      var ans = e.target.closest("[data-answer]");
      if (ans && currentKey) {
        answers.push(ans.getAttribute("data-answer"));
        if (answers.length >= quizData(currentKey).questions.length) renderResult();
        else renderQuestion();
        return;
      }
      if (e.target.closest("[data-quiz-back]") && currentKey) {
        answers.pop();
        renderQuestion();
        return;
      }
      if (e.target.closest("[data-quiz-restart]") && currentKey) {
        answers = [];
        renderQuestion();
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !modal.hidden) closeQuiz();
      if (e.key !== "Tab" || modal.hidden || !dialog) return;
      var focusables = visibleFocusables(dialog);
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      var active = document.activeElement;
      var inside = dialog.contains(active);
      if (e.shiftKey) {
        if (active === first || !inside) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !inside) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  /* ---------- 스크롤 등장 효과 ---------- */
  if (reduced) return;

  var revealEls = document.querySelectorAll("[data-reveal]");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-in");
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.08 });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add("is-in"); });
  }

  var layers = Array.prototype.slice.call(document.querySelectorAll("[data-parallax]"));
  var ticking = false;

  function updateParallax() {
    var y = window.scrollY;
    layers.forEach(function (el) {
      var speed = parseFloat(el.getAttribute("data-parallax")) || 0;
      el.style.transform = "translate3d(0, " + (y * speed).toFixed(2) + "px, 0)";
    });
    ticking = false;
  }

  window.addEventListener("scroll", function () {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(updateParallax);
    }
  }, { passive: true });
  updateParallax();
})();
