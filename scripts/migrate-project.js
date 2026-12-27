const fs = require("fs");
const path = require("path");

const sourceArg = process.argv[2];
const source = sourceArg
  ? path.resolve(sourceArg)
  : path.resolve("/root/.copilot/uploads/2026-12-27-652409ca/quiz-project-2026-12-27.json");
const output = path.resolve(__dirname, "../public/data/courses.json");

const raw = JSON.parse(fs.readFileSync(source, "utf8"));
const faculties = (raw.facs || []).map((faculty) => ({ id: faculty.id, name: faculty.name?.trim() || "", icon: faculty.icon || "" }));
const departmentMap = new Map((raw.depts || []).map((department) => [department.id, department]));

const courses = (raw.subjects || [])
  .map((subject) => ({
    name: (subject.name || "").trim(),
    icon: subject.icon || "",
    exam: subject.exam || "",
    departmentId: subject.did || "",
    lectures: (subject.lectures || []).map((lecture, index) => ({
      id: `${subject.did || "course"}-${index + 1}`,
      title: (lecture.title || `محاضرة ${index + 1}`).trim(),
      minutes: Number(lecture.minutes) > 0 ? Number(lecture.minutes) : null,
      questions: (lecture.questions || []).map((question, questionIndex) => ({
        id: `${subject.did || "course"}-${index + 1}-${questionIndex + 1}`,
        question: String(question.q || "").trim(),
        options: Array.isArray(question.opts) ? question.opts.map((option) => String(option).trim()) : [],
        correct: Number.isInteger(question.correct) ? question.correct : 0,
        explanation: String(question.exp || "").trim(),
        reference: String(question.slide || "").trim(),
        difficulty: question.difficulty === "easy" || question.difficulty === "سهل"
          ? "easy"
          : question.difficulty === "hard" || question.difficulty === "صعب"
            ? "hard"
            : "medium"
      })).filter((question) => question.question && question.options.length >= 2)
    })).filter((lecture) => lecture.questions.length)
  }))
  .filter((course) => course.name && course.lectures.length);

const departments = (raw.depts || []).map((department) => ({
  id: department.id,
  facultyId: department.fid,
  name: department.name?.trim() || "",
  icon: department.icon || "",
  subjects: courses.filter((course) => course.departmentId === department.id)
}));

const result = {
  version: 1,
  generatedAt: new Date().toISOString(),
  name: raw.name || "بوابة الاختبارات الإلكترونية",
  university: raw.uni || "",
  notice: raw.notice || "",
  faculties: faculties.map((faculty) => ({
    ...faculty,
    departments: departments
      .filter((department) => department.facultyId === faculty.id)
      .map(({ subjects, ...department }) => ({
        ...department,
        subjects
      }))
  }))
};

fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(result, null, 2), "utf8");
console.log(`Migrated ${courses.length} courses to ${output}`);
