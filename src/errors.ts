export type TypstErrorCode = "INVALID_REQUEST" | "REVISION_CONFLICT" | "WORKSPACE_UNAVAILABLE" | "SCIENCE_CLOSED";

export class TypstError extends Error {
  constructor(message: string, readonly code: TypstErrorCode, options?: ErrorOptions) {
    super(message, options);
    this.name = "TypstError";
  }
}

export function errorJson(status: number, error: string) {
  return Response.json({ error }, { status });
}
