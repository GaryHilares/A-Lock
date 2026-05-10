/**
 * Value object representing the secret token tied to an acquired lock.
 *
 * The lock token is a UUID issued when a lock is acquired. It must be
 * presented to release the lock, preventing unauthorized release by other
 * agents that are merely aware of the resource ID.
 */
export class LockToken {
  private readonly value: string;

  private static readonly UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  /**
   * Creates a LockToken.
   *
   * @param value - A UUID string representing the token.
   * @throws {Error} If the value is not a valid UUID.
   */
  constructor(value: string) {
    if (!LockToken.UUID_PATTERN.test(value)) {
      throw new Error(`LockToken must be a valid UUID, received: "${value}"`);
    }
    this.value = value.toLowerCase();
  }

  /**
   * Returns the underlying UUID string.
   *
   * @returns The lock token UUID string.
   */
  toString(): string {
    return this.value;
  }

  /**
   * Compares two LockToken instances for equality.
   *
   * @param other - Another LockToken to compare against.
   * @returns True if both tokens are identical.
   */
  equals(other: LockToken): boolean {
    return this.value === other.value;
  }
}
