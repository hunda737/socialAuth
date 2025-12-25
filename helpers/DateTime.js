// DateTime.js - Date and time utilities
export default class DateTime {
  static now() {
    return Date.now();
  }

  static toEpochSec() {
    return Math.floor(Date.now() / 1000);
  }

  static fromEpochSec(epochSec) {
    return new Date(epochSec * 1000);
  }

  static toISO() {
    return new Date().toISOString();
  }

  static addMinutes(date, minutes) {
    return new Date(date.getTime() + minutes * 60000);
  }

  static addDays(date, days) {
    return new Date(date.getTime() + days * 86400000);
  }
}

