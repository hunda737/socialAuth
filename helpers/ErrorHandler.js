// ErrorHandler.js - Standardized error handling
export default class ErrorHandler {
  static validationError(message, details = {}, context = {}) {
    const error = new Error(message);
    error.type = 'validation';
    error.details = details;
    error.context = context;
    error.statusCode = 400;
    return error;
  }

  static notFoundError(message, context = {}) {
    const error = new Error(message);
    error.type = 'not_found';
    error.context = context;
    error.statusCode = 404;
    return error;
  }

  static internalError(message, originalError, context = {}) {
    const error = new Error(message);
    error.type = 'internal';
    error.originalError = originalError;
    error.context = context;
    error.statusCode = 500;
    return error;
  }

  static formatError(error) {
    return {
      type: error.type || 'unknown',
      message: error.message,
      details: error.details || {},
      context: error.context || {},
      statusCode: error.statusCode || 500
    };
  }
}

