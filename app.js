'use strict';

const $ = id => document.getElementById(id);
const examples = DFA.examples.slice();
const customIndex = examples.length;
let selected, original, result, machine, trace, timer, errorText;
let cursor = 0;

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

// Preserve the identifier as text for copying, even when its index is lowered.
function writeState(cell, state, prefix = '') {
  const indexed = /^([a-zA-Z])(\d+)$/.exec(state);
  if (indexed) {
    cell.append(prefix, indexed[1], element('sub', indexed[2]));
  } else {
    cell.textContent = prefix + state;
  }
}

function selectExample(index) {
  stop();
  selected = examples[index];
  $('example').value = index;
  $('title').textContent = selected.name;
  $('description').textContent = selected.note;
  $('word').value = selected.word;
  original = DFA.parse(selected.definition);
  result = DFA.minimize(original);
  document.querySelector('#original span').textContent = original.states.length;
  document.querySelector('#minimum span').textContent = result.machine.states.length;
  $('alphabet').textContent = `Σ = { ${original.alphabet.join(', ')} }`;
  showExplanation();
  cursor = 0;
  switchView(false);
}

function showExplanation() {
  const { machine: minimal, blocks, removed, rounds } = result;
  const merged = blocks.filter(group => group.length > 1);
  const changes = [];
  if (removed.length) changes.push(`移除不可达状态 ${removed.join('、')}`);
  for (const group of merged) changes.push(`合并 ${group.join('、')}`);
  $('summary').textContent = changes.length
    ? `${changes.join('，')}，得到 ${minimal.states.length} 个状态`
    : '所有状态均可达且彼此可区分，已是最小自动机';
  const lines = [
    element('p', removed.length ? `从初态出发无法到达 ${removed.join('、')}，先移除这些状态。`
      : '从初态出发可以到达所有状态，无需移除。'),
    element('p', '先按是否为终态分组。对同一组中的状态，如果读入相同字符后到达不同的组，就把它们分开。')
  ];
  rounds.forEach((groups, i) => {
    const line = element('p', i ? `第 ${i} 轮　` : '初始分组　');
    for (const group of groups) line.append(element('code', `{ ${group.join(', ')} }`));
    lines.push(line);
  });
  const final = element('p', '分组稳定后，每组对应一个新状态。　');
  blocks.forEach((group, i) => final.append(element('code', `${minimal.states[i]} = { ${group.join(', ')} }`)));
  $('steps').replaceChildren(...lines, final);

  $('compare').hidden = original.states.length < 2;
  for (const id of ['left', 'right']) {
    $(id).replaceChildren(...original.states.map(s => new Option(s, s)));
    $(id).onchange = compareStates;
  }
  $('right').selectedIndex = Math.min(1, original.states.length - 1);
  compareStates();
}

function compareStates() {
  const left = $('left').value, right = $('right').value;
  const pair = DFA.distinguish(original, left, right);
  if (!pair) {
    $('witness').textContent = left === right ? '两个选项指向同一状态。'
      : `${left} 与 ${right} 等价。从它们出发读入任意相同的后缀，接受结果都一致。`;
    return;
  }
  const outcome = s => `${s}（${original.accept.has(s) ? '接受' : '拒绝'}）`;
  $('witness').replaceChildren('最短区分串为 ', element('code', pair.suffix || 'ε'),
    `。读入后，${left} 到达 ${outcome(pair.left)}，${right} 到达 ${outcome(pair.right)}。`);
}

function switchView(minimal) {
  stop();
  machine = minimal ? result.machine : original;
  $('original').setAttribute('aria-pressed', !minimal);
  $('minimum').setAttribute('aria-pressed', minimal);
  const head = element('thead');
  const top = head.insertRow();
  for (const x of ['δ', ...machine.alphabet]) {
    const header = element('th', x);
    header.scope = 'col';
    top.append(header);
  }
  const body = element('tbody');
  for (const state of machine.states) {
    const row = body.insertRow();
    const prefix = (state === machine.start ? '→' : '') + (machine.accept.has(state) ? '*' : '');
    const header = element('th', '');
    writeState(header, state, prefix);
    header.scope = 'row';
    row.append(header);
    for (const target of machine.delta.get(state).values()) writeState(row.insertCell(), target);
  }
  $('table').replaceChildren(head, body);
  readInput();
}

function readInput() {
  stop();
  const word = $('word').value;
  $('empty').hidden = !word;
  errorText = '';
  try {
    trace = DFA.run(machine, word);
  } catch (error) {
    trace = DFA.run(machine, '');
    errorText = error.message;
  }
  const tape = $('tape');
  const path = $('path');
  tape.replaceChildren();
  path.replaceChildren();
  if (!trace.letters.length) tape.append(element('code', errorText ? '—' : 'ε'));
  for (const [i, symbol] of trace.letters.entries()) {
    const cell = element('button', symbol);
    cell.setAttribute('aria-label', `读到第 ${i + 1} 个字符 ${symbol}`);
    cell.onclick = () => seek(i + 1);
    tape.append(cell);
  }
  for (const [i, state] of trace.path.entries()) {
    if (i) path.append(element('span', trace.letters[i - 1], 'edge'));
    const cell = element('button', '');
    writeState(cell, state);
    cell.setAttribute('aria-label', `跳至第 ${i} 步，状态 ${state}`);
    cell.onclick = () => seek(i);
    path.append(cell);
  }
  render();
}

function reveal(container, node) {
  if (!node) return;
  const x = node.getBoundingClientRect().left - container.getBoundingClientRect().left;
  if (x + node.offsetWidth > container.clientWidth || x < 0) {
    container.scrollLeft += x - (container.clientWidth - node.offsetWidth) / 2;
  }
}

function render() {
  const { letters, path, accepted } = trace;
  const current = path[cursor];
  const previous = path[cursor - 1];
  const symbol = letters[cursor - 1];
  const finished = cursor === letters.length;
  $('graph').replaceChildren(drawGraph(machine, current, previous, symbol));
  $('counter').textContent = `第 ${cursor} / ${letters.length} 步`;
  $('restart').disabled = $('back').disabled = cursor === 0;
  $('forward').disabled = finished;
  $('toggle').disabled = letters.length === 0;
  document.querySelector('#toggle span').textContent = timer ? '暂停' : finished && letters.length ? '重播' : '运行';
  document.querySelector('#toggle use').setAttribute('href', timer ? '#pause' : '#play');

  let verdict, type, hint;
  if (errorText) {
    [verdict, type, hint] = ['输入有误', 'reject', errorText];
  } else if (finished) {
    [verdict, type] = accepted ? ['接受', 'accept'] : ['拒绝', 'reject'];
    hint = `${letters.length ? '读取完毕' : '空串 ε 无需转移'}，${current} ${accepted ? '是' : '不是'}终态。`;
  } else {
    [verdict, type] = timer ? ['运行中', 'progress'] : cursor ? ['已暂停', 'progress'] : ['待运行', ''];
    hint = cursor ? `δ(${previous}, ${symbol}) = ${current}，下一个字符为 ${letters[cursor]}。` : '点击字符可直接跳转到对应步骤。';
  }
  $('verdict').textContent = verdict;
  $('verdict').className = type;
  $('hint').textContent = hint;
  $('hint').className = errorText ? 'error' : '';
  [...$('tape').children].forEach((cell, i) => {
    cell.className = i < cursor ? 'done' : i === cursor && !finished ? 'next' : '';
  });
  [...$('path').children].forEach((node, i) => {
    node.classList.toggle('done', i < 2 * cursor);
    node.classList.toggle('hot', i === 2 * cursor - 1);
    if (i === 2 * cursor) node.setAttribute('aria-current', 'step');
    else node.removeAttribute('aria-current');
  });
  reveal($('tape'), $('tape').children[Math.min(cursor, letters.length - 1)]);
  reveal($('path'), $('path').children[2 * cursor]);
  for (const [i, row] of [...$('table').tBodies[0].rows].entries()) {
    row.classList.toggle('current', machine.states[i] === current);
    for (const [j, cell] of [...row.cells].entries()) {
      cell.classList.toggle('used', j > 0 && machine.states[i] === previous && machine.alphabet[j - 1] === symbol);
    }
  }
}

function stop() {
  clearInterval(timer);
  timer = null;
}

function seek(step) {
  stop();
  cursor = Math.max(0, Math.min(step, trace.letters.length));
  render();
}

function togglePlayback() {
  if (!trace.letters.length) return;
  if (timer) {
    stop();
  } else {
    if (cursor === trace.letters.length) cursor = 0;
    timer = setInterval(() => {
      cursor++;
      if (cursor === trace.letters.length) stop();
      render();
    }, 850);
  }
  render();
}

$('word').oninput = () => { cursor = 0; readInput(); };
$('word').onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing) togglePlayback();
};
$('empty').onclick = () => {
  $('word').value = '';
  $('word').oninput();
  $('word').focus();
};
$('restart').onclick = () => seek(0);
$('back').onclick = () => seek(cursor - 1);
$('forward').onclick = () => seek(cursor + 1);
$('toggle').onclick = togglePlayback;
$('original').onclick = () => switchView(false);
$('minimum').onclick = () => switchView(true);
document.addEventListener('keydown', event => {
  if ($('editor').open || event.target.matches('input, textarea, select') ||
      event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.key === 'ArrowLeft') seek(cursor - 1);
  else if (event.key === 'ArrowRight') seek(cursor + 1);
  else if (event.key === ' ' && !event.target.matches('button, summary')) togglePlayback();
  else return;
  event.preventDefault();
});

$('openEditor').onclick = () => {
  seek(cursor);
  $('source').value = selected.definition;
  $('error').textContent = '';
  $('editor').showModal();
};
$('cancel').onclick = $('closeEditor').onclick = () => $('editor').close();
$('definition-form').onsubmit = event => {
  event.preventDefault();
  const definition = $('source').value.trim();
  let custom;
  try {
    custom = DFA.parse(definition);
  } catch (error) {
    $('error').textContent = error.message;
    return;
  }
  const word = [...$('word').value].every(x => custom.alphabet.includes(x)) ? $('word').value : '';
  const name = '自定义自动机';
  examples[customIndex] = { definition, name, word, note: '当前定义仅在本页保留。再次编辑可查看或复制规则。' };
  if ($('example').options.length === customIndex) $('example').add(new Option(name, customIndex));
  $('editor').close();
  selectExample(customIndex);
};

$('download').onclick = () => {
  const graph = $('graph').firstElementChild.cloneNode(true);
  graph.setAttribute('width', 1440);
  graph.setAttribute('height', 776);
  const source = new XMLSerializer().serializeToString(graph);
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `state-canvas-${machine === original ? 'dfa' : 'minimal'}-${cursor}.svg`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

examples.forEach(({ name }, i) => $('example').add(new Option(name, i)));
$('example').onchange = () => selectExample($('example').selectedIndex);
selectExample(0);
