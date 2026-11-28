/** Bubblewrap arguments for a Linux execution environment with its own filesystem root. */

import { isAbsolute, relative, resolve, sep } from 'node:path'
import { realpath, stat } from 'node:fs/promises'

/** Roots selected and kept stable by the Host for one execution environment. */
export interface WorkspaceMounts {
  /** Trusted Linux runtime image directory containing the executables and their dependencies. */
  readonly runtimeRoot: string
  /** Personal workspace directory provisioned by the Host. */
  readonly workspaceRoot: string
}

function contains(parent: string, child: string): boolean {
  const path = relative(parent, child)
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path))
}

async function physicalDirectory(path: string): Promise<string> {
  if (!isAbsolute(path)) throw new Error('Execution environment requires absolute mount paths')
  const canonical = await realpath(path)
  if (canonical !== resolve(path) || !(await stat(canonical)).isDirectory()) {
    throw new Error('Execution environment requires physical mount directories')
  }
  return canonical
}

/**
 * Prepare a private namespace with a read-only runtime and one writable workspace.
 * @param mounts - Deployment-owned image and Host-owned workspace. Keep both roots
 * and their parents protected from replacement for the lifetime of the launch.
 * @returns Arguments preceding the Bubblewrap command separator and the trusted launcher argv.
 */
export async function workspaceMountArgs(mounts: WorkspaceMounts): Promise<string[]> {
  const [runtime, workspace] = await Promise.all([
    physicalDirectory(mounts.runtimeRoot),
    physicalDirectory(mounts.workspaceRoot),
  ])
  if (contains(runtime, workspace) || contains(workspace, runtime)) {
    throw new Error('Execution environment requires disjoint runtime and workspace directories')
  }
  return [
    '--unshare-all', '--unshare-user', '--disable-userns', '--new-session', '--die-with-parent', '--clearenv',
    '--ro-bind', runtime, '/',
    '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp',
    '--bind', workspace, '/workspace', '--chdir', '/workspace',
  ]
}
