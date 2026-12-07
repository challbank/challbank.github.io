import { loadBank } from './quiz-data.js';
import { createRound, loadRound, loadScope, roundStorageKey, saveRound, saveScope } from './quiz-progress.js';

const byId = id => document.getElementById(id);
const scopes = byId('scope-list');
const select = byId('scope-select');
const choices = byId('choices');
const action = byId('action');
const feedback = byId('feedback');
const questionPanel = byId('question');
const result = byId('result');
const retryWrong = byId('retry-wrong');
const questions = new Map();

let bank = [];
let scope = 0;
let scopeIds = [];
let round;

function span(className, value) {
  const node = document.createElement('span');
  node.className = className;
  node.textContent = value;
  return node;
}

function addScope(id, title, count) {
  const all = id === 0;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = all ? 'scope-btn all' : 'scope-btn';
  button.dataset.scope = String(id);
  button.setAttribute('aria-label', title);
  const prefix = span(all ? 'shuffle' : 'scope-id', all ? '⤨' : String(id).padStart(2, '0'));
  prefix.setAttribute('aria-hidden', 'true');
  button.append(prefix, span('scope-name', all ? title : title.replace(/^\d+장 /, '')), span('scope-count', count));
  button.addEventListener('click', () => { if (id !== scope) start(id); });
  scopes.append(button);
  select.add(new Option(title, String(id)));
}

function start(id) {
  scope = id;
  scopeIds = id ? bank.find(ch => ch.id === id).questions.map(q => q.id) : [...questions.keys()];
  round = loadRound(scope, scopeIds) || createRound(scopeIds);
  persist();
  select.value = String(id);
  for (const btn of scopes.children) btn.setAttribute('aria-pressed', String(Number(btn.dataset.scope) === id));
  byId('message').hidden = true;
  render(false);
}

function persist() {
  const roundSaved = saveRound(scope, round);
  const scopeSaved = saveScope(scope);
  byId('save-warning').hidden = roundSaved && scopeSaved;
}

function startRound(ids, review = false) {
  round = createRound(ids, review);
  persist();
  render(true);
}

function showStem(heading, source, measureOnly = false) {
  heading.replaceChildren();
  const pattern = /!\[([^\]]*)\]\(\.\.\/(assets\/questions\/[\w-]+\.png)\)/g;
  let pos = 0;
  for (const m of source.matchAll(pattern)) {
    heading.append(document.createTextNode(source.slice(pos, m.index)));
    const formula = document.createElement(measureOnly ? 'span' : 'img');
    formula.className = 'formula';
    if (!measureOnly) {
      formula.src = new URL(m[2], import.meta.url).href;
      formula.alt = m[1];
    }
    heading.append(formula);
    pos = m.index + m[0].length;
  }
  heading.append(document.createTextNode(source.slice(pos)));
}

function choiceButton(option, index) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'choice';
  button.value = String(index);
  button.append(span('label', option.label), span('option-text', option.text.replace(/\\([~)])/g, '$1')));
  return button;
}

function answerText(element, q, isCorrect) {
  const { choiceIndex, raw } = q.key;
  if (choiceIndex === null) {
    element.textContent = '원본 정답표 표기 ‘' + raw + '’ · 문항 번호나 답을 확정하기 어려워 채점에서 제외합니다.';
    return;
  }
  const answer = q.choices[choiceIndex];
  element.replaceChildren(
    isCorrect ? '정답입니다.' : '오답입니다.',
    document.createElement('br'),
    '정답은 ' + answer.label + ' ' + answer.text.replace(/\\([~)])/g, '$1')
  );
}

// Overlay fully answered questions in batches. Each grid row takes the height of
// its tallest item, including wrapped choices, formulas, and answer feedback.
function sizeQuestionBody(width) {
  const sizer = document.createElement('div');
  sizer.className = 'question-sizer';
  sizer.inert = true;
  sizer.style.width = width + 'px';
  document.body.append(sizer);
  let tallest = 0;
  for (const { q } of questions.values()) {
    const body = document.createElement('div');
    body.className = 'question-body';
    const stem = document.createElement('h3');
    stem.className = 'stem';
    showStem(stem, q.stem, true);
    const options = document.createElement('fieldset');
    options.append(...q.choices.map(choiceButton));
    const note = document.createElement('p');
    note.className = 'feedback';
    answerText(note, q, false);
    body.append(stem, options, note);
    sizer.append(body);
    if (sizer.childElementCount === 64) {
      tallest = Math.max(tallest, sizer.getBoundingClientRect().height);
      sizer.replaceChildren();
    }
  }
  tallest = Math.max(tallest, sizer.getBoundingClientRect().height);
  sizer.remove();
  byId('question-body').style.minHeight = Math.ceil(tallest) + 'px';
}

function watchCardWidth() {
  let width = 0;
  let timer;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => sizeQuestionBody(width), 100);
  };
  new ResizeObserver(([entry]) => {
    const next = entry.contentRect.width;
    if (!next || next === width) return;
    const first = !width;
    width = next;
    if (first) sizeQuestionBody(width);
    else schedule();
  }).observe(byId('card'));
  document.fonts.addEventListener('loadingdone', schedule);
}

function render(focus) {
  const { order, cursor, answers, review } = round;
  const finished = cursor === order.length;
  const position = Math.min(cursor + 1, order.length);
  const mode = scope ? '단원별 랜덤' : '전체 랜덤';
  byId('mode-title').textContent = review ? mode + ' · 오답 복습' : mode;
  byId('counter').textContent = position + ' / ' + order.length;
  byId('progress').style.width = (100 * position / order.length) + '%';
  questionPanel.hidden = finished;
  result.hidden = !finished;
  if (finished) {
    showResult();
    if (focus) byId('result-title').focus();
    return;
  }

  const { chapter, q } = questions.get(order[cursor]);
  byId('chapter').textContent = chapter;
  showStem(byId('stem'), q.stem);
  choices.replaceChildren(...q.choices.map(choiceButton));
  feedback.hidden = true;
  feedback.textContent = '';
  action.textContent = cursor + 1 === order.length ? '결과 보기' : '다음 문제 →';
  action.disabled = true;
  byId('skip').hidden = false;
  if (answers.length > cursor) showAnswer(q, answers[cursor]);
  if (focus) byId('stem').focus({ preventScroll: true });
}

function showAnswer(q, picked) {
  const { choiceIndex } = q.key;
  for (const button of choices.children) button.disabled = true;
  if (choiceIndex === null) {
    choices.children[picked].classList.add('ungraded-pick');
    feedback.dataset.state = 'ungraded';
  } else {
    const isCorrect = picked === choiceIndex;
    feedback.dataset.state = isCorrect ? 'correct' : 'incorrect';
    choices.children[choiceIndex].classList.add('correct');
    if (!isCorrect) choices.children[picked].classList.add('incorrect');
  }
  answerText(feedback, q, picked === choiceIndex);
  feedback.hidden = false;
  byId('skip').hidden = true;
  action.disabled = false;
}

function showResult() {
  let correct = 0;
  let skipped = 0;
  let ungraded = 0;
  const wrong = [];
  for (const [index, picked] of round.answers.entries()) {
    const id = round.order[index];
    const answer = questions.get(id).q.key.choiceIndex;
    if (picked === null) skipped++;
    else if (answer === null) ungraded++;
    else if (picked === answer) correct++;
    else wrong.push(id);
  }
  byId('result-title').textContent = round.review ? '오답 복습을 마쳤습니다' : '연습을 마쳤습니다';
  byId('result-summary').textContent = '정답 ' + correct + '문항 · 오답 ' + wrong.length + '문항 · 건너뜀 ' + skipped + '문항 · 채점 제외 ' + ungraded + '문항';
  retryWrong.hidden = wrong.length === 0;
  retryWrong.onclick = wrong.length ? () => startRound(wrong, true) : null;
  byId('restart').textContent = scope ? '이 단원 처음부터 풀기' : '전체 랜덤 처음부터 풀기';
}

function next() {
  if (round.answers.length === round.cursor) round.answers.push(null);
  round.cursor++;
  persist();
  render(true);
}

choices.addEventListener('click', event => {
  const button = event.target.closest('button.choice');
  if (!button || round.answers.length !== round.cursor) return;
  const picked = Number(button.value);
  round.answers.push(picked);
  persist();
  showAnswer(questions.get(round.order[round.cursor]).q, picked);
  action.focus({ preventScroll: true });
});
select.addEventListener('change', () => start(Number(select.value)));
action.addEventListener('click', next);
byId('skip').addEventListener('click', next);
byId('restart').addEventListener('click', () => startRound(scopeIds));

window.addEventListener('storage', event => {
  if (!round || (event.key !== roundStorageKey(scope) && event.key !== null)) return;
  round = loadRound(scope, scopeIds) || createRound(scopeIds);
  render(false);
});

try {
  bank = await loadBank();
  select.replaceChildren();
  addScope(0, '전체 랜덤', bank.reduce((total, ch) => total + ch.questions.length, 0));
  for (const ch of bank) {
    addScope(ch.id, ch.title, ch.questions.length);
    for (const q of ch.questions) questions.set(q.id, { chapter: ch.title, q });
  }
  select.disabled = false;
  const last = loadScope();
  start(bank.some(ch => ch.id === last) ? last : 0);
  watchCardWidth();
} catch (error) {
  byId('message').textContent = '문제를 불러오지 못했습니다. 페이지를 새로고침해 주세요. ' + error.message;
}

