// Хэрэглэгчид харуулах алдаа: HTTP статус + богино англи мессеж. Аль ч давхаргаас `throw new ApiError(...)` хийхэд
// `app.ts` нэг газар `{ "error": "..." }` хариу болгоно. Бусад (санаандгүй) алдаа → 500, дотоод мэдээлэлгүй.
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
