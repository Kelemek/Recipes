export const KITCHEN_READ_ERROR = "Could not load this page. Try again.";
export const KITCHEN_WRITE_ERROR = "Could not save that change. Try again.";

export function logKitchenError(scope: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.error(scope, message);
}

export function kitchenReadFailure(scope: string, error: { message: string } | null): never {
  logKitchenError(scope, error?.message ?? "unknown read error");
  throw new Error(KITCHEN_READ_ERROR);
}

export function kitchenWriteFailure(scope: string, error: { message: string } | null): never {
  logKitchenError(scope, error?.message ?? "unknown write error");
  throw new Error(KITCHEN_WRITE_ERROR);
}
