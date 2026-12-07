const chapterSizes = [51, 38, 55, 18, 30, 46, 11, 12, 31, 49, 19, 14, 43, 93, 34, 24];

async function readMarkdown(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error(`${path} 파일을 읽을 수 없습니다 (${response.status}).`);
  return (await response.text()).replace(/\r\n?/g, "\n");
}

function readAnswerSheet(markdown) {
  const keys = new Map();
  for (const section of markdown.split(/^## /m).slice(1)) {
    const heading = section.match(/^\[(\d+)장/);
    const block = section.match(/^```text\n([\s\S]*?)^```$/m);
    if (!heading || !block) throw new Error("정답표의 단원 또는 정답 목록을 읽을 수 없습니다.");

    const id = Number(heading[1]);
    if (keys.has(id)) throw new Error(`정답표에 ${id}장이 두 번 있습니다.`);
    const entries = block[1].split(/[,\n]/).map(entry => entry.trim());
    keys.set(id, entries.filter(entry => entry && !entry.startsWith("부록")));
  }
  if (keys.size !== chapterSizes.length) throw new Error("정답표의 단원 수를 확인해 주세요.");
  return keys;
}

function readChoice(line, location) {
  const content = line.trimEnd().replace(/\\$/, "");
  // The print includes both “I)” and a bare “3”. Keep their display labels distinct.
  const match = content.match(/^([1-4I])(?:\\?(\))\s*|\s+)(.+)$/);
  if (!match) throw new Error(`${location}의 보기 표기를 읽을 수 없습니다.`);
  return { label: match[1] + (match[2] || ""), text: match[3] };
}

function matchAnswer(raw, ordinal, choices) {
  // Some printed entries omit the closing parenthesis, e.g. “62” for 6)2.
  const entry = raw.match(/^(\d+)\)?\s*([1-4])$/);
  if (!entry || entry[1] !== String(ordinal)) return { raw, value: null, choiceIndex: null };

  const value = entry[2];
  const matches = choices.filter(choice => choice.label.replace(/\)$/, "") === value);
  const ambiguousOne = value === "1" && choices.some(choice => choice.label === "I)");
  const choiceIndex = matches.length === 1 && !ambiguousOne ? choices.indexOf(matches[0]) : null;
  return { raw, value, choiceIndex };
}

function readChapter(markdown, id, answers) {
  const [header, ...sections] = markdown.split(/^## /m);
  const title = header.trim().match(/^# (.+)$/)?.[1];
  if (!title?.startsWith(`${id}장 `)) throw new Error(`${id}장의 제목을 확인해 주세요.`);
  if (sections.length !== chapterSizes[id - 1] || sections.length !== answers?.length) {
    throw new Error(`${id}장의 문제 수와 정답표를 확인해 주세요.`);
  }

  const questions = sections.map((section, index) => {
    const [label, ...paragraphs] = section.trim().split(/\n[ \t]*\n/);
    const location = `${id}장 ${label}`;
    if (!/^[\dI]+[.,]$/.test(label) || paragraphs.length < 2) {
      throw new Error(`${location}의 번호와 지문을 확인해 주세요.`);
    }
    const choices = paragraphs.pop().split("\n").map(line => readChoice(line, location));
    if (choices.length !== 4) throw new Error(`${location}의 보기 수를 확인해 주세요.`);
    const ordinal = index + 1;
    return {
      id: `${id}:${ordinal}`,
      label,
      stem: paragraphs.join("\n\n"),
      choices,
      key: matchAnswer(answers[index], ordinal, choices),
    };
  });
  return { id, title, questions };
}

export async function loadBank() {
  const paths = chapterSizes.map((_, i) => `questions/${String(i + 1).padStart(2, "0")}.md`);
  const [answerSheet, ...chapters] = await Promise.all(["answers.md", ...paths].map(readMarkdown));
  const keys = readAnswerSheet(answerSheet);
  return chapters.map((chapter, i) => readChapter(chapter, i + 1, keys.get(i + 1)));
}
