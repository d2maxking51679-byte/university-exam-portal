const fs = require("fs");
const path = require("path");

const file = path.resolve(__dirname, "../public/data/courses.json");
if (!fs.existsSync(file)) {
  console.error("Missing public/data/courses.json");
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(file, "utf8"));
let courses = 0;
let lectures = 0;
let questions = 0;
let errors = [];

for (const faculty of data.faculties || []) {
  for (const department of faculty.departments || []) {
    for (const course of department.subjects || []) {
      courses++;
      for (const lecture of course.lectures || []) {
        lectures++;
        for (const question of lecture.questions || []) {
          questions++;
          if (!question.question) errors.push(`سؤال فارغ في ${course.name}`);
          if (!Array.isArray(question.options) || question.options.length < 2) errors.push(`خيارات ناقصة: ${question.question}`);
          if (!Number.isInteger(question.correct) || question.correct < 0 || question.correct >= question.options.length) {
            errors.push(`إجابة غير صحيحة: ${question.question}`);
          }
        }
      }
    }
  }
}

console.log(`Checked: ${courses} courses, ${lectures} lectures, ${questions} questions`);
if (errors.length) {
  console.error(errors.slice(0, 20).join("\n"));
  process.exit(1);
}
