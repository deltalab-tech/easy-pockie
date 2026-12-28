const OPERATORS = ['+', '−', '×', '÷'];
const KEY_OPERATOR_MAP: Record<string, string> = { '+': '+', '-': '−', '−': '−', '*': '×', '×': '×', '/': '÷', '÷': '÷' };

export function isOperatorKey(key: string): boolean {
  return key in KEY_OPERATOR_MAP;
}

export interface TextSelection {
  start: number;
  end: number;
}

export interface AmountInputFormat {
  maxDecimals?: number;
  group?: string;
  decimal?: string;
}

function effectiveMaxDecimals(maxDecimals: number | undefined): number {
  return typeof maxDecimals === 'number' && Number.isFinite(maxDecimals) ? Math.max(0, Math.floor(maxDecimals)) : 8;
}

function isGroupSeparatorAt(text: string, index: number, group: string): boolean {
  if (!group || text[index] !== group) return false;
  const next = text.slice(index + 1, index + 4);
  if (!/^\d{3}$/.test(next)) return false;
  const after = text[index + 4];
  return after === undefined || !/\d/.test(after);
}

function knownGroupPositions(raw: string, previousDisplay: string | undefined, group: string): Set<number> {
  const positions = new Set<number>();
  if (!previousDisplay || !group) return positions;
  let prefix = 0;
  while (prefix < raw.length && prefix < previousDisplay.length && raw[prefix] === previousDisplay[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < raw.length - prefix &&
    suffix < previousDisplay.length - prefix &&
    raw[raw.length - 1 - suffix] === previousDisplay[previousDisplay.length - 1 - suffix]
  ) {
    suffix++;
  }
  const prevSuffixStart = previousDisplay.length - suffix;
  for (let prevIndex = 0; prevIndex < previousDisplay.length; prevIndex++) {
    if (previousDisplay[prevIndex] !== group) continue;
    let index: number;
    if (prevIndex < prefix) index = prevIndex;
    else if (prevIndex >= prevSuffixStart) index = raw.length - (previousDisplay.length - prevIndex);
    else continue;
    if (index >= 0 && index < raw.length && raw[index] === group) positions.add(index);
  }
  return positions;
}

function normalizeNumericSegment(
  segment: string,
  options: AmountInputFormat,
  allowOperators: boolean,
  knownGroups: Set<number> = new Set(),
  offset = 0,
): string {
  const maxDecimals = effectiveMaxDecimals(options.maxDecimals);
  const group = options.group ?? '';
  const decimal = options.decimal;
  let out = '';
  let hasDecimal = false;
  let discardFraction = false;
  let fractionDigits = 0;
  for (let index = 0; index < segment.length; index++) {
    const char = segment[index];
    if (/[0-9]/.test(char)) {
      if (discardFraction) continue;
      if (hasDecimal) {
        if (fractionDigits >= maxDecimals) continue;
        fractionDigits++;
      }
      out += char;
      continue;
    }
    if (char === group && (isGroupSeparatorAt(segment, index, group) || knownGroups.has(offset + index))) continue;
    if (char === '.' || char === ',' || (decimal && char === decimal)) {
      if (maxDecimals === 0) {
        discardFraction = true;
        continue;
      }
      if (hasDecimal) continue;
      hasDecimal = true;
      out += '.';
      continue;
    }
    if (allowOperators) {
      if (char === '*') out += '×';
      else if (char === '/') out += '÷';
      else if (char === '-' || char === '−') out += '−';
      else if (char === '+') out += '+';
      else if (char === '×' || char === '÷') out += char;
    }
  }
  return out;
}

export function normalizeAmountExpression(raw: string, options: AmountInputFormat = {}, previousDisplay?: string): string {
  const compact = raw.replace(/\s+/g, '');
  const normalizedOps = compact.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−');
  const knownGroups = knownGroupPositions(normalizedOps, previousDisplay, options.group ?? '');
  const parts = normalizedOps.split(/([+−×÷])/);
  let offset = 0;
  const output = parts
    .map((part) => {
      if (part === '+' || part === '−' || part === '×' || part === '÷') {
        offset += part.length;
        return part;
      }
      const normalized = normalizeNumericSegment(part, options, false, knownGroups, offset);
      offset += part.length;
      return normalized;
    })
    .join('');
  return output;
}

export function normalizeAmountNumberInput(raw: string, options: AmountInputFormat = {}, previousDisplay?: string): string {
  const compact = raw.replace(/\s+/g, '');
  const knownGroups = knownGroupPositions(compact, previousDisplay, options.group ?? '');
  return normalizeNumericSegment(compact, options, false, knownGroups, 0);
}

export function normalizeExpressionInput(raw: string): string {
  return raw
    .replace(/,/g, '.')
    .replace(/\*/g, '×')
    .replace(/\//g, '÷')
    .replace(/-/g, '−')
    .replace(/[^0-9.+−×÷]/g, '');
}

function groupIntegerDigits(digits: string, group: string): string {
  if (!group || digits.length <= 3) return digits;
  let out = '';
  for (let index = 0; index < digits.length; index++) {
    if (index > 0 && (digits.length - index) % 3 === 0) out += group;
    out += digits[index];
  }
  return out;
}

function formatSegment(segment: string, options: AmountInputFormat): string {
  const group = options.group ?? '';
  const decimal = options.decimal ?? '.';
  const dotIndex = segment.indexOf('.');
  const integer = dotIndex >= 0 ? segment.slice(0, dotIndex) : segment;
  const fraction = dotIndex >= 0 ? segment.slice(dotIndex + 1) : null;
  const grouped = groupIntegerDigits(integer, group);
  if (fraction === null) return grouped;
  return `${grouped}${decimal}${fraction}`;
}

export function formatAmountExpression(raw: string, options: AmountInputFormat = {}): string {
  const parts = raw.split(/([+−×÷])/);
  return parts.map((part) => (part === '+' || part === '−' || part === '×' || part === '÷' ? part : formatSegment(part, options))).join('');
}

export function rawCaretForDisplayCaret(
  display: string,
  displayCaret: number,
  options: AmountInputFormat = {},
  previousDisplay?: string,
): number {
  const group = options.group ?? '';
  const knownGroups = knownGroupPositions(display, previousDisplay, group);
  const target = Math.max(0, Math.min(display.length, displayCaret));
  let rawCount = 0;
  for (let index = 0; index < target; index++) {
    if (isGroupSeparatorAt(display, index, group) || knownGroups.has(index)) continue;
    rawCount++;
  }
  return rawCount;
}

export function displayCaretForRaw(raw: string, rawCaret: number, options: AmountInputFormat = {}): number {
  const target = Math.max(0, Math.min(raw.length, rawCaret));
  const group = options.group ?? '';
  const decimal = options.decimal ?? '.';
  let display = '';
  let rawIndex = 0;
  let caret = target === 0 ? 0 : null;
  const parts = raw.split(/([+−×÷])/);
  for (const part of parts) {
    if (part === '+' || part === '−' || part === '×' || part === '÷') {
      if (caret === null && rawIndex === target) caret = display.length;
      display += part;
      rawIndex++;
      if (caret === null && rawIndex === target) caret = display.length;
      continue;
    }
    const dotIndex = part.indexOf('.');
    const integer = dotIndex >= 0 ? part.slice(0, dotIndex) : part;
    const fraction = dotIndex >= 0 ? part.slice(dotIndex + 1) : null;
    for (let index = 0; index < integer.length; index++) {
      if (caret === null && rawIndex === target) caret = display.length;
      if (group && index > 0 && (integer.length - index) % 3 === 0) display += group;
      display += integer[index];
      rawIndex++;
    }
    if (fraction !== null) {
      if (caret === null && rawIndex === target) caret = display.length;
      display += decimal;
      rawIndex++;
      for (let index = 0; index < fraction.length; index++) {
        if (caret === null && rawIndex === target) caret = display.length;
        display += fraction[index];
        rawIndex++;
      }
    }
  }
  if (caret === null || target >= raw.length) caret = display.length;
  return Math.max(0, Math.min(display.length, caret));
}

function exceedsDecimals(expression: string, position: number, maxDecimals: number | undefined): boolean {
  if (maxDecimals === undefined) return false;
  const max = effectiveMaxDecimals(maxDecimals);
  const opBefore = Math.max(...OPERATORS.map((op) => expression.lastIndexOf(op, Math.max(0, position - 1))));
  const numStart = opBefore + 1;
  const nextOps = OPERATORS.map((op) => expression.indexOf(op, position)).filter((index) => index >= 0);
  const numEnd = nextOps.length > 0 ? Math.min(...nextOps) : expression.length;
  const segment = expression.slice(numStart, numEnd);
  const dotIndex = segment.indexOf('.');
  if (dotIndex < 0) return false;
  return segment.length - dotIndex - 1 > max;
}

export function pressKeyAt(expression: string, key: string, selection?: TextSelection | null, maxDecimals?: number): { value: string; caret: number } {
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
    if (maxDecimals !== undefined && effectiveMaxDecimals(maxDecimals) === 0) return { value: expression, caret: end };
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
    let result: { value: string; caret: number };
    if (start !== end) result = { value: before + key + after, caret: start + 1 };
    else {
      const opIndex = Math.max(...OPERATORS.map((op) => before.lastIndexOf(op)));
      const numStart = opIndex + 1;
      if (expression.slice(numStart, start) === '0') {
        result = { value: expression.slice(0, start - 1) + key + after, caret: start };
      } else {
        result = { value: before + key + after, caret: start + 1 };
      }
    }
    if (exceedsDecimals(result.value, start, maxDecimals)) return { value: expression, caret: end };
    return result;
  }
  return { value: expression, caret: end };
}

export function pressKey(expression: string, key: string, selection?: TextSelection | null, maxDecimals?: number): string {
  return pressKeyAt(expression, key, selection, maxDecimals).value;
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
