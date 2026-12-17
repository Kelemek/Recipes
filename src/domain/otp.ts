export const OTP_CODE_LENGTH = 6;

export function normalizeLoginEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function otpDigits(value: string): string {
  return value.replace(/\D/g, "").slice(0, OTP_CODE_LENGTH);
}

export function isCompleteOtp(value: string): boolean {
  return otpDigits(value).length === OTP_CODE_LENGTH;
}

export function otpSendError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("rate limit")) {
    return "Too many codes were sent. Wait a few minutes, or use the code from the last email.";
  }
  if (lower.includes("signups not allowed") || lower.includes("user not found")) {
    return "That email is not on the invite list.";
  }
  return message;
}
