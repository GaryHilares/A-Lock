/**
 * Value object representing the identifier of an AI agent.
 *
 * An agent ID uniquely identifies the agent that holds or is requesting a lock.
 * It is a non-empty string supplied by the agent itself.
 */
export class AgentId {
  private readonly value: string;

  /**
   * Creates an AgentId.
   *
   * @param value - The raw string identifier for the agent.
   * @throws {Error} If the value is empty or contains only whitespace.
   */
  constructor(value: string) {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      throw new Error("AgentId must not be empty");
    }
    this.value = trimmed;
  }

  /**
   * Returns the underlying string value.
   *
   * @returns The agent identifier string.
   */
  toString(): string {
    return this.value;
  }

  /**
   * Compares two AgentId instances for equality.
   *
   * @param other - Another AgentId to compare against.
   * @returns True if both AgentIds represent the same agent.
   */
  equals(other: AgentId): boolean {
    return this.value === other.value;
  }
}
