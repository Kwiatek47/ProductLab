#!/usr/bin/env node
// Ticket dependency graph for ProductLab.
// Reads the headers of docs/plans/tickets/T*.md and the status of docs/specs/NNN-*.md.
// Usage, from the repository root:
//   node .claude/skills/to-tickets/dag.mjs check    validate the graph, exit 1 on error
//   node .claude/skills/to-tickets/dag.mjs report   statuses, ready list, longest chain, top unblockers
//   node .claude/skills/to-tickets/dag.mjs ready    ids of tickets an agent can start now
//   node .claude/skills/to-tickets/dag.mjs sync     rewrite generated blocks in docs/plans/execution-plan.md
//   node .claude/skills/to-tickets/dag.mjs table | mermaid   print one generated block

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const TICKETS = join(ROOT, 'docs/plans/tickets');
const SPECS = join(ROOT, 'docs/specs');
const PLAN = join(ROOT, 'docs/plans/execution-plan.md');

const TYPES = ['AFK', 'HITL'];
const STATUSES = ['todo', 'in-progress', 'in-review', 'done'];
const REQUIRED = ['id', 'title', 'type', 'status', 'wave', 'group', 'blocked_by', 'specs'];

function parseHeader(text, file) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) throw new Error(`${file}: missing header between --- lines`);
  const out = {};
  for (const raw of m[1].split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf(':');
    if (i < 0) throw new Error(`${file}: bad header line "${line}"`);
    const key = line.slice(0, i).trim();
    const val = line.slice(i + 1).trim();
    const unquote = (s) => s.trim().replace(/^["']|["']$/g, '');
    if (val.startsWith('[')) {
      if (!val.endsWith(']')) throw new Error(`${file}: list for "${key}" must be on one line`);
      const inner = val.slice(1, -1).trim();
      out[key] = inner ? inner.split(',').map(unquote).filter(Boolean) : [];
    } else {
      out[key] = unquote(val);
    }
  }
  return out;
}

function loadTickets() {
  if (!existsSync(TICKETS)) return [];
  return readdirSync(TICKETS)
    .filter((f) => /^T\d+.*\.md$/.test(f))
    .sort()
    .map((f) => ({ file: f, ...parseHeader(readFileSync(join(TICKETS, f), 'utf8'), f) }));
}

const specCache = new Map();
function specStatus(num) {
  if (specCache.has(num)) return specCache.get(num);
  let status = 'missing';
  if (existsSync(SPECS)) {
    const f = readdirSync(SPECS).find((n) => n.startsWith(`${num}-`) && n.endsWith('.md'));
    if (f) {
      const m = readFileSync(join(SPECS, f), 'utf8').match(/Status:\s*`([a-z]+)`/);
      status = m ? m[1] : 'unknown';
    }
  }
  specCache.set(num, status);
  return status;
}

function validate(tickets) {
  const errors = [];
  const byId = new Map();
  for (const t of tickets) {
    for (const k of REQUIRED) if (t[k] === undefined) errors.push(`${t.file}: missing "${k}"`);
    if (!t.file.startsWith(`${t.id}-`)) errors.push(`${t.file}: file name must start with "${t.id}-"`);
    if (byId.has(t.id)) errors.push(`${t.file}: duplicate id ${t.id}`);
    if (!TYPES.includes(t.type)) errors.push(`${t.file}: type must be one of ${TYPES.join(', ')}`);
    if (!STATUSES.includes(t.status)) errors.push(`${t.file}: status must be one of ${STATUSES.join(', ')}`);
    if (Number.isNaN(Number(t.wave))) errors.push(`${t.file}: wave must be a number`);
    t.blocked_by = t.blocked_by ?? [];
    t.specs = t.specs ?? [];
    t.stories = t.stories ?? [];
    byId.set(t.id, t);
  }
  for (const t of tickets) {
    for (const d of t.blocked_by) {
      if (d === t.id) errors.push(`${t.id}: depends on itself`);
      else if (!byId.has(d)) errors.push(`${t.id}: unknown dependency ${d}`);
      else {
        const dep = byId.get(d);
        if (Number(dep.wave) > Number(t.wave))
          errors.push(`${t.id}: wave ${t.wave} comes before wave ${dep.wave} of its dependency ${d}`);
        else if (Number(dep.wave) === Number(t.wave) && dep.group === t.group)
          errors.push(`${t.id}: depends on ${d} in the same group ${t.group}; a group runs in parallel, so use a later group`);
        else if (Number(dep.wave) === Number(t.wave) && dep.group > t.group)
          errors.push(`${t.id}: group ${t.group} comes before group ${dep.group} of its dependency ${d} in wave ${t.wave}; inside one wave a dependency must sit in an earlier group`);
      }
    }
    for (const s of t.specs) if (specStatus(s) === 'missing') errors.push(`${t.id}: spec ${s} not found in docs/specs/`);
  }
  const order = topoOrder(tickets, byId);
  if (order.length !== tickets.length) {
    const stuck = tickets.filter((t) => !order.includes(t)).map((t) => t.id);
    errors.push(`cycle among: ${stuck.join(', ')}`);
  }
  return { errors, byId, order };
}

function topoOrder(tickets, byId) {
  const indeg = new Map(tickets.map((t) => [t.id, t.blocked_by.filter((d) => byId.has(d)).length]));
  const queue = tickets.filter((t) => indeg.get(t.id) === 0);
  const order = [];
  while (queue.length) {
    const t = queue.shift();
    order.push(t);
    for (const u of tickets) {
      if (!u.blocked_by.includes(t.id)) continue;
      indeg.set(u.id, indeg.get(u.id) - 1);
      if (indeg.get(u.id) === 0) queue.push(u);
    }
  }
  return order;
}

function blocksOf(id, tickets) {
  return tickets.filter((t) => t.blocked_by.includes(id)).map((t) => t.id);
}

function shown(t, byId) {
  if (t.status === 'done') return { label: 'Done', reason: '' };
  if (t.status === 'in-review') return { label: 'In Review', reason: '' };
  if (t.status === 'in-progress') return { label: 'In Progress', reason: '' };
  const open = t.blocked_by.filter((d) => byId.get(d)?.status !== 'done');
  if (open.length) return { label: 'Blocked', reason: `waits for ${open.join(', ')}` };
  const specs = t.specs.filter((s) => !['approved', 'implemented'].includes(specStatus(s)));
  if (specs.length) return { label: 'Blocked', reason: `spec ${specs.join(', ')} not approved` };
  if (t.type === 'HITL') return { label: 'HITL', reason: 'needs the author' };
  return { label: 'Ready', reason: '' };
}

function longestChain(order, byId) {
  const best = new Map();
  for (const t of order) {
    let prev = null;
    for (const d of t.blocked_by) {
      if (!best.has(d)) continue;
      if (!prev || best.get(d).length > prev.length) prev = best.get(d);
    }
    best.set(t.id, prev ? [...prev, t.id] : [t.id]);
  }
  let chain = [];
  for (const c of best.values()) if (c.length > chain.length) chain = c;
  return chain;
}

function descendants(id, tickets) {
  const seen = new Set();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop();
    for (const b of blocksOf(cur, tickets)) if (!seen.has(b)) { seen.add(b); stack.push(b); }
  }
  return seen;
}

function table(tickets, byId) {
  const rows = [
    '| Ticket | Title | User stories | Type | Blocked by | Blocks | Wave | Group | Status |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  for (const t of tickets) {
    const blocks = blocksOf(t.id, tickets);
    rows.push(`| [${t.id}](tickets/${t.file}) | ${t.title} | ${t.stories.join(', ') || '-'} | ${t.type} | ${t.blocked_by.join(', ') || '-'} | ${blocks.join(', ') || '-'} | ${t.wave} | ${t.group} | ${shown(t, byId).label} |`);
  }
  return rows.join('\n');
}

const CLASS = { Done: 'done', Ready: 'ready', Blocked: 'blocked', 'In Progress': 'progress', 'In Review': 'review', HITL: 'hitl' };

function waveName(w, max) {
  if (w === 0) return 'Wave 0 · Foundation';
  if (w === 1) return 'Wave 1 · Tracer bullet';
  if (w === max) return `Wave ${w} · System verification`;
  return `Wave ${w}`;
}

function mermaid(tickets, byId) {
  const max = Math.max(...tickets.map((t) => Number(t.wave)));
  const lines = ['```mermaid', 'graph LR'];
  const waves = [...new Set(tickets.map((t) => Number(t.wave)))].sort((a, b) => a - b);
  for (const w of waves) {
    lines.push(`  subgraph W${w}["${waveName(w, max)}"]`);
    for (const t of tickets.filter((x) => Number(x.wave) === w)) {
      const label = `${t.id} ${t.title.replace(/"/g, "'")}${t.type === 'HITL' ? ' · HITL' : ''}${t.integration ? ` · ${t.integration.split(' ')[0]}` : ''}`;
      lines.push(t.integration ? `    ${t.id}[["${label}"]]` : `    ${t.id}["${label}"]`);
    }
    lines.push('  end');
  }
  for (const t of tickets) for (const d of t.blocked_by) lines.push(`  ${d} --> ${t.id}`);
  lines.push(
    '  classDef done fill:#D1FADF,stroke:#039855,color:#054F31',
    '  classDef ready fill:#DBE4FF,stroke:#2448D8,color:#102A83',
    '  classDef blocked fill:#F2F4F7,stroke:#98A2B3,color:#344054',
    '  classDef progress fill:#FEF0C7,stroke:#DC6803,color:#7A2E0E',
    '  classDef review fill:#EDE9FE,stroke:#7C3AED,color:#3B1A7A',
    '  classDef hitl fill:#FEE4E2,stroke:#D92D20,color:#7A271A',
  );
  const groups = {};
  for (const t of tickets) (groups[CLASS[shown(t, byId).label]] ??= []).push(t.id);
  for (const [cls, ids] of Object.entries(groups)) lines.push(`  class ${ids.join(',')} ${cls}`);
  lines.push('```');
  return lines.join('\n');
}

function replaceBlock(text, name, body) {
  const start = `<!-- dag:${name}:start -->`;
  const end = `<!-- dag:${name}:end -->`;
  const re = new RegExp(`${start}[\\s\\S]*?${end}`);
  if (!re.test(text)) throw new Error(`execution-plan.md: markers ${start} and ${end} not found`);
  return text.replace(re, `${start}\n${body}\n${end}`);
}

function main() {
  const cmd = process.argv[2] ?? 'report';
  const tickets = loadTickets();
  if (!tickets.length) { console.error('No tickets in docs/plans/tickets/.'); process.exit(1); }
  const { errors, byId, order } = validate(tickets);
  if (errors.length) {
    console.error(`${errors.length} error(s):`);
    for (const e of errors) console.error(`- ${e}`);
    process.exit(1);
  }
  if (cmd === 'check') {
    console.log(`OK: ${tickets.length} tickets, ${tickets.reduce((n, t) => n + t.blocked_by.length, 0)} dependencies, no cycles.`);
  } else if (cmd === 'ready') {
    for (const t of tickets) if (shown(t, byId).label === 'Ready') console.log(t.id);
  } else if (cmd === 'table') {
    console.log(table(tickets, byId));
  } else if (cmd === 'mermaid') {
    console.log(mermaid(tickets, byId));
  } else if (cmd === 'sync') {
    let text = readFileSync(PLAN, 'utf8');
    text = replaceBlock(text, 'mermaid', mermaid(tickets, byId));
    text = replaceBlock(text, 'table', table(tickets, byId));
    writeFileSync(PLAN, text);
    console.log('Updated docs/plans/execution-plan.md.');
  } else if (cmd === 'report') {
    for (const t of tickets) {
      const s = shown(t, byId);
      console.log(`${t.id.padEnd(4)} ${s.label.padEnd(11)} ${t.title}${s.reason ? `  (${s.reason})` : ''}`);
    }
    const chain = longestChain(order, byId);
    console.log(`\nLongest chain (${chain.length} tickets): ${chain.join(' -> ')}`);
    const top = tickets
      .map((t) => ({ id: t.id, direct: blocksOf(t.id, tickets).length, all: descendants(t.id, tickets).size }))
      .filter((x) => x.all > 0)
      .sort((a, b) => b.all - a.all || b.direct - a.direct)
      .slice(0, 5);
    console.log('Unblocks the most: ' + top.map((x) => `${x.id} (${x.direct} direct, ${x.all} total)`).join(', '));
  } else {
    console.error(`Unknown command "${cmd}". Use check, report, ready, table, mermaid or sync.`);
    process.exit(1);
  }
}

main();
