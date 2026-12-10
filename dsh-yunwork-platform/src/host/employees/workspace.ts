/**
 * Employee session isolation: one dedicated Workspace owns every session a
 * digital employee opens.
 *
 * Without a `workspaceId` the Host files a new session under no workspace at
 * all, which is why employee sessions used to surface in the main sidebar's
 * "ungrouped" bucket. Registering one Workspace for the employee root and
 * handing its id to `sessionController.create()` moves them out of the way
 * without touching the session contract.
 *
 * @module
 */

import { mkdir, realpath } from 'node:fs/promises'
import { fullyQualified } from './fs-browse.js'

/** The subset of `ctx.workspaceRegistry` this module reads. */
export interface WorkspaceRegistryLike {
  /**
   * Look up the Workspace owning one directory.
   * @param path - directory path; the registry canonicalizes it itself.
   * @returns the owning Workspace, or `undefined` when none is registered.
   */
  resolveByPath(path: string): Promise<{ readonly id: string } | undefined>
  /**
   * Register a directory as a Workspace, or return the one already registered.
   * @param path - existing directory, in a fully qualified spelling.
   * @param title - display title, used only when a record is created.
   * @returns the existing or newly durable Workspace.
   */
  create(path: string, title?: string): Promise<{ readonly id: string }>
}

/** The injected context slice this module needs. */
export interface EmployeeWorkspaceContext {
  readonly workspaceRegistry?: WorkspaceRegistryLike
}

/** Display title given to the Workspace the employees share. */
export const EMPLOYEE_WORKSPACE_TITLE = '数字员工'

/**
 * Requested directory → resolved Workspace id. Keyed by the *requested*
 * spelling as well as the canonical one so a warm process skips both the
 * `realpath` and the registry round trip on every new session.
 */
const workspaceIdByDir = new Map<string, string>()

/** Forget the resolved Workspace ids (tests, and a Workspace deleted underneath us). */
export function resetEmployeeWorkspaceCache(): void {
  workspaceIdByDir.clear()
}

/**
 * Ensure `dir` is registered as a Workspace and return its id.
 *
 * Failures are deliberately soft: a directory that cannot be created, made
 * canonical, or registered yields `undefined`, and the caller falls back to the
 * old `{ cwd }` session shape instead of failing the task. The employee must
 * still be able to work when the workspace registry is unavailable.
 *
 * @param ctx - injected context holding `workspaceRegistry`.
 * @param dir - directory the employee's sessions should live in.
 * @param title - display title used only when the Workspace is created.
 * @returns the Workspace id, or `undefined` when isolation is unavailable.
 */
export async function ensureEmployeeWorkspace(
  ctx: EmployeeWorkspaceContext | undefined,
  dir: string,
  title: string = EMPLOYEE_WORKSPACE_TITLE,
): Promise<string | undefined> {
  const registry = ctx?.workspaceRegistry
  if (registry === undefined) return undefined
  const requested = typeof dir === 'string' ? dir.trim() : ''
  // A relative or drive-less path would be created under the Host process's
  // cwd / current drive — never a place an employee should own.
  if (requested === '' || !fullyQualified(requested)) return undefined

  const cached = workspaceIdByDir.get(requested)
  if (cached !== undefined) return cached

  let canonical: string
  try {
    await mkdir(requested, { recursive: true })
    canonical = await realpath(requested)
  } catch (error: unknown) {
    console.warn(
      `[yunwork-platform] Employee workspace directory is unusable: ${requested}`,
      error instanceof Error ? error.message : error,
    )
    return undefined
  }

  const alreadyResolved = workspaceIdByDir.get(canonical)
  if (alreadyResolved !== undefined) {
    workspaceIdByDir.set(requested, alreadyResolved)
    return alreadyResolved
  }

  try {
    // Reuse is the registry's job: `resolveByPath` canonicalizes and matches in
    // one step, so two callers racing for the same directory converge on one id.
    const existing = await registry.resolveByPath(canonical)
    const workspace = existing ?? await registry.create(canonical, title)
    workspaceIdByDir.set(canonical, workspace.id)
    workspaceIdByDir.set(requested, workspace.id)
    return workspace.id
  } catch (error: unknown) {
    console.warn(
      `[yunwork-platform] Employee workspace could not be registered: ${canonical}`,
      error instanceof Error ? error.message : error,
    )
    return undefined
  }
}
