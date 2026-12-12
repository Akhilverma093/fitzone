import { AppError } from '../utils/AppError.js';

export function validateBody(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const formattedErrors = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      return next(
        new AppError(
          formattedErrors[0]?.message || 'Validation failed.',
          400,
          formattedErrors
        )
      );
    }

    req.validatedBody = result.data;
    return next();
  };
}
