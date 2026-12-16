import { config } from './config.js';

/** YYYY-MM-DD in the configured timezone */
export function localDate(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: config.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** HH:MM (24h) in the configured timezone */
export function localTime(date) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: config.timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function localDateTime(date) {
  return `${localDate(date)} ${localTime(date)}`;
}
