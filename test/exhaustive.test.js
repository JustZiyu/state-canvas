'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { parse, minimize } = require('../dfa.js');

// Two state languages disagree iff some reachable pair has different acceptance.
// This product search is independent of the partition refinement in minimize().
function equivalent(a, startA, b, startB) {
  const queue = [[startA, startB]];
  const visited = new Set();
  for (const [left, right] of queue) {
    const key = left + ':' + right;
    if (visited.has(key)) continue;
    visited.add(key);
    if (a.accept.has(left) !== b.accept.has(right)) return false;
    for (const symbol of a.alphabet) {
      queue.push([a.delta.get(left).get(symbol), b.delta.get(right).get(symbol)]);
    }
  }
  return true;
}

function* binaryMachines(size) {
  const states = Array.from({ length: size }, (_, i) => 'q' + i);
  // Store the two targets for each state as successive base-size digits.
  for (let n = 0; n < size ** (2 * size); n++) {
    let code = n;
    const edges = Array.from({ length: 2 * size }, () => {
      const state = states[code % size];
      code = Math.floor(code / size);
      return state;
    });
    for (let mask = 0; mask < 2 ** size; mask++) {
      const rows = states.map((state, i) => {
        const prefix = (i === 0 ? '>' : '') + (mask & (1 << i) ? '*' : '');
        return [prefix + state, edges[i * 2], edges[i * 2 + 1]].join(' ');
      });
      yield ['0 1', ...rows].join('\n');
    }
  }
}

test('穷举 5,898 个二元 DFA，最小化保留语言，结果中所有状态均可达且两两可区分', () => {
  let count = 0;
  for (const size of [1, 2, 3]) {
    for (const source of binaryMachines(size)) {
      const original = parse(source);
      const { machine } = minimize(original);
      assert.ok(equivalent(original, original.start, machine, machine.start), source);
      const reachable = new Set([machine.start]);
      for (const state of reachable) {
        for (const next of machine.delta.get(state).values()) reachable.add(next);
      }
      assert.deepEqual(reachable, new Set(machine.states), source);
      for (const [i, left] of machine.states.entries()) {
        for (const right of machine.states.slice(i + 1)) {
          assert.ok(!equivalent(machine, left, machine, right), source);
        }
      }
      count++;
    }
  }
  assert.equal(count, 5898);
});
