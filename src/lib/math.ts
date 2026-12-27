const OPERATORS = ['+', '−', '×', '÷'];
const KEY_OPERATOR_MAP: Record<string, string> = { '+': '+', '-': '−', '−': '−', '*': '×', '×': '×', '/': '÷', '÷': '÷' };

export function isOperatorKey(key: string): boolean {
  return key in KEY_OPERATOR_MAP;
}

export interface TextSelection {
  start: number;
  end: number;
}

export function normalizeExpressionInput(raw: string): string {
  return raw
    .replace(/,/g, '.')
    .replace(/\*/g, '×')
    .replace(/\//g, '÷')
    .replace(/-/g, '−')
    .replace(/[^0-9.+−×÷]/g, '');
}

export function pressKeyAt(expression: string, key: string, selection?: TextSelection | null): { value: string; caret: number } {
  const length = expression.length;
  let start = selection ? Math.max(0, Math.min(length, selection.start)) : length;
  let end = selection ? Math.max(0, Math.min(length, selection.end)) : length;
  if (start > end) [start, end] = [end, start];
  const before = expression.slice(0, start);
  const after = expression.slice(end);
  if (key === 'C') return { value: '', caret: 0 };
  if (key === '⌫') {
    if (start !== end) return { value: before + after, caret: start };
    if (start === 0) return { value: expression, caret: 0 };
    return { value: expression.slice(0, start - 1) + after, caret: start - 1 };
  }
  if (key === '=') {
    const value = evaluateExpression(expression);
    if (value === null) return { value: expression, caret: end };
    const formatted = formatExpressionNumber(value);
    return { value: formatted, caret: formatted.length };
  }
  if (isOperatorKey(key)) {
    const op = KEY_OPERATOR_MAP[key];
    if (expression === '' || (before === '' && start === end)) return { value: expression, caret: end };
    if (start !== end) return { value: before + op + after, caret: start + op.length };
    const last = before.slice(-1);
    if (OPERATORS.includes(last) || last === '.') {
      return { value: before.slice(0, -1) + op + after, caret: start };
    }
    return { value: before + op + after, caret: start + op.length };
  }
  if (key === '.') {
    if (start !== end) return { value: before + '.' + after, caret: start + 1 };
    const opIndex = Math.max(...OPERATORS.map((op) => before.lastIndexOf(op)));
    const numStart = opIndex + 1;
    const nextOps = OPERATORS.map((op) => after.indexOf(op)).filter((index) => index >= 0);
    const nextOp = nextOps.length > 0 ? Math.min(...nextOps) : after.length;
    const number = expression.slice(numStart, end + nextOp);
    if (number.includes('.')) return { value: expression, caret: end };
    if (before === '' || OPERATORS.includes(before.slice(-1))) {
      return { value: before + '0.' + after, caret: start + 2 };
    }
    return { value: before + '.' + after, caret: start + 1 };
  }
  if (/^[0-9]$/.test(key)) {
    if (start !== end) return { value: before + key + after, caret: start + 1 };
    const opIndex = Math.max(...OPERATORS.map((op) => before.lastIndexOf(op)));
    const numStart = opIndex + 1;
    if (expression.slice(numStart, start) === '0') {
      return { value: expression.slice(0, start - 1) + key + after, caret: start };
    }
    return { value: before + key + after, caret: start + 1 };
  }
  return { value: expression, caret: end };
}

export function pressKey(expression: string, key: string, selection?: TextSelection | null): string {
  return pressKeyAt(expression, key, selection).value;
}

export function parseAmountInput(text: string): number {
  let clean = text.trim().replace(/\s/g, '');
  if (!clean) return Number.NaN;
  if (clean.includes(',')) {
    clean = clean.replace(/\./g, '').replace(',', '.');
  } else if ((clean.match(/\./g) ?? []).length > 1) {
    clean = clean.replace(/\./g, '');
  }
  if (!/^\d+(\.\d+)?$/.test(clean)) return Number.NaN;
  return Number(clean);
}

export function roundExpressionNumber(value: number): number {
  return Math.round((value + Number.EPSILON) * 1e8) / 1e8;
}

export function formatExpressionNumber(value: number): string {
  return String(roundExpressionNumber(value));
}

export function evaluateExpression(expression: string): number | null {
  if (!expression) return null;
  const tokens: Array<number | string> = [];
  let current = '';
  for (const char of expression) {
    if (/[0-9.]/.test(char)) {
      current += char;
    } else if (OPERATORS.includes(char)) {
      if (current === '' || current === '.') return null;
      const value = Number(current);
      if (!Number.isFinite(value)) return null;
      tokens.push(value);
      tokens.push(char);
      current = '';
    } else {
      return null;
    }
  }
  if (current === '' || current === '.') {
    if (tokens.length === 0) return null;
    tokens.pop();
  } else {
    const value = Number(current);
    if (!Number.isFinite(value)) return null;
    tokens.push(value);
  }
  if (tokens.length === 0) return null;

  const values: number[] = [tokens[0] as number];
  const ops: string[] = [];
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i] as string;
    const next = tokens[i + 1];
    if (typeof next !== 'number') return null;
    if (op === '×' || op === '÷') {
      const left = values.pop() as number;
      if (op === '÷' && next === 0) return null;
      values.push(op === '×' ? left * next : left / next);
    } else {
      ops.push(op);
      values.push(next);
    }
  }
  let result = values[0];
  for (let i = 0; i < ops.length; i++) {
    const right = values[i + 1];
    result = ops[i] === '+' ? result + right : result - right;
  }
  if (!Number.isFinite(result)) return null;
  return roundExpressionNumber(result);
}
