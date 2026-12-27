const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const root = path.resolve(__dirname, "../public");
const port = Number(process.env.PORT || 4173);
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

const dataFile = path.join(root, "data/courses.json");
const hashPassword = (value) => crypto.createHash("sha256").update(value).digest("hex");

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    return null;
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(value));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 20 * 1024 * 1024) {
        reject(new Error("Request is too large"));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
  });
}

function writeCourses(project) {
  project.generatedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  const tempFile = dataFile + ".tmp";
  fs.writeFileSync(tempFile, JSON.stringify(project, null, 2), "utf8");
  fs.renameSync(tempFile, dataFile);
  return project.generatedAt;
}

async function handleApi(request, response) {
  const pathname = new URL(request.url, "http://localhost").pathname;

  if (request.method === "GET" && pathname === "/api/courses") {
    const project = readJson(dataFile);
    if (!project) return sendJson(response, 404, { error: "courses-not-found" });
    return sendJson(response, 200, project);
  }

  if (request.method === "POST" && pathname === "/api/publish-owner") {
    const body = await readBody(request);
    const config = readJson(path.join(root, "owner/config.json"));
    if (!config || hashPassword(body.password || "") !== config.passwordHash) {
      return sendJson(response, 401, { error: "invalid-owner-password" });
    }
    if (!body.project || !Array.isArray(body.project.faculties)) {
      return sendJson(response, 400, { error: "invalid-project" });
    }
    const generatedAt = writeCourses(body.project);
    return sendJson(response, 200, { ok: true, generatedAt });
  }

  if (request.method === "POST" && pathname === "/api/publish-faculty") {
    const body = await readBody(request);
    const config = readJson(path.join(root, "admin/config.json"));
    if (!config || hashPassword(body.password || "") !== config.passwordHash) {
      return sendJson(response, 401, { error: "invalid-faculty-password" });
    }
    if (!body.faculty || body.faculty.id !== config.facultyId) {
      return sendJson(response, 400, { error: "invalid-faculty" });
    }
    const project = readJson(dataFile);
    if (!project || !Array.isArray(project.faculties)) {
      return sendJson(response, 409, { error: "base-project-not-found" });
    }
    const index = project.faculties.findIndex((faculty) => faculty.id === body.faculty.id);
    if (index >= 0) project.faculties[index] = body.faculty;
    else project.faculties.push(body.faculty);
    const generatedAt = writeCourses(project);
    return sendJson(response, 200, { ok: true, generatedAt });
  }

  return false;
}

function serveStatic(request, response) {
  const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  if (pathname === "/" || pathname === "/index.html") {
    fs.readFile(path.join(root, "index.html"), (error, data) => {
      if (error) {
        response.writeHead(404);
        response.end("Not found");
        return;
      }
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
      response.end(data);
    });
    return;
  }
  let relative = pathname === "/" ? "index.html" : pathname.slice(1);
  if (pathname.endsWith("/")) relative += "index.html";
  const file = path.resolve(root, relative || "index.html");
  if (!file.startsWith(root)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    response.writeHead(200, {
      "Content-Type": types[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    response.end(data);
  });
}

http.createServer((request, response) => {
  Promise.resolve(handleApi(request, response)).catch((error) => {
    if (!response.headersSent) sendJson(response, 400, { error: error.message });
  }).then((handled) => {
    if (handled !== false) return;
    serveStatic(request, response);
  });
}).listen(port, "0.0.0.0", () => {
  console.log(`Portal: http://localhost:${port}`);
});
