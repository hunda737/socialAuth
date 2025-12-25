// SafeUtils.js - Input sanitization and validation
export default class SafeUtils {
  /**
   * Sanitize and validate inputs based on schema
   * @param {Object} schema - { fieldName: { value, type, required, default } }
   * @returns {Object} - Sanitized values
   */
  static sanitizeValidate(schema) {
    const result = {};

    for (const [fieldName, config] of Object.entries(schema)) {
      const { value, type, required, default: defaultValue } = config;

      // Handle undefined/null values
      if (value === undefined || value === null) {
        if (required) {
          throw new Error(`Field '${fieldName}' is required`);
        }
        if (defaultValue !== undefined) {
          result[fieldName] = defaultValue;
        }
        continue;
      }

      // Type validation and sanitization
      switch (type) {
        case 'string':
          result[fieldName] = String(value).trim();
          if (required && result[fieldName] === '') {
            throw new Error(`Field '${fieldName}' cannot be empty`);
          }
          break;

        case 'integer':
          result[fieldName] = parseInt(value, 10);
          if (isNaN(result[fieldName])) {
            throw new Error(`Field '${fieldName}' must be an integer`);
          }
          break;

        case 'numeric':
        case 'number':
          result[fieldName] = Number(value);
          if (isNaN(result[fieldName])) {
            throw new Error(`Field '${fieldName}' must be a number`);
          }
          break;

        case 'bool':
        case 'boolean':
          result[fieldName] = Boolean(value);
          break;

        case 'object':
          if (typeof value !== 'object' || Array.isArray(value)) {
            throw new Error(`Field '${fieldName}' must be an object`);
          }
          result[fieldName] = value;
          break;

        case 'array':
          if (!Array.isArray(value)) {
            throw new Error(`Field '${fieldName}' must be an array`);
          }
          result[fieldName] = value;
          break;

        case 'url':
          result[fieldName] = String(value).trim();
          if (required && !this.isValidUrl(result[fieldName])) {
            throw new Error(`Field '${fieldName}' must be a valid URL`);
          }
          break;

        default:
          result[fieldName] = value;
      }
    }

    return result;
  }

  static isValidUrl(string) {
    try {
      new URL(string);
      return true;
    } catch (_) {
      return false;
    }
  }

  static sanitizeString(str) {
    if (typeof str !== 'string') return '';
    return str.trim();
  }

  static sanitizeNumber(num) {
    const n = Number(num);
    return isNaN(n) ? 0 : n;
  }

  static sanitizeBoolean(bool) {
    return Boolean(bool);
  }
}

