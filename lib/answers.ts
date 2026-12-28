// The accepted answers of a FILL_IN or SHORT_ANSWER key as the API takes them (design 10.13).
export type TypedAnswer = { value: string; match: string; tolerance?: string | number | null };

/** Empty rows dropped, values trimmed, a tolerance only for numbers and sent as a number ("0,5" is 0.5). */
export const acceptedAnswers = (rows: TypedAnswer[]) =>
  rows.filter((a) => a.value.trim()).map((a) => {
    const tolerance = String(a.tolerance ?? "").trim().replace(",", ".");
    return { value: a.value.trim(), match: a.match, ...(a.match === "NUMERIC" && tolerance ? { tolerance: Number(tolerance) } : {}) };
  });
