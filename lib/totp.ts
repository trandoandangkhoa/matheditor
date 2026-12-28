// Pure helpers for the two-factor screens: no runtime imports, so node --test can load it.
type Problem = { code: string; body: Record<string, unknown> };

export const digitsOnly = (value: string) => value.replace(/\D/g, "");

/** The secret in groups of four, for typing it into an authenticator by hand. */
export const groupSecret = (secret: string) => secret.match(/.{1,4}/g)?.join(" ") ?? "";

export const waitText = (seconds: number) => (seconds < 60 ? `${Math.ceil(seconds)} giây` : `${Math.ceil(seconds / 60)} phút`);

/** Messages that need the extra fields of the problem; null when the plain message will do. */
export function detailedMessage({ code, body }: Problem) {
  if (code === "ACCOUNT_LOCKED" && typeof body.retry_after === "number")
    return `Tài khoản tạm khóa do nhập sai nhiều lần. Hãy thử lại sau ${waitText(body.retry_after)}.`;
  if (code === "TOTP_INVALID") {
    const left = body.attempts_remaining;
    const base = "Mã không đúng hoặc đã được dùng. Mỗi mã từ ứng dụng chỉ dùng một lần, hãy đợi mã mới.";
    if (typeof left !== "number") return base;
    return left > 0 ? `${base} Còn ${left} lần thử.` : `${base} Đã hết lượt thử, tài khoản tạm khóa.`;
  }
  return null;
}

export const recoveryFile = (codes: string[]) =>
  `Mã dự phòng MathPlatform\nMỗi mã dùng được một lần. Cất ở nơi an toàn.\n\n${codes.join("\n")}\n`;
