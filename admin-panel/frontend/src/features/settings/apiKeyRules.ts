// The key of the read-only API for dashboards: generated in the browser, checked by the same rule as the server.

export const MIN_KEY_LENGTH = 24
const GENERATED_LENGTH = 32
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_'

/** A random key from the browser's cryptographic generator; letters easy to mix up (O/0, l/1) are left out. */
export function generateKey(length = GENERATED_LENGTH): string {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')
}

/** The same rule as the server: long, printable ASCII without spaces. */
export const keyLooksValid = (key: string) => key.length >= MIN_KEY_LENGTH && /^[\x21-\x7E]+$/.test(key)
