/**
 * Add spending by hand, on the Library's Money page: what it was, how much,
 * the kind of spending and the day. For anyone whose bank Athena can't
 * connect to, or for cash a bank never sees. It's kept with the bank days
 * (POST /api/life/spending, lib/money.ts), so the month totals, the day's
 * money line, Ask and Regular payments all count it. Ask's spending card
 * opens it filled in from what was said (`start`), to change before Add.
 */

import "../styles/manual-entry.css";
import { h } from "../lib/dom";
import { icons } from "./icons";
import { openEditorSheet } from "./editor-sheet";
import { field, input, pickerInput, select } from "./fields";
import { showToast } from "./toast";
import { addSpending, CATEGORY_WORDS, money, type ManualPayment, type MoneyCategory } from "../db/life";
import { localToday } from "../lib/time";
import { parseAmount } from "../../../lib/manual-entry";
import { MONEY_CATEGORIES } from "../../../lib/day-types";
import { minorDigits, toMajor } from "../../../lib/capabilities/transactions";
import { locale as ownerLocale, ownerCurrency, regionChoices } from "../../../lib/region";

/** Starting values (Ask's card): the amount in minor units of its currency. */
export interface SpendingStart {
  merchant?: string;
  amount?: number;
  currency?: string;
  category?: MoneyCategory;
}

/** "£", "€", "JP¥": how the currency writes itself before an amount. */
const signOf = (currency: string) => new Intl.NumberFormat(ownerLocale(), { style: "currency", currency }).formatToParts(0).find((p) => p.type === "currency")?.value ?? currency;
const amountLabel = (currency: string) => (currency === "GBP" ? "Amount in pounds" : `Amount in ${currency}`);
const placeholderOf = (currency: string) => (minorDigits(currency) ? `0.${"0".repeat(minorDigits(currency))}` : "0");

/**
 * `currency`: the one to start in when the card gives none (the Money page passes the latest month's). The sign
 * before the amount is a picker, for spending abroad.
 */
export function openSpendingSheet(onAdded: (p: ManualPayment) => void, opts: { date?: string; start?: SpendingStart; currency?: string } = {}): void {
  const today = localToday();
  const start = opts.start ?? {};
  let currency = start.currency ?? opts.currency ?? ownerCurrency();
  const amount = input("text", start.amount === undefined ? "" : toMajor(start.amount, currency).toFixed(minorDigits(currency)), { inputmode: "decimal", autocomplete: "off", placeholder: placeholderOf(currency), "aria-label": amountLabel(currency), class: "prop__input" });
  const sign = h("span", { class: "manual-amount__sign", "aria-hidden": "true" }, signOf(currency));
  const codes = regionChoices().currencies;
  const picker = h(
    "select",
    { class: "manual-amount__pick", "aria-label": "Currency" },
    ...[...codes.filter((c) => c.code === currency), ...codes.filter((c) => c.code !== currency)].map((c) => h("option", { value: c.code }, `${c.code} · ${c.name}`)),
  ) as HTMLSelectElement;
  if (!codes.some((c) => c.code === currency)) picker.prepend(h("option", { value: currency }, currency));
  picker.value = currency;
  picker.addEventListener("change", () => {
    currency = picker.value;
    sign.textContent = signOf(currency);
    amount.setAttribute("aria-label", amountLabel(currency));
    amount.setAttribute("placeholder", placeholderOf(currency));
  });
  const amountBox = h("span", { class: "manual-amount" }, h("span", { class: "manual-amount__currency" }, sign, h("span", { class: "manual-amount__caret", "aria-hidden": "true" }, icons.chevronDown()), picker), amount);
  const category = select(
    "Kind of spending",
    MONEY_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_WORDS[c] })),
    start.category ?? "general"
  );
  const date = pickerInput("date", opts.date ?? today, { max: today, "aria-label": "Day" });

  const fields = h(
    "div",
    { class: "card card--flush fields" },
    field("Amount", amountBox),
    field("Kind", category),
    field("Day", date.el)
  );
  const hint = h("p", { class: "manual-sheet__hint" }, "Kept sealed with the rest of your spending. Athena never sees a balance.");

  const editor = openEditorSheet({
    newLabel: "Add spending",
    isNew: true,
    titleValue: start.merchant ?? "",
    placeholder: "What was it? Coffee, the market…",
    mark: h("span", { class: "tile tile--sm", "aria-hidden": "true" }, icons.wallet()),
    sections: [fields, hint],
    createLabel: "Add",
    create: async () => {
      const minor = parseAmount(amount.value, currency);
      if (minor === null) {
        showToast(minorDigits(currency) ? "Add how much it was, like 4.50" : "Add how much it was, like 1200");
        amount.focus();
        return false;
      }
      const made = await addSpending({ merchant: editor.title.value.trim(), amount: minor, category: category.value as MoneyCategory, date: date.input.value || today, currency });
      showToast(`${money(made.amount, made.currency)} added`, { icon: "check" });
      onAdded(made);
      return true;
    },
  });
}
