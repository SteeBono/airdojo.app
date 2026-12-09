import { db, type StoredAttempt } from './db'

export function addAttempt(attempt: Omit<StoredAttempt, 'id'>): Promise<number> {
  return db.attempts.add(attempt)
}

export function getAllAttempts(): Promise<StoredAttempt[]> {
  return db.attempts.toArray()
}

export function clearAttempts(): Promise<void> {
  return db.attempts.clear()
}
