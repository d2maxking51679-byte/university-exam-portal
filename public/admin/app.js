const $ = (id) => document.getElementById(id);
const state = { config: null, project: null, faculty: null, department: 0, course: 0, lecture: 0, password: "" };

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function loadConfig() {
  const response = await fetch("/admin/config.json", { cache: "no-store" });
  if (!response.ok) throw new Error("تعذر تحميل إعدادات الكلية");
  state.config = await response.json();
  $("facultyTitle").textContent = `إدارة ${state.config.facultyName}`;
  document.title = `إدارة ${state.config.facultyName}`;
}

async function loadProject() {
  const draft = localStorage.getItem("faculty-draft-" + state.config.facultyId);
  if (draft) {
    state.project = JSON.parse(draft);
  } else {
    const response = await fetch("/data/courses.json", { cache: "no-store" });
    if (!response.ok) throw new Error("تعذر تحميل بيانات البوابة");
    state.project = await response.json();
  }
  state.faculty = state.project.faculties.find((faculty) => faculty.id === state.config.facultyId);
  if (!state.faculty) throw new Error("هذه الكلية غير موجودة في بيانات البوابة");
  if (!state.faculty.departments.length) {
    state.faculty.departments.push({
      id: "department-1",
      facultyId: state.config.facultyId,
      name: "قسم جديد",
      icon: "📘",
      subjects: []
    });
  }
  if (!state.faculty.departments[state.department].subjects.length) {
    state.faculty.departments[state.department].subjects.push(blankCourse(state.faculty.departments[state.department].id));
  }
}

function blankCourse(departmentId) {
  return {
    name: "مقرر جديد",
    icon: "",
    exam: "",
    departmentId,
    lectures: [{ id: "lecture-" + Date.now(), title: "محاضرة 1", minutes: null, questions: [] }]
  };
}

function currentDepartment() {
  return state.faculty.departments[state.department];
}

function currentCourse() {
  return currentDepartment().subjects[state.course];
}

function currentLecture() {
  return currentCourse().lectures[state.lecture];
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[character]));
}

function message(text) {
  $("adminMessage").textContent = text;
  $("adminMessage").classList.remove("hidden");
  clearTimeout(message.timeout);
  message.timeout = setTimeout(() => $("adminMessage").classList.add("hidden"), 2600);
}

function saveDraft() {
  localStorage.setItem("faculty-draft-" + state.config.facultyId, JSON.stringify(state.project));
}

function renderDepartments() {
  $("departmentSelect").innerHTML = state.faculty.departments.map((department, index) =>
    `<option value="${index}">${escapeHtml(department.name)}</option>`
  ).join("");
  $("departmentSelect").value = String(state.department);
  renderCourses();
}

function renderCourses() {
  const department = currentDepartment();
  if (!department.subjects.length) department.subjects.push(blankCourse(department.id));
  if (state.course >= department.subjects.length) state.course = 0;
  $("courseSelect").innerHTML = department.subjects.map((course, index) =>
    `<option value="${index}">${escapeHtml(course.name)}</option>`
  ).join("");
  $("courseSelect").value = String(state.course);
  renderCourse();
}

function renderCourse() {
  const course = currentCourse();
  if (!course.lectures.length) {
    course.lectures.push({ id: "lecture-" + Date.now(), title: "محاضرة 1", minutes: null, questions: [] });
  }
  if (state.lecture >= course.lectures.length) state.lecture = 0;
  $("courseName").value = course.name;
  $("courseIcon").value = course.icon || "";
  $("courseExam").value = course.exam || "";
  $("lectureSelect").innerHTML = course.lectures.map((lecture, index) =>
    `<option value="${index}">${escapeHtml(lecture.title)}</option>`
  ).join("");
  $("lectureSelect").value = String(state.lecture);
  renderLecture();
}

function renderLecture() {
  const lecture = currentLecture();
  $("lectureTitle").value = lecture.title;
  $("lectureMinutes").value = lecture.minutes || "";
  $("questionList").innerHTML = lecture.questions.length
    ? lecture.questions.map((question, index) => `
      <div class="question-row">
        <strong>${index + 1}. ${escapeHtml(question.question)}</strong>
        <small>الإجابة الصحيحة: ${escapeHtml(question.options[question.correct])}</small>
        <button class="secondary" type="button" data-delete="${index}" style="margin-top:8px">حذف</button>
      </div>
    `).join("")
    : "<p>لا توجد أسئلة بعد.</p>";
  $("questionList").querySelectorAll("[data-delete]").forEach((button) => {
    button.onclick = () => {
      if (!confirm("حذف هذا السؤال؟")) return;
      lecture.questions.splice(Number(button.dataset.delete), 1);
      saveDraft();
      renderLecture();
    };
  });
  saveDraft();
}

$("departmentSelect").onchange = () => {
  state.department = Number($("departmentSelect").value);
  state.course = 0;
  state.lecture = 0;
  renderCourses();
};
$("courseSelect").onchange = () => {
  state.course = Number($("courseSelect").value);
  state.lecture = 0;
  renderCourse();
};
$("lectureSelect").onchange = () => {
  state.lecture = Number($("lectureSelect").value);
  renderLecture();
};
$("courseName").oninput = () => { currentCourse().name = $("courseName").value; saveDraft(); };
$("courseIcon").oninput = () => { currentCourse().icon = $("courseIcon").value; saveDraft(); };
$("courseExam").onchange = () => { currentCourse().exam = $("courseExam").value; saveDraft(); };
$("lectureTitle").oninput = () => { currentLecture().title = $("lectureTitle").value; saveDraft(); };
$("lectureMinutes").oninput = () => { currentLecture().minutes = Number($("lectureMinutes").value) || null; saveDraft(); };

$("addCourseButton").onclick = () => {
  const department = currentDepartment();
  department.subjects.push(blankCourse(department.id));
  state.course = department.subjects.length - 1;
  state.lecture = 0;
  saveDraft();
  renderCourses();
};
$("addLectureButton").onclick = () => {
  const course = currentCourse();
  course.lectures.push({ id: "lecture-" + Date.now(), title: `محاضرة ${course.lectures.length + 1}`, minutes: null, questions: [] });
  state.lecture = course.lectures.length - 1;
  saveDraft();
  renderCourse();
};
$("addQuestionButton").onclick = () => {
  const question = $("questionText").value.trim();
  const options = [0, 1, 2, 3].map((index) => $(`option${index}`).value.trim()).filter(Boolean);
  const correct = Number($("correctOption").value);
  if (!question) return message("اكتب نص السؤال");
  if (options.length < 2) return message("اكتب خيارين على الأقل");
  if (correct >= options.length) return message("الإجابة الصحيحة ليست ضمن الخيارات");
  currentLecture().questions.push({
    id: "question-" + Date.now(),
    question,
    options,
    correct,
    explanation: $("explanation").value.trim(),
    reference: $("reference").value.trim(),
    difficulty: $("difficulty").value
  });
  $("questionText").value = "";
  [0, 1, 2, 3].forEach((index) => $(`option${index}`).value = "");
  $("explanation").value = "";
  $("reference").value = "";
  saveDraft();
  renderLecture();
  message("تم حفظ السؤال في مسودة الكلية");
};

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
$("exportButton").onclick = () => {
  saveDraft();
  const payload = { facultyId: state.config.facultyId, faculty: state.faculty, exportedAt: new Date().toISOString() };
  download(`${state.config.facultyId}-faculty.json`, JSON.stringify(payload, null, 2));
  message("تم تنزيل بيانات الكلية للمراجعة والنشر");
};
$("backupButton").onclick = () => {
  download(`${state.config.facultyId}-backup.json`, JSON.stringify(state.project, null, 2));
};
$("publishButton").onclick = async () => {
  saveDraft();
  state.project.generatedAt = new Date().toISOString();
  const payload = {
    facultyId: state.config.facultyId,
    generatedAt: state.project.generatedAt,
    faculty: state.faculty
  };
  try {
    const response = await fetch("/api/publish-faculty", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: state.password, faculty: state.faculty })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error === "invalid-faculty-password" ? "كلمة السر غير صحيحة" : "رفض الخادم النشر");
    message("تم نشر تحديث الكلية للطلاب");
  } catch (error) {
    message("تعذر النشر التلقائي: " + error.message, true);
  }
};
$("logoutButton").onclick = () => {
  sessionStorage.removeItem("faculty-session-" + state.config.facultyId);
  sessionStorage.removeItem("faculty-password-" + state.config.facultyId);
  location.reload();
};
$("loginButton").onclick = async () => {
  state.password = $("passwordInput").value;
  const hash = await sha256(state.password);
  if (hash !== state.config.passwordHash) {
    $("gateText").textContent = "كلمة السر غير صحيحة";
    return;
  }
  sessionStorage.setItem("faculty-session-" + state.config.facultyId, "1");
  sessionStorage.setItem("faculty-password-" + state.config.facultyId, state.password);
  await enterAdmin();
};
$("passwordInput").addEventListener("keydown", (event) => {
  if (event.key === "Enter") $("loginButton").click();
});

async function enterAdmin() {
  state.password = sessionStorage.getItem("faculty-password-" + state.config.facultyId) || "";
  await loadProject();
  $("passwordGate").classList.add("hidden");
  $("adminApp").classList.remove("hidden");
  renderDepartments();
}

async function initialize() {
  await loadConfig();
  if (sessionStorage.getItem("faculty-session-" + state.config.facultyId) === "1") {
    await enterAdmin();
  }
}
initialize().catch((error) => {
  $("gateText").textContent = error.message;
});
