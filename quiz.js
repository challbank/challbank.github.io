import { loadBank } from './quiz-data.js';

const byId = id => document.getElementById(id);
const scopes = byId('scope-list');
const select = byId('scope-select');
const choices = byId('choices');
const action = byId('action');
const feedback = byId('feedback');
const questionPanel = byId('question');
const result = byId('result');

let bank = [];
let scope = 0;
let deck = [];
let cursor = 0;
let correct = 0;
let graded = 0;
let skipped = 0;

// Draw each question once per round. The four source choices retain their positions.
function shuffled(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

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
  const chapters = bank.filter(ch => !id || ch.id === id);
  deck = shuffled(chapters.flatMap(ch => ch.questions.map(q => ({ chapter: ch.title, q }))));
  cursor = correct = graded = skipped = 0;
  select.value = String(id);
  for (const btn of scopes.children) btn.setAttribute('aria-pressed', String(Number(btn.dataset.scope) === id));
  byId('mode-title').textContent = id ? '단원별 랜덤' : '전체 랜덤';
  byId('message').hidden = true;
  result.hidden = true;
  showQuestion(false);
}

function showStem(q) {
  const heading = byId('stem');
  const source = q.stem;
  heading.replaceChildren(document.createTextNode(q.label + ' '));
  const pattern = /!\[([^\]]*)\]\(\.\.\/(assets\/questions\/[\w-]+\.png)\)/g;
  let pos = 0;
  for (const m of source.matchAll(pattern)) {
    heading.append(document.createTextNode(source.slice(pos, m.index)));
    const img = document.createElement('img');
    img.src = new URL(m[2], import.meta.url).href;
    img.alt = m[1];
    heading.append(img);
    pos = m.index + m[0].length;
  }
  heading.append(document.createTextNode(source.slice(pos)));
}

function showQuestion(focus) {
  const { chapter, q } = deck[cursor];
  questionPanel.hidden = false;
  byId('counter').textContent = (cursor + 1) + ' / ' + deck.length;
  byId('progress').style.width = (100 * (cursor + 1) / deck.length) + '%';
  byId('chapter').textContent = chapter;
  showStem(q);
  choices.replaceChildren();
  for (const [idx, option] of q.choices.entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice';
    button.append(span('label', option.label), span('option-text', option.text.replace(/\\([~)])/g, '$1')));
    button.addEventListener('click', () => reveal(idx));
    choices.append(button);
  }
  feedback.hidden = true;
  feedback.textContent = '';
  action.textContent = cursor + 1 === deck.length ? '결과 보기' : '다음 문제 →';
  action.disabled = true;
  byId('skip').hidden = false;
  if (focus) byId('stem').focus({ preventScroll: true });
}

function reveal(picked) {
  const { q } = deck[cursor];
  const { choiceIndex, raw } = q.key;
  for (const button of choices.children) button.disabled = true;
  if (choiceIndex === null) {
    choices.children[picked].classList.add('ungraded-pick');
    feedback.dataset.state = 'ungraded';
    feedback.textContent = '원본 정답표 표기 ‘' + raw + '’ · 문항 번호나 답을 확정하기 어려워 채점에서 제외합니다.';
  } else {
    const isCorrect = picked === choiceIndex;
    graded++;
    if (isCorrect) correct++;
    feedback.dataset.state = isCorrect ? 'correct' : 'incorrect';
    choices.children[choiceIndex].classList.add('correct');
    if (!isCorrect) choices.children[picked].classList.add('incorrect');
    const answer = q.choices[choiceIndex];
    feedback.replaceChildren(
      isCorrect ? '정답입니다.' : '오답입니다.',
      document.createElement('br'),
      '정답은 ' + answer.label + ' ' + answer.text.replace(/\\([~)])/g, '$1')
    );
  }
  feedback.hidden = false;
  byId('skip').hidden = true;
  action.disabled = false;
  action.focus({ preventScroll: true });
}

function next() {
  cursor++;
  if (cursor < deck.length) {
    showQuestion(true);
    return;
  }
  questionPanel.hidden = true;
  result.hidden = false;
  byId('result-summary').textContent = '정답 ' + correct + '문항 · 오답 ' + (graded - correct) + '문항 · 건너뜀 ' + skipped + '문항 · 채점 제외 ' + (deck.length - graded - skipped) + '문항';
  byId('result-title').focus();
}

select.addEventListener('change', () => start(Number(select.value)));
action.addEventListener('click', next);
byId('skip').addEventListener('click', () => { skipped++; next(); });
byId('restart').addEventListener('click', () => start(scope));

try {
  bank = await loadBank();
  select.replaceChildren();
  addScope(0, '전체 랜덤', bank.reduce((total, ch) => total + ch.questions.length, 0));
  for (const ch of bank) addScope(ch.id, ch.title, ch.questions.length);
  select.disabled = false;
  start(0);
} catch (error) {
  byId('message').textContent = '문제를 불러오지 못했습니다. 페이지를 새로고침해 주세요. ' + error.message;
}

