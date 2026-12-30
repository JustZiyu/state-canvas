'use strict';

// Plain scripts also work on file:// URLs. The same core runs in Node's test runner.
const DFA = (() => {
  const examples = [
    {
      name: '以 01 结尾',
      note: '最后两个字符依次为 0 和 1 时接受。试试只输入一个 1。',
      word: '100101',
      definition: `0 1
>q0 q1 q0
 q1 q1 q2
*q2 q1 q3
 q3 q1 q3`
    },
    {
      name: '奇数个 1',
      note: '只看 1 出现的次数。改变 0 的个数，结果会变吗？',
      word: '110010',
      definition: `0 1
>q0 q3 q1
*q1 q2 q0
*q2 q1 q3
 q3 q0 q2
 q4 q4 q4`
    },
    {
      name: '包含连续的 aa',
      note: '一旦读到相邻的两个 a，后面再输入多少个 b 都会接受。',
      word: 'abaabb',
      definition: `a b
>q0 q1 q0
 q1 q2 q0
*q2 q2 q2`
    },
    {
      name: '二进制整除 3',
      note: '从左到右读入二进制数。状态下标是当前余数，空串按 0 处理。',
      word: '1101',
      definition: `0 1
>*q0 q0 q1
  q1 q2 q0
  q2 q1 q2`
    }
  ];

  function parse(source) {
    const rows = source.trim().split(/\r?\n/).filter(s => s.trim()).map(s => s.trim().split(/\s+/));
    if (rows.length < 2) throw Error('请填写字母表和至少一行状态。');
    const alphabet = rows.shift();
    if (alphabet.length > 3 || alphabet.some(x => [...x].length !== 1 || /[ε\p{Cc}\p{Cf}\p{Cs}]/u.test(x))) {
      throw Error('字母表需要 1–3 个单字符，用空格分开。ε 保留给空串。');
    }
    if (new Set(alphabet).size !== alphabet.length) throw Error('字母表有重复字符。');
    if (rows.length > 6) throw Error('为保持图形清晰，最多可定义 6 个状态。');

    const states = [];
    let start;
    const accept = new Set();
    const delta = new Map();
    for (const [label, ...targets] of rows) {
      const match = /^(>?\*?|\*>)([A-Za-z][A-Za-z0-9_]{0,3})$/.exec(label);
      if (!match) throw Error(`状态名「${label}」无效。请用字母开头的 1–4 位字母、数字或下划线。`);
      const [, marks, state] = match;
      if (delta.has(state)) throw Error(`状态 ${state} 重复定义。`);
      if (targets.length !== alphabet.length) {
        throw Error(`请给 ${state} 填写 ${alphabet.length} 个目标状态，各对应一个字符。`);
      }
      if (marks.includes('>')) {
        if (start) throw Error('只能标记一个初态。');
        start = state;
      }
      if (marks.includes('*')) accept.add(state);
      states.push(state);
      delta.set(state, new Map(alphabet.map((a, i) => [a, targets[i]])));
    }
    if (!start) throw Error('请用 > 标记一个初态。');
    for (const [state, transitions] of delta) {
      for (const target of transitions.values()) {
        if (!delta.has(target)) throw Error(`${state} 指向了未定义的状态「${target}」。`);
      }
    }
    return { alphabet, states, start, accept, delta };
  }

  function run(machine, input) {
    const letters = [...input];
    const path = [machine.start];
    for (const [i, symbol] of letters.entries()) {
      if (!machine.alphabet.includes(symbol)) {
        throw Error(`第 ${i + 1} 个字符「${symbol}」不在字母表中。`);
      }
      path.push(machine.delta.get(path.at(-1)).get(symbol));
    }
    return { letters, path, accepted: machine.accept.has(path.at(-1)) };
  }

  function minimize({ states, start, accept, alphabet, delta }) {
    // Following transitions while iterating the growing Set visits exactly the reachable states.
    const seen = new Set([start]);
    for (const s of seen) {
      for (const target of delta.get(s).values()) seen.add(target);
    }
    const removed = states.filter(s => !seen.has(s));
    const reachable = states.filter(s => seen.has(s));
    let groups = [false, true].map(flag => reachable.filter(s => accept.has(s) === flag))
      .filter(group => group.length);

    // Refine by the destination block for each symbol until no block splits.
    const rounds = [groups];
    while (true) {
      const block = new Map(groups.flatMap((group, i) => group.map(s => [s, i])));
      const next = groups.flatMap(group => {
        const parts = new Map();
        for (const s of group) {
          const key = alphabet.map(a => block.get(delta.get(s).get(a))).join(',');
          if (!parts.has(key)) parts.set(key, []);
          parts.get(key).push(s);
        }
        return [...parts.values()];
      });
      if (groups.length === next.length) break;
      rounds.push(next);
      groups = next;
    }

    // Give the start block the first name, then keep the definition order.
    const order = [start, ...states.filter(s => s !== start)];
    const blocks = [...groups].sort((a, b) =>
      order.findIndex(s => a.includes(s)) - order.findIndex(s => b.includes(s)));
    const names = blocks.map((_, i) => `M${i}`);
    const alias = new Map(blocks.flatMap((group, i) => group.map(s => [s, names[i]])));
    const transitions = new Map(blocks.map(([s], i) => [
      names[i], new Map(alphabet.map(a => [a, alias.get(delta.get(s).get(a))]))
    ]));
    const machine = {
      alphabet, states: names, start: alias.get(start),
      accept: new Set(reachable.filter(s => accept.has(s)).map(s => alias.get(s))),
      delta: transitions
    };
    return { machine, blocks, removed, rounds };
  }

  // Breadth-first traversal of pairs gives a shortest distinguishing suffix.
  function distinguish({ alphabet, accept, delta }, first, second) {
    if (!delta.has(first) || !delta.has(second)) throw Error('比较的状态必须已定义。');
    const queue = [{ left: first, right: second, suffix: '' }];
    const visited = new Set();
    for (const pair of queue) {
      const { left, right, suffix } = pair;
      if (accept.has(left) !== accept.has(right)) return pair;
      const key = [left, right].sort().join('/');
      if (left === right || visited.has(key)) continue;
      visited.add(key);
      for (const a of alphabet) {
        queue.push({ left: delta.get(left).get(a), right: delta.get(right).get(a), suffix: suffix + a });
      }
    }
    return null;
  }

  return { parse, run, minimize, distinguish, examples };
})();

if (typeof module !== 'undefined') module.exports = DFA;
