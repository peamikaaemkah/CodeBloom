// sub_lesson has one text column (content_body). The admin UI edits a body plus an optional
// Java code snippet, so the snippet is stored as a trailing fenced block inside content_body.
const FENCE_REGEX = /\n*```java\n([\s\S]*?)\n```\s*$/;

function packContent(body, codeSnippet) {
  const text = (body || "").trimEnd();
  const code = (codeSnippet || "").replace(/\s+$/, "");
  if (!code) return text;
  return `${text}\n\n\`\`\`java\n${code}\n\`\`\``;
}

function unpackContent(contentBody) {
  const raw = contentBody || "";
  const match = raw.match(FENCE_REGEX);
  if (!match) return { body: raw, code_snippet: null };
  return { body: raw.slice(0, match.index).trimEnd(), code_snippet: match[1] };
}

module.exports = { packContent, unpackContent };
