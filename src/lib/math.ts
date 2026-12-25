const OPERATORS = ['+', '−', '×', '÷'];
const KEY_OPERATOR_MAP: Record<string, string> = { '+': '+', '-': '−', '−': '−', '*': '×', '×': '×', '/': '÷', '÷': '÷' };

export function isOperatorKey(key: string): boolean {
  return key in KEY_OPERATOR_MAP;
}

export function pressKey(expression: string, key: string): string {
  if (key === 'C') return '';
  if (key === '⌫') return expression.slice(0, -1);
  if (key === '=') {
    const value = evaluateExpression(expression);
    if (value === null) return expression;
    return formatExpressionNumber(value);
  }
  if (isOperatorKey(key)) {
    const op = KEY_OPERATOR_MAP[key];
    if (expression === '') return '';
    const last = expression.slice(-1);
    if (OPERATORS.includes(last)) return expression.slice(0, -1) + op;
    if (last === '.') return expression.slice(0, -1) + op;
    return expression + op;
  }
  if (key === '.') {
    const lastNumber = expression.split(/[+−×÷]/).pop() ?? '';
    if (lastNumber.includes('.')) return expression;
    if (lastNumber === '') return expression === '' ? '0.' : expression + '0.';
    return expression + '.';
  }
  if (/^[0-9]$/.test(key)) {
    const lastNumber = expression.split(/[+−×÷]/).pop() ?? '';
    if (lastNumber === '0') return expression.slice(0, -1) + key;
    return expression + key;
  }
  return expression;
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
