import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { workspaceMountArgs } from '../src/workspace-mounts.ts'

it('mounts only the trusted runtime and the selected personal workspace', async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'dsh-workspace-mounts-'))
  try {
    const runtimeRoot = join(root, 'runtime')
    const workspaceRoot = join(root, 'workspace')
    const nested = join(runtimeRoot, 'nested')
    const file = join(root, 'file')
    await Promise.all([mkdir(nested, { recursive: true }), mkdir(workspaceRoot), writeFile(file, '')])

    expect(await workspaceMountArgs({ runtimeRoot, workspaceRoot })).toEqual([
      '--unshare-all', '--unshare-user', '--disable-userns', '--new-session', '--die-with-parent', '--clearenv',
      '--ro-bind', runtimeRoot, '/',
      '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp',
      '--bind', workspaceRoot, '/workspace', '--chdir', '/workspace',
    ])
    await expect(workspaceMountArgs({ runtimeRoot, workspaceRoot: nested })).rejects.toThrow('disjoint')
    await expect(workspaceMountArgs({ runtimeRoot: nested, workspaceRoot: runtimeRoot })).rejects.toThrow('disjoint')
    await expect(workspaceMountArgs({ runtimeRoot, workspaceRoot: file })).rejects.toThrow('physical mount directories')
    await expect(workspaceMountArgs({ runtimeRoot, workspaceRoot: join(root, 'missing') })).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(workspaceMountArgs({ runtimeRoot, workspaceRoot: 'relative' })).rejects.toThrow('absolute mount paths')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
