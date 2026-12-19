import { AppError } from '../utils/AppError.js';

function createValidator(sourceKey, targetKey, fallbackField) {
  return (schema) => (req, _res, next) => {
    const result = schema.safeParse(req[sourceKey]);
    if (!result.success) {
      const formattedErrors = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || fallbackField,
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

    req[targetKey] = result.data;
    return next();
  };
}

export const validateBody = createValidator('body', 'validatedBody', 'body');
export const validateParams = createValidator('params', 'validatedParams', 'params');
export const validateQuery = createValidator('query', 'validatedQuery', 'query');
