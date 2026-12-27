const $ = (id) => document.getElementById(id);
const state = { config: null, project: null, faculty: 0, department: 0, course: 0, lecture: 0, password: "" };

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[character]));
}
function blankCourse(departmentId) {
  return { name: "مقرر جديد", icon: "", exam: "", departmentId, lectures: [{ id: "lecture-" + Date.now(), title: "محاضرة 1", minutes: null, questions: [] }] };
}
function message(text, error = false) {
  $("ownerMessage").textContent = text;
  $("ownerMessage").classList.remove("hidden");
  $("ownerMessage").style.color = error ? "#dc2626" : "";
  clearTimeout(message.timeout);
  message.timeout = setTimeout(() => $("ownerMessage").classList.add("hidden"), 3000);
}
function faculty() { return state.project.faculties[state.faculty]; }
function department() { return faculty().departments[state.department]; }
function course() { return department().subjects[state.course]; }
function lecture() { return course().lectures[state.lecture]; }
function saveDraft() {
  localStorage.setItem("owner-project-draft", JSON.stringify(state.project));
}

async function load() {
  const draft = localStorage.getItem("owner-project-draft");
  if (draft) state.project = JSON.parse(draft);
  else {
    const response = await fetch("/data/courses.json", { cache: "no-store" });
    state.project = await response.json();
  }
  if (!state.project.faculties) {
    state.project.faculties = [{ id: "faculty-1", name: "كلية جديدة", icon: "🎓", departments: [{ id: "department-1", facultyId: "faculty-1", name: "قسم جديد", icon: "📘", subjects: [] }] }];
  }
  render();
}

function render() {
  if (state.faculty >= state.project.faculties.length) state.faculty = 0;
  const currentFaculty = faculty();
  $("facultyTree").innerHTML = state.project.faculties.map((item, index) =>
    `<button type="button" class="${index === state.faculty ? "active" : ""}" data-faculty="${index}">${escapeHtml(item.name)}</button>`
  ).join("");
  $("facultyTree").querySelectorAll("[data-faculty]").forEach((button) => {
    button.onclick = () => { state.faculty = Number(button.dataset.faculty); state.department = 0; state.course = 0; state.lecture = 0; render(); };
  });
  if (!currentFaculty.departments.length) {
    currentFaculty.departments.push({ id: "department-" + Date.now(), facultyId: currentFaculty.id, name: "قسم جديد", icon: "📘", subjects: [] });
  }
  if (state.department >= currentFaculty.departments.length) state.department = 0;
  $("departmentTree").innerHTML = currentFaculty.departments.map((item, index) =>
    `<button type="button" class="${index === state.department ? "active" : ""}" data-department="${index}">${escapeHtml(item.name)}</button>`
  ).join("");
  $("departmentTree").querySelectorAll("[data-department]").forEach((button) => {
    button.onclick = () => { state.department = Number(button.dataset.department); state.course = 0; state.lecture = 0; render(); };
  });
  const currentDepartment = department();
  if (state.course >= currentDepartment.subjects.length) state.course = 0;
  $("courseTree").innerHTML = currentDepartment.subjects.map((item, index) =>
    `<button type="button" class="${index === state.course ? "active" : ""}" data-course="${index}">${escapeHtml(item.name)}</button>`
  ).join("");
  $("courseTree").querySelectorAll("[data-course]").forEach((button) => {
    button.onclick = () => { state.course = Number(button.dataset.course); state.lecture = 0; renderCourse(); };
  });
  renderSelectedName();
  if (currentDepartment.subjects.length) renderCourse();
  else $("courseEditor").classList.add("hidden");
  saveDraft();
}

function renderSelectedName() {
  let item;
  let label = "اسم العنصر";
  if (department().subjects[state.course]) {
    item = course();
    label = "اسم المقرر";
  } else if (department()) {
    item = department();
    label = "اسم القسم";
  }
  if (!item) item = faculty();
  $("nameLabel").textContent = label;
  $("selectedName").value = item.name;
  $("selectedIcon").value = item.icon || "";
  $("courseEditor").classList.toggle("hidden", !department().subjects[state.course]);
}

function renderCourse() {
  const item = course();
  $("courseEditor").classList.remove("hidden");
  $("selectedName").value = item.name;
  $("selectedIcon").value = item.icon || "";
  $("courseExam").value = item.exam || "";
  if (!item.lectures.length) item.lectures.push({ id: "lecture-" + Date.now(), title: "محاضرة 1", minutes: null, questions: [] });
  if (state.lecture >= item.lectures.length) state.lecture = 0;
  $("lectureSelect").innerHTML = item.lectures.map((l, i) => `<option value="${i}">${escapeHtml(l.title)}</option>`).join("");
  $("lectureSelect").value = String(state.lecture);
  renderLecture();
}

function renderLecture() {
  const item = lecture();
  $("lectureTitle").value = item.title;
  $("lectureMinutes").value = item.minutes || "";
  $("questionList").innerHTML = item.questions.length ? item.questions.map((q, i) =>
    `<div class="question-row"><strong>${i + 1}. ${escapeHtml(q.question)}</strong><small>الإجابة: ${escapeHtml(q.options[q.correct])}</small></div>`
  ).join("") : "<p>لا توجد أسئلة بعد.</p>";
  saveDraft();
}

$("selectedName").oninput = () => {
  const item = department().subjects[state.course] || department();
  item.name = $("selectedName").value;
  saveDraft();
  render();
};
$("selectedIcon").oninput = () => {
  const item = department().subjects[state.course] || department();
  item.icon = $("selectedIcon").value;
  saveDraft();
};
$("courseExam").onchange = () => { course().exam = $("courseExam").value; saveDraft(); };
$("lectureSelect").onchange = () => { state.lecture = Number($("lectureSelect").value); renderLecture(); };
$("lectureTitle").oninput = () => { lecture().title = $("lectureTitle").value; saveDraft(); };
$("lectureMinutes").oninput = () => { lecture().minutes = Number($("lectureMinutes").value) || null; saveDraft(); };
$("addFaculty").onclick = () => {
  const id = "faculty-" + Date.now();
  state.project.faculties.push({ id, name: "كلية جديدة", icon: "🎓", departments: [{ id: "department-" + Date.now(), facultyId: id, name: "قسم جديد", icon: "📘", subjects: [] }] });
  state.faculty = state.project.faculties.length - 1;
  state.department = 0;
  state.course = 0;
  render();
};
$("addDepartment").onclick = () => {
  const id = "department-" + Date.now();
  faculty().departments.push({ id, facultyId: faculty().id, name: "قسم جديد", icon: "📘", subjects: [] });
  state.department = faculty().departments.length - 1;
  state.course = 0;
  render();
};
$("addCourse").onclick = () => {
  department().subjects.push(blankCourse(department().id));
  state.course = department().subjects.length - 1;
  state.lecture = 0;
  render();
};
$("addLecture").onclick = () => {
  course().lectures.push({ id: "lecture-" + Date.now(), title: "محاضرة " + (course().lectures.length + 1), minutes: null, questions: [] });
  state.lecture = course().lectures.length - 1;
  renderCourse();
};
$("saveQuestion").onclick = () => {
  const question = $("questionText").value.trim();
  const options = [0, 1, 2, 3].map((i) => $(`option${i}`).value.trim()).filter(Boolean);
  const correct = Number($("correct").value);
  if (!question) return message("اكتب نص السؤال", true);
  if (options.length < 2) return message("اكتب خيارين على الأقل", true);
  if (correct >= options.length) return message("الإجابة الصحيحة غير متاحة", true);
  lecture().questions.push({
    id: "question-" + Date.now(),
    question,
    options,
    correct,
    explanation: $("explanation").value.trim(),
    reference: $("reference").value.trim(),
    difficulty: $("difficulty").value
  });
  $("questionText").value = "";
  [0, 1, 2, 3].forEach((i) => $(`option${i}`).value = "");
  $("explanation").value = "";
  $("reference").value = "";
  saveDraft();
  renderLecture();
  message("تم حفظ السؤال في مسودة البوابة");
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
  state.project.generatedAt = new Date().toISOString();
  download("courses.json", JSON.stringify(state.project, null, 2));
  saveDraft();
  message("تم تنزيل مشروع البوابة");
};
$("importButton").onclick = () => $("importFile").click();
$("importFile").onchange = async () => {
  const file = $("importFile").files[0];
  if (!file) return;
  try {
    state.project = JSON.parse(await file.text());
    state.faculty = 0;
    state.department = 0;
    state.course = 0;
    state.lecture = 0;
    saveDraft();
    render();
    message("تم استيراد المشروع");
  } catch (error) {
    message("تعذر استيراد الملف", true);
  }
};
$("publishButton").onclick = async () => {
  state.project.generatedAt = new Date().toISOString();
  saveDraft();
  try {
    const response = await fetch("/api/publish-owner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: state.password, project: state.project })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error === "invalid-owner-password" ? "كلمة السر غير صحيحة" : "رفض الخادم النشر");
  } catch (error) {
    message("تعذر النشر التلقائي: " + error.message, true);
    return;
  }
  message("تم نشر التحديث للطلاب");
};
$("logoutOwner").onclick = () => {
  sessionStorage.removeItem("owner-session");
  sessionStorage.removeItem("owner-password");
  location.reload();
};

async function initialize() {
  state.password = sessionStorage.getItem("owner-password") || "";
  const configResponse = await fetch("/owner/config.json", { cache: "no-store" });
  state.config = await configResponse.json();
  if (sessionStorage.getItem("owner-session") === "1") {
    $("ownerGate").classList.add("hidden");
    $("ownerApp").classList.remove("hidden");
    await load();
  }
}
$("ownerLogin").onclick = async () => {
  state.password = $("ownerPassword").value;
  const hash = await sha256(state.password);
  if (hash !== state.config.passwordHash) {
    $("ownerGateText").textContent = "كلمة السر غير صحيحة";
    return;
  }
  sessionStorage.setItem("owner-session", "1");
  sessionStorage.setItem("owner-password", state.password);
  $("ownerGate").classList.add("hidden");
  $("ownerApp").classList.remove("hidden");
  await load();
};
$("ownerPassword").onkeydown = (event) => {
  if (event.key === "Enter") $("ownerLogin").click();
};
initialize();
