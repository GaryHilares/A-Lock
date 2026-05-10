import { Pool, QueryResult } from "pg";
import { Lock } from "../../domain/entities/Lock";
import { ILockRepository } from "../../domain/repositories/ILockRepository";
import { AgentId } from "../../domain/value-objects/AgentId";
import { LockToken } from "../../domain/value-objects/LockToken";
import { ResourceId } from "../../domain/value-objects/ResourceId";

/**
 * Raw database row shape returned by lock queries.
 */
interface LockRow {
  id: string;
  resource_id: string;
  agent_id: string;
  lock_token: string;
  acquired_at: Date;
}

/**
 * PostgreSQL implementation of {@link ILockRepository}.
 *
 * Atomicity for {@link acquireOrFail} is guaranteed by the UNIQUE constraint
 * on `resource_id` combined with `INSERT ... ON CONFLICT DO NOTHING`. Two
 * concurrent transactions cannot both receive a non-null row for the same
 * resource_id.
 */
export class PostgresLockRepository implements ILockRepository {
  /**
   * Creates a PostgresLockRepository.
   *
   * @param pool - The shared PostgreSQL connection pool.
   */
  constructor(private readonly pool: Pool) {}

  /**
   * Converts a raw database row into a {@link Lock} domain entity.
   *
   * @param row - The raw database row.
   * @returns A reconstituted Lock entity.
   */
  private rowToLock(row: LockRow): Lock {
    return new Lock({
      id: row.id,
      resourceId: new ResourceId(row.resource_id),
      agentId: new AgentId(row.agent_id),
      lockToken: new LockToken(row.lock_token),
      acquiredAt: new Date(row.acquired_at),
    });
  }

  /**
   * Atomically inserts a new lock row for the resource.
   *
   * Returns null without throwing if the resource is already locked
   * (ON CONFLICT DO NOTHING returns zero rows).
   *
   * @param resourceId - The resource to lock.
   * @param agentId - The agent requesting the lock.
   * @returns The new Lock entity, or null if the resource was already locked.
   */
  async acquireOrFail(resourceId: ResourceId, agentId: AgentId): Promise<Lock | null> {
    const sql = `
      INSERT INTO locks (resource_id, agent_id)
      VALUES ($1, $2)
      ON CONFLICT (resource_id) DO NOTHING
      RETURNING id, resource_id, agent_id, lock_token, acquired_at
    `;
    const result: QueryResult<LockRow> = await this.pool.query(sql, [
      resourceId.toString(),
      agentId.toString(),
    ]);

    if (result.rowCount === 0) {
      return null;
    }

    return this.rowToLock(result.rows[0]);
  }

  /**
   * Deletes the lock row whose lock_token matches the provided token.
   *
   * @param lockToken - The token identifying the lock to delete.
   * @returns The deleted Lock entity, or null if no matching lock was found.
   */
  async releaseByToken(lockToken: LockToken): Promise<Lock | null> {
    const sql = `
      DELETE FROM locks
      WHERE lock_token = $1
      RETURNING id, resource_id, agent_id, lock_token, acquired_at
    `;
    const result: QueryResult<LockRow> = await this.pool.query(sql, [lockToken.toString()]);

    if (result.rowCount === 0) {
      return null;
    }

    return this.rowToLock(result.rows[0]);
  }

  /**
   * Queries for an active lock on the specified resource.
   *
   * @param resourceId - The resource to query.
   * @returns The active Lock entity, or null if the resource is not locked.
   */
  async findByResourceId(resourceId: ResourceId): Promise<Lock | null> {
    const sql = `
      SELECT id, resource_id, agent_id, lock_token, acquired_at
      FROM locks
      WHERE resource_id = $1
    `;
    const result: QueryResult<LockRow> = await this.pool.query(sql, [resourceId.toString()]);

    if (result.rows.length === 0) {
      return null;
    }

    return this.rowToLock(result.rows[0]);
  }
}
