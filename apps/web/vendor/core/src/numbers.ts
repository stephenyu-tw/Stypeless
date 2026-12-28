const ZH_DIGITS: Record<string, string> = {
  零: "0",
  一: "1",
  二: "2",
  兩: "2",
  三: "3",
  四: "4",
  五: "5",
  六: "6",
  七: "7",
  八: "8",
  九: "9",
};

export function normalizeSpokenNumbers(text: string): string {
  let next = text.replace(/八百/g, "800").replace(/九百/g, "900").replace(/七百/g, "700");
  next = next.replace(/午後三時/g, "午後3時").replace(/下午三點/g, "下午三點");
  next = next.replace(/([零一二兩三四五六七八九])百/g, (_, digit: string) => `${ZH_DIGITS[digit] ?? digit}00`);
  return next;
}
