import { test } from "node:test";
import assert from "node:assert/strict";
import { balances, parseAmount, settle } from "../lib/money.ts";
import type { Expense } from "../lib/types.ts";

const e = (converted: number, paidBy: string, o: Partial<Expense> = {}): Expense => ({ id: "x", title: "x", category: "otros", amount: converted, currency: "EUR", converted, date: "2027-01-01", planned: false, paidBy, ...o });

test("reparto: suma cero incluso con céntimos indivisibles", () => {
  const b = balances([e(100, "A"), e(0.05, "B")], ["A", "B", "C"]);
  assert.equal([...b.values()].reduce((x, y) => x + y, 0), 0);
  const pays = settle(b);
  assert.ok(pays.every((p) => p.to === "A"));
  assert.equal(pays.reduce((s, p) => s + Math.round(p.amount * 100), 0), b.get("A"));
});
test("reparto: ignora previsiones y a quien ya no está", () => {
  assert.deepEqual([...balances([e(50, "A", { planned: true }), e(9, "Z")], ["A", "B"]).values()], [0, 0]);
});
test("importes en formato español e inglés", () => {
  const c: [string, number][] = [["12,5", 12.5], ["1.234,50", 1234.5], ["1,234.50", 1234.5], ["1200", 1200], ["1.200", 1200], ["0.99", 0.99], ["1.234.567", 1234567], ["", 0]];
  for (const [s, n] of c) assert.equal(parseAmount(s), n, s);
});
