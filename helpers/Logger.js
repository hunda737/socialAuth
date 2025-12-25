// Logger.js - Simple logging utility
export default class Logger {
  static info(message, data = {}) {
    console.log(`[INFO] ${new Date().toISOString()} - ${message}`,
      Object.keys(data).length > 0 ? data : '');
  }

  static warn(message, data = {}) {
    console.warn(`[WARN] ${new Date().toISOString()} - ${message}`,
      Object.keys(data).length > 0 ? data : '');
  }

  static error(message, error, data = {}) {
    console.error(`[ERROR] ${new Date().toISOString()} - ${message}`);
    if (error) {
      console.error('Error details:', error);
    }
    if (Object.keys(data).length > 0) {
      console.error('Context:', data);
    }
  }
}

