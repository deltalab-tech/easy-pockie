import type { Category } from '../types';
import { normalizeText } from './parse';

interface CategoryRule {
  type: 'expense' | 'income';
  categoryId: string;
  keywords: string[];
}

const RULES: CategoryRule[] = [
  { type: 'expense', categoryId: 'c-shopping', keywords: ['mercado livre', 'shopee', 'amazon', 'magalu', 'americanas', 'aliexpress', 'shopping', 'compra online'] },
  { type: 'expense', categoryId: 'c-groceries', keywords: ['supermercado', 'mercado', 'hortifruti', 'acougue', 'padaria', 'grocery', 'supermarket', 'carrefour', 'assai', 'atacadao', 'pao de acucar', 'extra '] },
  { type: 'expense', categoryId: 'c-restaurants', keywords: ['restaurante', 'ifood', 'rappi', 'uber eats', 'mcdonald', 'burger', 'pizzaria', 'lanchonete', 'restaurant', 'delivery', 'cafe', 'cafeteria', 'coffee', 'starbucks', 'bar '] },
  { type: 'expense', categoryId: 'c-food', keywords: ['alimentacao', 'food', 'comida', 'feira', 'padoca'] },
  { type: 'expense', categoryId: 'c-transport', keywords: ['uber', '99 ', ' taxi', 'cabify', 'posto', 'combustivel', 'gasolina', 'etanol', 'estacionamento', 'pedagio', 'metro', 'onibus', 'transporte', 'fuel', 'parking', 'toll', 'passagem de onibus'] },
  { type: 'expense', categoryId: 'c-housing', keywords: ['aluguel', 'condominio', 'iptu', 'moradia', 'rent', 'mortgage', 'imobiliaria'] },
  { type: 'expense', categoryId: 'c-utilities', keywords: ['energia', 'eletrica', ' luz', 'agua', 'gas ', 'internet', 'telefone', 'celular', 'vivo', 'claro', 'tim ', 'oi ', 'net ', 'electricity', 'water', 'utility', 'conta de'] },
  { type: 'expense', categoryId: 'c-clothing', keywords: ['roupa', 'calcado', 'tenis', 'zara', 'renner', 'riachuelo', 'clothing', 'shoes', 'moda'] },
  { type: 'expense', categoryId: 'c-health', keywords: ['farmacia', 'drogaria', 'medico', 'hospital', 'clinica', 'exame', 'dentista', 'pharmacy', 'health', 'droga'] },
  { type: 'expense', categoryId: 'c-entertainment', keywords: ['cinema', 'netflix', 'spotify', 'streaming', 'ingresso', 'show', 'teatro', 'game', 'concert', 'disney', 'hbo', 'prime video'] },
  { type: 'expense', categoryId: 'c-education', keywords: ['curso', 'escola', 'faculdade', 'universidade', 'livro', 'udemy', 'alura', 'education', 'course', 'colegio'] },
  { type: 'expense', categoryId: 'c-travel', keywords: ['viagem', 'hotel', 'passagem', 'airbnb', 'booking', 'flight', 'travel', 'decolar', 'latam', 'gol ', 'azul '] },
  { type: 'expense', categoryId: 'c-pets', keywords: ['petshop', 'pet ', 'veterinario', 'racao', 'cobasi'] },
  { type: 'expense', categoryId: 'c-sports', keywords: ['academia', 'gym', 'esporte', 'natacao', 'smart fit', 'crossfit'] },
  { type: 'expense', categoryId: 'c-insurance', keywords: ['seguro', 'insurance', 'seguros'] },
  { type: 'expense', categoryId: 'c-bills', keywords: ['imposto', 'taxa', 'ipva', 'multa', 'licenciamento', 'tax'] },
  { type: 'expense', categoryId: 'c-gifts', keywords: ['presente', 'doacao', 'gift', 'donation'] },
  { type: 'income', categoryId: 'i-salary', keywords: ['salario', 'salary', 'folha', 'pagamento', 'payroll'] },
  { type: 'income', categoryId: 'i-refund', keywords: ['reembolso', 'estorno', 'refund', 'cashback', 'devolucao'] },
  { type: 'income', categoryId: 'i-investments', keywords: ['rendimento', 'dividendo', 'juros', 'investment', 'dividend', 'interest', 'cdb', 'tesouro'] },
  { type: 'income', categoryId: 'i-freelance', keywords: ['freelance', 'freela', 'projeto', 'cliente'] },
  { type: 'income', categoryId: 'i-sales', keywords: ['venda', 'sale'] },
];

export function guessCategoryId(description: string, type: 'expense' | 'income', categories: Category[]): string | undefined {
  const text = ` ${normalizeText(description)} `;
  const available = new Set(categories.filter((category) => category.type === type).map((category) => category.id));
  for (const rule of RULES) {
    if (rule.type !== type || !available.has(rule.categoryId)) continue;
    if (rule.keywords.some((keyword) => text.includes(keyword))) return rule.categoryId;
  }
  return undefined;
}

export function fallbackCategoryId(type: 'expense' | 'income', categories: Category[]): string | undefined {
  const preferred = type === 'income' ? 'i-other' : 'c-other';
  if (categories.some((category) => category.id === preferred && category.type === type)) return preferred;
  return categories.find((category) => category.type === type)?.id;
}
