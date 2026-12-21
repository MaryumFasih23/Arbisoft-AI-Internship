/** The API answered with an error. `message` is written for users. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** The API could not be reached. */
export class NetworkError extends Error {
  constructor() {
    super("The server could not be reached. Check your connection and try again.");
    this.name = "NetworkError";
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError || error instanceof NetworkError
    ? error.message
    : "Something went wrong. Please try again.";
}
