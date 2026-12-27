import fs from 'node:fs'
import { randomUUID } from 'node:crypto'

/** Replace from the same directory; uncommitted or partial writes stay off the live path. */
export function writePrivateFile(file: string, content: string): void {
  const temp = file + '.' + randomUUID() + '.tmp'
  const fd = fs.openSync(temp, 'wx', 0o600)
  try {
    try {
      fs.writeFileSync(fd, content, 'utf8')
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    fs.renameSync(temp, file)
  } finally {
    fs.rmSync(temp, { force: true })
  }
}
