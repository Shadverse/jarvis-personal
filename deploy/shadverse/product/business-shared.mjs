export const kinds = ["income", "expense", "receivable", "payable", "activity"];
export const sources = ["spreadsheet", "email", "social", "accounting", "crm", "application", "rest", "webhook"];
export const metrics = [...kinds, "profit", "tasks", "completed"];
export const businessBodyLimit = 380_000;
export const currencyDigits = { IRR: 0, USD: 2, EUR: 2 };
export const currencies = Object.keys(currencyDigits);

export function businessIntent(text) {
  if (typeof text !== "string" || !/(?:گزارش\s+(?:کسب[‌\s]*و[‌\s]*کار|مالی)|business report)/iu.test(text)) return null;
  return /سالانه|annual|year/iu.test(text) ? "year" : /روزانه|daily/iu.test(text) ? "day"
    : /هفتگی|weekly/iu.test(text) ? "week" : "month";
}
