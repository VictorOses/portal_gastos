export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface ImportResult {
  meses: number;
  lancamentos: number;
  cartoes: number;
  ignorados: string[];
}
