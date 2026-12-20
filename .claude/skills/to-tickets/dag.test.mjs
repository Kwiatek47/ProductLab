// Tests of dag.mjs. Run from the repository root:
//   node --test .claude/skills/to-tickets/dag.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const SCRIPT = join(import.meta.dirname, 'dag.mjs');

function ticket(id, group, blockedBy) {
  const wave = group.match(/^W(\d+)-/)[1];
  return [
    '---',
    `id: ${id}`,
    `title: Ticket ${id}`,
    'type: AFK',
    'status: todo',
    `wave: ${wave}`,
    `group: ${group}`,
    `blocked_by: [${blockedBy.join(', ')}]`,
    'specs: ["001"]',
    '---',
    '',
  ].join('\n');
}

function check(tickets) {
  const root = mkdtempSync(join(tmpdir(), 'dag-test-'));
  try {
    mkdirSync(join(root, 'docs/plans/tickets'), { recursive: true });
    mkdirSync(join(root, 'docs/specs'), { recursive: true });
    writeFileSync(join(root, 'docs/specs/001-x.md'), 'Status: `approved`\n');
    for (const [id, group, deps] of tickets) {
      writeFileSync(join(root, `docs/plans/tickets/${id}-x.md`), ticket(id, group, deps));
    }
    return spawnSync(process.execPath, [SCRIPT, 'check'], { cwd: root, encoding: 'utf8' });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('accepts a dependency in an earlier group of the same wave', () => {
  const r = check([['T01', 'W1-A', []], ['T02', 'W1-B', ['T01']]]);
  assert.equal(r.status, 0, r.stderr);
});

test('accepts a dependency in an earlier wave', () => {
  const r = check([['T01', 'W1-B', []], ['T02', 'W2-A', ['T01']]]);
  assert.equal(r.status, 0, r.stderr);
});

test('rejects a dependency in the same group', () => {
  const r = check([['T01', 'W1-A', []], ['T02', 'W1-A', ['T01']]]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /T02: depends on T01 in the same group W1-A/);
});

test('rejects a dependency in a later group of the same wave', () => {
  const r = check([['T01', 'W1-B', []], ['T02', 'W1-A', ['T01']]]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /T02: group W1-A comes before group W1-B of its dependency T01 in wave 1/);
});

test('rejects a dependency in a later wave', () => {
  const r = check([['T01', 'W2-A', []], ['T02', 'W1-A', ['T01']]]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /T02: wave 1 comes before wave 2 of its dependency T01/);
});
