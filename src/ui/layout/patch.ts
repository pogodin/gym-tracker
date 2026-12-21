// Minimal JSON Patch (RFC 6902: add, remove, replace, move, copy, test) for AI layout operations.
export type PatchOp =
  | { op: 'add' | 'replace' | 'test'; path: string; value: unknown }
  | { op: 'remove'; path: string }
  | { op: 'move' | 'copy'; from: string; path: string };

const parsePointer = (p: string): string[] => {
  if (p === '') return [];
  if (!p.startsWith('/')) throw new Error(`bad path ${p}`);
  return p.slice(1).split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
};

type Container = Record<string, unknown> | unknown[];

function parentOf(doc: unknown, tokens: string[]): { parent: Container; key: string } {
  let node = doc as Container;
  for (const t of tokens.slice(0, -1)) {
    const next = Array.isArray(node) ? node[Number(t)] : (node as Record<string, unknown>)[t];
    if (next === null || typeof next !== 'object') throw new Error(`path not found: /${tokens.join('/')}`);
    node = next as Container;
  }
  return { parent: node, key: tokens[tokens.length - 1] };
}

function get(doc: unknown, path: string): unknown {
  let node = doc;
  for (const t of parsePointer(path)) {
    if (node === null || typeof node !== 'object') throw new Error(`path not found: ${path}`);
    node = Array.isArray(node) ? node[Number(t)] : (node as Record<string, unknown>)[t];
  }
  if (node === undefined) throw new Error(`path not found: ${path}`);
  return node;
}

function index(arr: unknown[], key: string, forAdd: boolean): number {
  if (forAdd && key === '-') return arr.length;
  const i = Number(key);
  if (!Number.isInteger(i) || i < 0 || i > arr.length - (forAdd ? 0 : 1)) throw new Error(`bad index ${key}`);
  return i;
}

function add(doc: unknown, path: string, value: unknown) {
  const { parent, key } = parentOf(doc, parsePointer(path));
  if (Array.isArray(parent)) parent.splice(index(parent, key, true), 0, value);
  else parent[key] = value;
}

function remove(doc: unknown, path: string): unknown {
  const { parent, key } = parentOf(doc, parsePointer(path));
  if (Array.isArray(parent)) return parent.splice(index(parent, key, false), 1)[0];
  if (!(key in parent)) throw new Error(`path not found: ${path}`);
  const old = parent[key];
  delete parent[key];
  return old;
}

/** Returns a new document; throws if any operation fails (the whole patch is rejected). */
export function applyPatch<T>(doc: T, ops: PatchOp[]): T {
  const out = structuredClone(doc);
  for (const op of ops) {
    if (op.path === '') throw new Error('cannot replace the whole document');
    switch (op.op) {
      case 'add': add(out, op.path, structuredClone(op.value)); break;
      case 'remove': remove(out, op.path); break;
      case 'replace': remove(out, op.path); add(out, op.path, structuredClone(op.value)); break;
      case 'move': add(out, op.path, remove(out, op.from)); break;
      case 'copy': add(out, op.path, structuredClone(get(out, op.from))); break;
      case 'test':
        if (JSON.stringify(get(out, op.path)) !== JSON.stringify(op.value)) throw new Error(`test failed at ${op.path}`);
        break;
      default: throw new Error(`unknown op ${(op as { op: string }).op}`);
    }
  }
  return out;
}
