import { randomUUID } from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}
export const fail = (status, message, details) => { throw new HttpError(status, message, details); };
export const newId = () => randomUUID();

export function text(value, name, { max = 200, min = 1 } = {}) {
  if (typeof value !== 'string' || value.trim().length < min || value.length > max) fail(400, `${name} must be ${min} to ${max} characters.`);
  return value.trim();
}
