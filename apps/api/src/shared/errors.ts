export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly fieldErrors?: Record<string, string[]>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    fieldErrors?: Record<string, string[]>
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export function validationError(
  message: string,
  fieldErrors?: Record<string, string[]>
): AppError {
  return new AppError(400, "VALIDATION_ERROR", message, fieldErrors);
}

export function notFoundError(message: string): AppError {
  return new AppError(404, "NOT_FOUND", message);
}
