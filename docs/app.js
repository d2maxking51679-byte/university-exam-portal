const state = {
  data: null,
  nav: { faculty: null, department: null, course: null, lecture: null },
  mode: null,
  questions: [],
  current: 0,
  answers: {},
  marked: new Set(),
  timeLeft: 0,
  totalTime: 0,
  timer: null,
  active: false,
  finished: false,
  wrongAnswers: []
};

const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
}[character]));

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("quiz-portal", 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("progress")) database.createObjectStore("progress");
      if (!database.objectStoreNames.contains("data")) database.createObjectStore("data");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function dbGet(storeName, key) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readonly");
    const request = transaction.objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function dbSet(storeName, key, value) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).put(value, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

function toast(message) {
  $("toast").textContent = message;
  $("toast").hidden = false;
  clearTimeout(toast.timeout);
  toast.timeout = setTimeout(() => $("toast").hidden = true, 2400);
}

function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

async function loadData() {
  let cached = await dbGet("data", "courses");
  try {
    let live;
    let response = await fetch("/api/courses", { cache: "no-store" });
    if (response.ok) live = await response.json();
    else {
      response = await fetch("./data/courses.json", { cache: "no-store" });
      if (!response.ok) throw new Error("تعذر تحميل بيانات البوابة");
      live = await response.json();
    }
    try {
      const configResponse = await fetch("./portal-config.json", { cache: "no-store" });
      if (configResponse.ok) {
        const config = await configResponse.json();
        if (config.firebaseDatabase) {
          const database = config.firebaseDatabase.replace(/\/+$/, "");
          const latestResponse = await fetch(database + "/portal/latest.json", { cache: "no-store" });
          if (latestResponse.ok) {
            const published = await latestResponse.json();
            if (published && published.faculties) Object.assign(live, published);
          }
          const facultyIds = live.faculties.map((faculty) => faculty.id).filter(Boolean);
          for (const facultyId of facultyIds) {
            const snapshotResponse = await fetch(database + "/faculties/" + encodeURIComponent(facultyId) + "/latest.json", { cache: "no-store" });
            if (!snapshotResponse.ok) continue;
            const snapshot = await snapshotResponse.json();
            if (!snapshot || !snapshot.faculty) continue;
            const index = live.faculties.findIndex((faculty) => faculty.id === facultyId);
            if (index >= 0) live.faculties[index] = snapshot.faculty;
          }
        }
      }
    } catch (error) {
      // Offline or unavailable cloud: keep the packaged and cached data.
    }
    await dbSet("data", "courses", live);
    if (!cached || cached.generatedAt !== live.generatedAt) {
      toast("تم تحديث بيانات البوابة");
      $("updateView").hidden = false;
    }
    cached = live;
  } catch (error) {
    if (!cached) throw error;
  }
  state.data = cached;
  document.title = state.data.name || "بوابة الاختبارات";
  $("portalName").textContent = state.data.name || "بوابة الاختبارات";
  $("portalUniversity").textContent = state.data.university || "";
  if (state.data.notice) {
    $("notice").textContent = state.data.notice;
    $("notice").hidden = false;
  }
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function requirePortalPassword() {
  const response = await fetch("./portal-config.json", { cache: "no-store" });
  if (!response.ok) throw new Error("تعذر تحميل إعدادات الدخول");
  const config = await response.json();
  const saved = sessionStorage.getItem("portal-unlocked") === "1";
  if (saved) {
    $("loginView").hidden = true;
    return;
  }
  $("loginView").hidden = false;
  const login = async () => {
    const hash = await sha256($("portalPassword").value);
    if (hash !== config.portalPasswordHash) {
      $("loginError").hidden = false;
      return;
    }
    sessionStorage.setItem("portal-unlocked", "1");
    $("loginView").hidden = true;
  };
  $("loginButton").onclick = login;
  $("portalPassword").onkeydown = (event) => {
    if (event.key === "Enter") login();
  };
  await new Promise((resolve) => {
    const check = setInterval(() => {
      if ($("loginView").hidden) {
        clearInterval(check);
        resolve();
      }
    }, 100);
  });
}

function showOnly(viewId) {
  ["homeView", "courseView", "quizView"].forEach((id) => $(id).hidden = id !== viewId);
  ["modeView", "resultView", "reviewView"].forEach((id) => $(id).hidden = true);
}

function renderBreadcrumb() {
  const { faculty, department, course } = state.nav;
  const parts = [];
  if (faculty !== null) parts.push(["الكليات", () => navigate(null, null, null)]);
  if (faculty !== null) parts.push([state.data.faculties[faculty].name, () => navigate(faculty, null, null)]);
  if (department !== null) parts.push([state.data.faculties[faculty].departments[department].name, () => navigate(faculty, department, null)]);
  if (course !== null) parts.push([state.data.faculties[faculty].departments[department].subjects[course].name, null]);
  $("breadcrumb").hidden = parts.length === 0;
  $("breadcrumb").innerHTML = parts.map(([label, action], index) =>
    action
      ? `<button type="button" data-breadcrumb="${index}">${escapeHtml(label)}</button>`
      : `<span>${escapeHtml(label)}</span>`
  ).join("<span>›</span>");
  $("breadcrumb").querySelectorAll("[data-breadcrumb]").forEach((button) => {
    const index = Number(button.dataset.breadcrumb);
    button.onclick = parts[index][1];
  });
}

function navigate(faculty, department, course) {
  clearInterval(state.timer);
  state.active = false;
  state.nav = { faculty, department, course, lecture: null };
  if (faculty === null) {
    showOnly("homeView");
    renderBreadcrumb();
    renderFaculties();
  } else if (department === null) {
    showOnly("homeView");
    renderBreadcrumb();
    renderDepartments(faculty);
  } else if (course === null) {
    showOnly("homeView");
    renderBreadcrumb();
    renderSubjects(faculty, department);
  }
}

function renderFaculties() {
  const grid = $("facilityGrid");
  grid.innerHTML = state.data.faculties.map((faculty, index) => `
    <article class="facility-card" data-faculty="${index}" tabindex="0">
      <div class="emoji">${escapeHtml(faculty.icon || "🎓")}</div>
      <h3>${escapeHtml(faculty.name)}</h3>
      <p>${faculty.departments.length} أقسام</p>
    </article>
  `).join("");
  grid.querySelectorAll("[data-faculty]").forEach((card) => {
    card.onclick = () => navigate(Number(card.dataset.faculty), null, null);
    card.onkeydown = (event) => {
      if (event.key === "Enter") card.onclick();
    };
  });
}

function renderDepartments(facultyIndex) {
  const faculty = state.data.faculties[facultyIndex];
  const grid = $("facilityGrid");
  grid.innerHTML = faculty.departments.map((department, index) => `
    <article class="department-card" data-department="${index}" tabindex="0">
      <div class="emoji">${escapeHtml(department.icon || "📘")}</div>
      <h3>${escapeHtml(department.name)}</h3>
      <p>${department.subjects.length} مقررات</p>
    </article>
  `).join("");
  grid.querySelectorAll("[data-department]").forEach((card) => {
    card.onclick = () => navigate(facultyIndex, Number(card.dataset.department), null);
  });
}

function renderSubjects(facultyIndex, departmentIndex) {
  const department = state.data.faculties[facultyIndex].departments[departmentIndex];
  showOnly("courseView");
  $("courseHeader").innerHTML = `<h2>${escapeHtml(department.name)}</h2><p>${department.subjects.length} مقررات دراسية</p>`;
  $("lectureGrid").innerHTML = department.subjects.map((subject, index) => `
    <article class="subject-card" data-course="${index}" tabindex="0">
      <div>
        <h3>${escapeHtml(subject.icon || "📚")} ${escapeHtml(subject.name)}</h3>
        <div class="subject-meta">
          <span>${subject.lectures.length} محاضرات</span>
          <span>${subject.lectures.reduce((sum, lecture) => sum + lecture.questions.length, 0)} سؤال</span>
          ${subject.exam ? `<span>موعد الاختبار: ${escapeHtml(subject.exam)}</span>` : ""}
        </div>
      </div>
      <button class="primary" type="button">عرض المحاضرات</button>
    </article>
  `).join("");
  $("lectureGrid").querySelectorAll("[data-course]").forEach((card) => {
    card.onclick = () => openCourse(Number(card.dataset.course));
  });
}

async function openCourse(courseIndex) {
  const { faculty, department } = state.nav;
  state.nav.course = courseIndex;
  const subject = state.data.faculties[faculty].departments[department].subjects[courseIndex];
  renderBreadcrumb();
  $("courseHeader").innerHTML = `<h2>${escapeHtml(subject.name)}</h2><p>اختر المحاضرة أو ابدأ اختبارًا شاملًا للمقرر</p>`;
  let lectureHtml = subject.lectures.map((lecture, index) => `
    <article class="subject-card" data-lecture="${index}" tabindex="0">
      <div>
        <h3>${escapeHtml(lecture.title)}</h3>
        <div class="subject-meta">
          <span>${lecture.questions.length} سؤال</span>
          <span>${lecture.minutes || lecture.questions.length} دقيقة</span>
        </div>
      </div>
      <button class="primary" type="button">ابدأ المحاضرة</button>
    </article>
  `).join("");
  const wrongNotebook = await dbGet("progress", "wrong-notebook").catch(() => []) || [];
  const flagged = await dbGet("progress", "flagged-notebook").catch(() => []) || [];
  lectureHtml += `
    <article class="subject-card" id="smartLecture" tabindex="0">
      <div><h3>اختبار ذكي</h3><div class="subject-meta"><span>يركز على الأخطاء والأسئلة غير المجرّبة</span></div></div>
      <button class="primary" type="button">ابدأ الاختبار الذكي</button>
    </article>
    <article class="subject-card" id="wrongLecture" tabindex="0">
      <div><h3>دفتر الأخطاء</h3><div class="subject-meta"><span>${wrongNotebook.length} سؤال محفوظ</span></div></div>
      <button class="primary" type="button">راجع الأخطاء</button>
    </article>
    <article class="subject-card" id="flaggedLecture" tabindex="0">
      <div><h3>الأسئلة المعلّمة</h3><div class="subject-meta"><span>${flagged.length} سؤال معلم</span></div></div>
      <button class="primary" type="button">اختبر الأسئلة المعلّمة</button>
    </article>
    <article class="subject-card" id="mixedLecture" tabindex="0">
      <div><h3>اختبار شامل للمقرر</h3><div class="subject-meta"><span>كل المحاضرات</span></div></div>
      <button class="primary" type="button">ابدأ الاختبار الشامل</button>
    </article>`;
  $("lectureGrid").innerHTML = lectureHtml;
  $("lectureGrid").querySelectorAll("[data-lecture]").forEach((card) => {
    card.onclick = () => openLecture(Number(card.dataset.lecture));
  });
  $("mixedLecture").onclick = () => openLecture(null);
  $("smartLecture").onclick = () => openCustomLecture("اختبار ذكي", smartQuestions(subject));
  $("wrongLecture").onclick = () => openCustomLecture("دفتر الأخطاء", wrongNotebook);
  $("flaggedLecture").onclick = () => openCustomLecture(
    "الأسئلة المعلّمة",
    flagged.map((id) => findQuestionById(subject, id)).filter(Boolean)
  );
}

function allQuestions(subject) {
  return subject.lectures.flatMap((lecture) => lecture.questions);
}

function findQuestionById(subject, id) {
  return allQuestions(subject).find((question) => question.id === id);
}

function smartQuestions(subject) {
  return shuffle(allQuestions(subject)).slice(0, Math.min(20, allQuestions(subject).length));
}

function openCustomLecture(title, questions) {
  if (!questions.length) {
    toast("لا توجد أسئلة في هذه القائمة");
    return;
  }
  state.nav.lecture = null;
  $("modeTitle").textContent = title;
  $("modeSubtitle").textContent = `${questions.length} سؤال متاح`;
  $("modeView").dataset.questions = JSON.stringify(questions);
  $("modeView").hidden = false;
}

function openLecture(lectureIndex) {
  const { faculty, department, course } = state.nav;
  const subject = state.data.faculties[faculty].departments[department].subjects[course];
  const lectures = lectureIndex === null ? subject.lectures : [subject.lectures[lectureIndex]];
  const questions = lectures.flatMap((lecture) => lecture.questions);
  if (!questions.length) {
    toast("لا توجد أسئلة في هذا المقرر");
    return;
  }
  state.nav.lecture = lectureIndex;
  $("modeTitle").textContent = lectureIndex === null ? "اختبار شامل للمقرر" : subject.lectures[lectureIndex].title;
  $("modeSubtitle").textContent = `${questions.length} سؤال متاح`;
  $("modeView").dataset.questions = JSON.stringify(questions);
  $("modeView").hidden = false;
}

function launchQuiz(mode) {
  const questions = JSON.parse($("modeView").dataset.questions);
  state.mode = mode;
  state.questions = shuffle(questions).map((question) => {
    const order = shuffle(question.options.map((_, index) => index));
    return { ...question, options: order.map((index) => question.options[index]), correct: order.indexOf(question.correct) };
  });
  state.current = 0;
  state.answers = {};
  state.marked = new Set();
  state.finished = false;
  state.active = true;
  state.wrongAnswers = [];
  state.totalTime = mode === "test"
    ? (state.nav.lecture === null
      ? state.questions.length
      : (state.data.faculties[state.nav.faculty].departments[state.nav.department].subjects[state.nav.course].lectures[state.nav.lecture].minutes || state.questions.length)) * 60
    : 999999;
  state.timeLeft = state.totalTime;
  $("modeView").hidden = true;
  showOnly("quizView");
  renderQuestionMap();
  loadQuestion();
  clearInterval(state.timer);
  if (mode === "test") {
    $("timerBadge").hidden = false;
    state.timer = setInterval(() => {
      state.timeLeft--;
      updateTimer();
      if (state.timeLeft <= 0) finishQuiz();
    }, 1000);
  } else {
    $("timerBadge").hidden = true;
  }
  updateTimer();
}

function updateTimer() {
  const minutes = Math.floor(Math.max(0, state.timeLeft) / 60);
  const seconds = Math.max(0, state.timeLeft) % 60;
  $("timerBadge").textContent = `⏱ ${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function renderQuestionMap() {
  $("questionMap").innerHTML = state.questions.map((_, index) => `
    <button class="question-box${index === state.current ? " current" : ""}${state.answers[index] !== undefined ? " answered" : ""}${state.marked.has(index) ? " marked" : ""}" type="button" data-index="${index}">
      ${index + 1}
    </button>
  `).join("");
  $("questionMap").querySelectorAll("[data-index]").forEach((button) => {
    button.onclick = () => {
      state.current = Number(button.dataset.index);
      loadQuestion();
    };
  });
}

function loadQuestion() {
  const question = state.questions[state.current];
  const answer = state.answers[state.current];
  $("questionCounter").textContent = `سؤال ${state.current + 1} / ${state.questions.length}`;
  $("answeredCounter").textContent = `مجاب: ${Object.keys(state.answers).length}`;
  $("progressBar").style.width = `${Object.keys(state.answers).length / state.questions.length * 100}%`;
  $("questionText").textContent = question.question;
  $("options").innerHTML = question.options.map((option, index) => {
    let classes = "option";
    if (answer !== undefined && state.mode === "practice") {
      if (index === question.correct) classes += " correct";
      if (index === answer && index !== question.correct) classes += " wrong";
    } else if (answer === index) {
      classes += " selected";
    }
    return `<button class="${classes}" type="button" data-option="${index}">
      <span class="option-letter">${String.fromCharCode(65 + index)}</span>
      <span>${escapeHtml(option)}</span>
    </button>`;
  }).join("");
  $("options").querySelectorAll("[data-option]").forEach((button) => {
    button.onclick = () => selectOption(Number(button.dataset.option));
  });
  const explanationVisible = state.mode === "practice" && answer !== undefined;
  $("explanation").hidden = !explanationVisible;
  if (explanationVisible) {
    $("explanation").innerHTML = `<strong>التفسير:</strong> ${escapeHtml(question.explanation || "الإجابة الصحيحة: " + question.options[question.correct])}${question.reference ? `<br><strong>المرجع:</strong> ${escapeHtml(question.reference)}` : ""}`;
  }
  $("previousButton").hidden = state.current === 0;
  $("nextButton").hidden = state.current === state.questions.length - 1;
  $("finishButton").hidden = state.current !== state.questions.length - 1;
  renderQuestionMap();
}

function selectOption(index) {
  if (state.finished) return;
  if (state.mode === "practice" && state.answers[state.current] !== undefined) return;
  state.answers[state.current] = index;
  const question = state.questions[state.current];
  if (index !== question.correct) {
    dbGet("progress", "wrong-notebook").then((saved) => {
      const notebook = Array.isArray(saved) ? saved : [];
      if (!notebook.some((item) => item.id === question.id)) {
        dbSet("progress", "wrong-notebook", [...notebook, question]).catch(() => {});
      }
    }).catch(() => {});
  }
  loadQuestion();
  saveProgress();
}

function saveProgress() {
  dbSet("progress", "current-session", {
    questions: state.questions,
    answers: state.answers,
    current: state.current,
    marked: [...state.marked],
    mode: state.mode,
    timeLeft: state.timeLeft,
    savedAt: Date.now()
  }).catch(() => {});
}

function finishQuiz() {
  if (state.finished) return;
  state.finished = true;
  state.active = false;
  clearInterval(state.timer);
  const total = state.questions.length;
  let correct = 0;
  state.wrongAnswers = [];
  state.questions.forEach((question, index) => {
    const answer = state.answers[index];
    if (answer === question.correct) correct++;
    else if (answer !== undefined) state.wrongAnswers.push(index);
  });
  const answered = Object.keys(state.answers).length;
  const percent = Math.round(correct / total * 100);
  $("resultPercent").textContent = `${percent}%`;
  $("resultCircle").style.setProperty("--score", `${percent}%`);
  $("correctCount").textContent = `${correct} / ${total}`;
  $("wrongCount").textContent = answered - correct;
  $("emptyCount").textContent = total - answered;
  $("timeSpent").textContent = `${Math.floor((state.totalTime - state.timeLeft) / 60)}د ${Math.max(0, (state.totalTime - state.timeLeft) % 60)}ث`;
  $("resultMessage").textContent = percent >= 90 ? "أداء ممتاز" : percent >= 60 ? "نتيجة جيدة، تحتاج مراجعة بسيطة" : "تحتاج إلى مراجعة مكثفة";
  $("retryWrongButton").hidden = state.wrongAnswers.length === 0;
  $("resultView").hidden = false;
  dbSet("progress", "last-result", { percent, correct, total, answered, finishedAt: Date.now() }).catch(() => {});
  dbSet("progress", "current-session", null).catch(() => {});
}

function showReview() {
  $("resultView").hidden = true;
  $("reviewView").hidden = false;
  $("reviewList").innerHTML = state.questions.map((question, index) => {
    const answer = state.answers[index];
    const status = answer === undefined ? "empty" : answer === question.correct ? "right" : "wrong";
    const label = status === "empty" ? "بدون إجابة" : status === "right" ? "إجابة صحيحة" : "إجابة خاطئة";
    return `<article class="review-item ${status}">
      <span>${label}</span>
      <h3>${escapeHtml(question.question)}</h3>
      ${question.options.map((option, optionIndex) => {
        let classes = "option";
        if (optionIndex === question.correct) classes += " correct";
        if (optionIndex === answer && answer !== question.correct) classes += " wrong";
        return `<div class="${classes}"><span class="option-letter">${String.fromCharCode(65 + optionIndex)}</span><span>${escapeHtml(option)}</span></div>`;
      }).join("")}
      ${question.explanation ? `<div class="explanation"><strong>التفسير:</strong> ${escapeHtml(question.explanation)}</div>` : ""}
    </article>`;
  }).join("");
}

function retryWrong() {
  if (!state.wrongAnswers.length) return;
  const questions = state.wrongAnswers.map((index) => state.questions[index]);
  state.mode = "practice";
  state.questions = questions;
  state.current = 0;
  state.answers = {};
  state.marked = new Set();
  state.finished = false;
  state.active = true;
  state.totalTime = 999999;
  state.timeLeft = state.totalTime;
  $("resultView").hidden = true;
  showOnly("quizView");
  $("timerBadge").hidden = true;
  renderQuestionMap();
  loadQuestion();
}

$("themeButton").onclick = () => {
  document.body.classList.toggle("dark");
  localStorage.setItem("theme", document.body.classList.contains("dark") ? "dark" : "light");
};
$("previousButton").onclick = () => {
  if (state.current > 0) {
    state.current--;
    loadQuestion();
  }
};
$("nextButton").onclick = () => {
  if (state.current < state.questions.length - 1) {
    state.current++;
    loadQuestion();
  }
};
$("markButton").onclick = () => {
  if (state.marked.has(state.current)) state.marked.delete(state.current);
  else state.marked.add(state.current);
  dbSet("progress", "flagged-notebook", [...state.marked].map((index) => state.questions[index].id)).catch(() => {});
  loadQuestion();
  saveProgress();
};
$("finishButton").onclick = () => {
  const unanswered = state.questions.length - Object.keys(state.answers).length;
  if (unanswered && !confirm(`باقي ${unanswered} سؤال بلا إجابة. هل تريد إنهاء الاختبار؟`)) return;
  finishQuiz();
};
$("practiceButton").onclick = () => launchQuiz("practice");
$("testButton").onclick = () => launchQuiz("test");
$("closeModeButton").onclick = () => $("modeView").hidden = true;
$("reviewButton").onclick = showReview;
$("closeReviewButton").onclick = () => {
  $("reviewView").hidden = true;
  $("resultView").hidden = false;
};
$("restartButton").onclick = () => {
  $("resultView").hidden = true;
  openLecture(state.nav.lecture);
};
$("retryWrongButton").onclick = retryWrong;
$("resultHomeButton").onclick = () => navigate(state.nav.faculty, state.nav.department, null);
$("reloadUpdateButton").onclick = () => location.reload();

document.addEventListener("keydown", (event) => {
  if (!$("quizView").hidden) {
    if (/^[1-4]$/.test(event.key)) selectOption(Number(event.key) - 1);
    if (event.key === "ArrowLeft" && state.current < state.questions.length - 1) {
      state.current++;
      loadQuestion();
    }
    if (event.key === "ArrowRight" && state.current > 0) {
      state.current--;
      loadQuestion();
    }
  }
});

let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredPrompt = event;
  $("installButton").hidden = false;
});
$("installButton").onclick = async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  $("installButton").hidden = true;
};

async function initialize() {
  try {
    await requirePortalPassword();
  } catch (error) {
    $("loginSubtitle").textContent = error.message;
  }
  if (localStorage.getItem("theme") === "dark") document.body.classList.add("dark");
  try {
    await loadData();
  } catch (error) {
    $("facilityGrid").innerHTML = `<div class="notice glass">تعذر تحميل البيانات. افتح الموقع وهو متصل بالإنترنت مرة واحدة، ثم يمكن تشغيله دون اتصال.</div>`;
    return;
  }
  navigate(null, null, null);
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      $("updateView").hidden = false;
    });
  }

  const checkForUpdates = async () => {
    try {
      const before = state.data.generatedAt;
      await loadData();
      if (before !== state.data.generatedAt) {
        $("updateView").hidden = false;
        toast("تم وصول تحديث جديد للأسئلة");
      }
    } catch (error) {}
  };
  setInterval(checkForUpdates, 30000);
  window.addEventListener("focus", checkForUpdates);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkForUpdates();
  });
}

initialize();
