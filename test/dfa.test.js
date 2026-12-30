'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parse, run, minimize, distinguish, examples } = require('../dfa.js');

const ending = parse(examples[0].definition);

test('运行记录保留初态、每一步到达的状态和最终接受结果', () => {
  const result = run(ending, '01101');
  assert.deepEqual(result.letters, ['0', '1', '1', '0', '1']);
  assert.deepEqual(result.path, ['q0', 'q1', 'q2', 'q3', 'q1', 'q2']);
  assert.equal(result.accepted, true);
  assert.equal(run(ending, '011').accepted, false);
});

test('空串只取决于初态是否为终态', () => {
  assert.deepEqual(run(ending, ''), { letters: [], path: ['q0'], accepted: false });
  assert.equal(run(parse('x\n>*A A'), '').accepted, true);
});

test('支持 Windows 换行、乱序状态、非 ASCII 字符与 Unicode 码点定位', () => {
  const m = parse('雨 🌕\r\n\r\n *B A B \r\n >A  B A\r\n');
  assert.deepEqual(run(m, '🌕雨').path, ['A', 'A', 'B']);
  assert.throws(() => run(m, '🌕?'), /第 2 个字符/);
  assert.equal(minimize(m).machine.start, 'M0');
});

test('解析拒绝歧义、缺失及超出画布范围的定义', () => {
  const cases = [
    ['', /字母表/],
    ['a a\n>A A A', /重复字符/],
    ['xy\n>A A', /单字符/],
    ['ε\n>A A', /空串/],
    ['a b c d\n>A A A A A', /单字符/],
    ['a\nA A', /请用 > 标记/],
    ['a\n>A A\n>B B', /一个初态/],
    ['a\n>A A\n*A A', /重复定义/],
    ['a b\n>A A', /2 个目标/],
    ['a\n>A Z', /未定义/],
    ['a\n>0q 0q', /状态名/],
    ['a\n>A A\nB B\nC C\nD D\nE E\nF F\nG G', /6 个状态/]
  ];
  for (const [source, reason] of cases) assert.throws(() => parse(source), reason);
});

test('以 01 结尾示例合并 q0 和 q3，分组过程不会覆盖第一轮', () => {
  const result = minimize(ending);
  assert.deepEqual(result.blocks, [['q0', 'q3'], ['q1'], ['q2']]);
  assert.deepEqual(result.rounds, [
    [['q0', 'q1', 'q3'], ['q2']],
    [['q0', 'q3'], ['q1'], ['q2']]
  ]);
  assert.deepEqual(run(result.machine, '011').path, ['M0', 'M1', 'M2', 'M0']);
});

test('不可达状态单独移除，等价的可达状态予以合并', () => {
  const result = minimize(parse(examples[1].definition));
  assert.deepEqual(result.removed, ['q4']);
  assert.deepEqual(result.blocks, [['q0', 'q3'], ['q1', 'q2']]);
  assert.deepEqual([...result.machine.accept], ['M1']);
});

test('全终态与无终态都压缩到一个状态，语言仍不同', () => {
  for (const mark of ['*', '']) {
    const m = parse(`x\n>${mark}A B\n${mark}B A`);
    const tiny = minimize(m).machine;
    assert.equal(tiny.states.length, 1);
    assert.equal(run(tiny, 'xxx').accepted, Boolean(mark));
  }
});

test('四个示例的短输入均符合各自的语言定义', () => {
  const rules = [
    word => word.endsWith('01'),
    word => word.split('1').length % 2 === 0,
    word => word.includes('aa'),
    word => Number.parseInt(word || '0', 2) % 3 === 0
  ];
  examples.forEach(({ definition }, i) => {
    const original = parse(definition);
    const small = minimize(original).machine;
    const words = [''];
    for (const word of words) {
      if (word.length < 8) words.push(...original.alphabet.map(a => word + a));
      for (const m of [original, small]) assert.equal(run(m, word).accepted, rules[i](word), word);
    }
  });
});

test('区分串可为空，等价状态不存在区分串', () => {
  assert.equal(distinguish(ending, 'q0', 'q2').suffix, '');
  assert.equal(distinguish(ending, 'q0', 'q3'), null);
  assert.equal(distinguish(ending, 'q0', 'q0'), null);
  assert.throws(() => distinguish(ending, 'X', 'q1'), /已定义/);
});

test('广度优先搜索给出最短区分串并保留左右两端的到达状态', () => {
  const m = parse('a b\n>A B A\nB C B\nC D A\n*D D D');
  assert.deepEqual(distinguish(m, 'A', 'B'), { suffix: 'aa', left: 'C', right: 'D' });
  assert.deepEqual(distinguish(m, 'B', 'A'), { suffix: 'aa', left: 'D', right: 'C' });
});
