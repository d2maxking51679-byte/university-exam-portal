const $ = (id) => document.getElementById(id);
let project = null;
let selected = { faculty: 0, department: 0, course: 0, lecture: 0 };

function blankProject() {
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    name: "بوابة الاختبارات الإلكترونية",
    university: "",
    notice: "",
    faculties: [{
      id: "faculty-1",
      name: "كلية جديدة",
      icon: "🎓",
      departments: [{
        id: "department-1",
        facultyId: "faculty-1",
        name: "قسم جديد",
        icon: "📘",
        subjects: [{
          name: "مقرر جديد",
          icon: "",
          exam: "",
          departmentId: "department-1",
          lectures: [{ id: "lecture-1", title: "محاضرة 1", minutes: null, questions: [] }]
        }]
      }]
    }]
  };
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[character]));
}

function message(text, error = false) {
  $("adminMessage").hidden = false;
  $("adminMessage").textContent = text;
  $("adminMessage").className = `notice glass${error ? " danger-text" : ""}`;
}

function currentFaculty() { return project.faculties[selected.faculty]; }
function currentDepartment() { return currentFaculty().departments[selected.department]; }
function currentCourse() { return currentDepartment().subjects[selected.course]; }
function currentLecture() { return currentCourse().lectures[selected.lecture]; }

function render() {
  $("facultyTree").innerHTML = project.faculties.map((faculty, index) =>
    `<button type="button" class="${index === selected.faculty ? "active" : ""}" data-faculty="${index}">${escapeHtml(faculty.name)}</button>`
  ).join("");
  $("facultyTree").querySelectorAll("[data-faculty]").forEach((button) => {
    button.onclick = () => {
      selected.faculty = Number(button.dataset.faculty);
      selected.department = 0;
      selected.course = 0;
      selected.lecture = 0;
      render();
    };
  });

  const faculty = currentFaculty();
  $("departmentTree").innerHTML = faculty.departments.map((department, index) =>
    `<button type="button" class="${index === selected.department ? "active" : ""}" data-department="${index}">${escapeHtml(department.name)}</button>`
  ).join("");
  $("departmentTree").querySelectorAll("[data-department]").forEach((button) => {
    button.onclick = () => {
      selected.department = Number(button.dataset.department);
      selected.course = 0;
      selected.lecture = 0;
      render();
    };
  });

  const department = currentDepartment();
  $("courseSelect").innerHTML = department.subjects.map((course, index) =>
    `<option value="${index}">${escapeHtml(course.name)}</option>`
  ).join("");
  $("courseSelect").value = String(selected.course);
  if (!department.subjects[selected.course]) {
    department.subjects.push({ name: "مقرر جديد", icon: "", exam: "", departmentId: department.id, lectures: [{ id: "lecture-1", title: "محاضرة 1", minutes: null, questions: [] }] });
    selected.course = department.subjects.length - 1;
  }

  const course = currentCourse();
  $("courseName").value = course.name;
  $("courseIcon").value = course.icon || "";
  $("courseExam").value = course.exam || "";
  $("lectureSelect").innerHTML = course.lectures.map((lecture, index) =>
    `<option value="${index}">${escapeHtml(lecture.title)}</option>`
  ).join("");
  $("lectureSelect").value = String(selected.lecture);
  if (!course.lectures[selected.lecture]) selected.lecture = 0;

  renderLecture();
  localStorage.setItem("quiz-admin-project", JSON.stringify(project));
}

function renderLecture() {
  const course = currentCourse();
  if (!course.lectures.length) {
    course.lectures.push({ id: `lecture-${Date.now()}`, title: "محاضرة 1", minutes: null, questions: [] });
  }
  const lecture = currentLecture();
  $("lectureEditor").hidden = false;
  $("lectureTitle").value = lecture.title;
  $("lectureMinutes").value = lecture.minutes || "";
  $("questionList").innerHTML = lecture.questions.length
    ? lecture.questions.map((question, index) => `
      <div class="question-row">
        <strong>${index + 1}. ${escapeHtml(question.question)}</strong>
        <small>الإجابة الصحيحة: ${escapeHtml(question.options[question.correct])}</small>
        <button type="button" class="danger" data-delete-question="${index}" style="margin-top:8px">حذف</button>
      </div>
    `).join("")
    : `<p>لا توجد أسئلة بعد.</p>`;
  $("questionList").querySelectorAll("[data-delete-question]").forEach((button) => {
    button.onclick = () => {
      if (!confirm("حذف هذا السؤال؟")) return;
      lecture.questions.splice(Number(button.dataset.deleteQuestion), 1);
      render();
    };
  });
}

$("courseSelect").onchange = () => {
  selected.course = Number($("courseSelect").value);
  selected.lecture = 0;
  render();
};
$("courseName").oninput = () => { currentCourse().name = $("courseName").value; localStorage.setItem("quiz-admin-project", JSON.stringify(project)); };
$("courseIcon").oninput = () => { currentCourse().icon = $("courseIcon").value; };
$("courseExam").onchange = () => { currentCourse().exam = $("courseExam").value; };
$("lectureSelect").onchange = () => { selected.lecture = Number($("lectureSelect").value); renderLecture(); };
$("lectureTitle").oninput = () => { currentLecture().title = $("lectureTitle").value; };
$("lectureMinutes").oninput = () => { currentLecture().minutes = Number($("lectureMinutes").value) || null; };

$("addFacultyButton").onclick = () => {
  const id = `faculty-${Date.now()}`;
  project.faculties.push({
    id,
    name: "كلية جديدة",
    icon: "🎓",
    departments: [{
      id: `department-${Date.now()}`,
      facultyId: id,
      name: "قسم جديد",
      icon: "📘",
      subjects: [{ name: "مقرر جديد", icon: "", exam: "", departmentId: `department-${Date.now()}`, lectures: [{ id: `lecture-${Date.now()}`, title: "محاضرة 1", minutes: null, questions: [] }] }]
    }]
  });
  selected.faculty = project.faculties.length - 1;
  selected.department = 0;
  selected.course = 0;
  selected.lecture = 0;
  render();
};

$("addDepartmentButton").onclick = () => {
  const faculty = currentFaculty();
  const id = `department-${Date.now()}`;
  faculty.departments.push({
    id,
    facultyId: faculty.id,
    name: "قسم جديد",
    icon: "📘",
    subjects: [{ name: "مقرر جديد", icon: "", exam: "", departmentId: id, lectures: [{ id: `lecture-${Date.now()}`, title: "محاضرة 1", minutes: null, questions: [] }] }]
  });
  selected.department = faculty.departments.length - 1;
  selected.course = 0;
  selected.lecture = 0;
  render();
};

$("addLectureButton").onclick = () => {
  const course = currentCourse();
  course.lectures.push({ id: `lecture-${Date.now()}`, title: `محاضرة ${course.lectures.length + 1}`, minutes: null, questions: [] });
  selected.lecture = course.lectures.length - 1;
  render();
};

$("addQuestionButton").onclick = () => {
  const question = $("questionText").value.trim();
  const options = [0, 1, 2, 3].map((index) => $(`option${index}`).value.trim()).filter(Boolean);
  const correct = Number($("correctOption").value);
  if (!question) return message("اكتب نص السؤال", true);
  if (options.length < 2) return message("اكتب خيارين على الأقل", true);
  if (correct >= options.length) return message("الإجابة الصحيحة ليست ضمن الخيارات المتاحة", true);
  currentLecture().questions.push({
    id: `question-${Date.now()}`,
    question,
    options,
    correct,
    explanation: $("questionExplanation").value.trim(),
    reference: $("questionReference").value.trim(),
    difficulty: $("questionDifficulty").value
  });
  $("questionText").value = "";
  [0, 1, 2, 3].forEach((index) => $(`option${index}`).value = "");
  $("questionExplanation").value = "";
  $("questionReference").value = "";
  message("تم حفظ السؤال");
  render();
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

$("loadFileButton").onclick = () => $("fileInput").click();
$("fileInput").onchange = async () => {
  const file = $("fileInput").files[0];
  if (!file) return;
  try {
    const imported = JSON.parse(await file.text());
    project = imported.faculties ? imported : normalizeLegacy(imported);
    selected = { faculty: 0, department: 0, course: 0, lecture: 0 };
    render();
    message("تم استيراد المشروع");
  } catch (error) {
    message(`تعذر الاستيراد: ${error.message}`, true);
  }
  $("fileInput").value = "";
};

function normalizeLegacy(raw) {
  if (raw.faculties) return raw;
  const facultyId = "faculty-1";
  const departmentId = "department-1";
  return {
    version: 1,
    name: raw.name || "بوابة الاختبارات",
    university: raw.uni || "",
    notice: raw.notice || "",
    faculties: [{
      id: facultyId,
      name: "كلية",
      icon: "🎓",
      departments: [{
        id: departmentId,
        facultyId,
        name: "قسم",
        icon: "📘",
        subjects: (raw.subjects || []).map((subject) => ({
          name: subject.name || "",
          icon: subject.icon || "",
          exam: subject.exam || "",
          departmentId,
          lectures: (subject.lectures || []).map((lecture, index) => ({
            id: `lecture-${index + 1}`,
            title: lecture.title || `محاضرة ${index + 1}`,
            minutes: lecture.minutes || null,
            questions: (lecture.questions || []).map((question, questionIndex) => ({
              id: `question-${index + 1}-${questionIndex + 1}`,
              question: question.q || "",
              options: question.opts || [],
              correct: question.correct || 0,
              explanation: question.exp || "",
              reference: question.slide || "",
              difficulty: question.difficulty || "medium"
            }))
          }))
        }))
      }]
    }]
  };
}

$("exportButton").onclick = () => {
  project.generatedAt = new Date().toISOString();
  download("courses.json", JSON.stringify(project, null, 2));
  message("تم تنزيل courses.json");
};
$("backupButton").onclick = () => {
  download("portal-backup.json", JSON.stringify(project, null, 2));
  message("تم تنزيل النسخة الاحتياطية");
};

const hadSavedProject = !!localStorage.getItem("quiz-admin-project");
try {
  project = JSON.parse(localStorage.getItem("quiz-admin-project"));
} catch (error) {
  project = null;
}
if (!project) project = blankProject();
render();

async function loadPublishedData() {
  if (hadSavedProject) return;
  try {
    const response = await fetch("/data/courses.json", { cache: "no-store" });
    if (!response.ok) return;
    project = await response.json();
    render();
  } catch (error) {
    // The blank project remains available offline.
  }
}
loadPublishedData();
