/**
 * Value object representing a unique identifier for a lockable resource.
 *
 * A resource ID is a non-empty string that agents use to refer to the
 * shared resource they intend to read or modify.
 */
export class ResourceId {
  private readonly value: string;

  /**
   * Creates a ResourceId.
   *
   * @param value - The raw string identifier for the resource.
   * @throws {Error} If the value is empty or contains only whitespace.
   */
  constructor(value: string) {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      throw new Error("ResourceId must not be empty");
    }
    this.value = trimmed;
  }

  /**
   * Returns the underlying string value.
   *
   * @returns The resource identifier string.
   */
  toString(): string {
    return this.value;
  }

  /**
   * Compares two ResourceId instances for equality.
   *
   * @param other - Another ResourceId to compare against.
   * @returns True if both ResourceIds represent the same resource.
   */
  equals(other: ResourceId): boolean {
    return this.value === other.value;
  }
}
