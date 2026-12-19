// CI checks archive integrity. Release runs additionally require Apple verification.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { notarize } from '@electron/notarize'
import { load } from 'js-yaml'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const dir = resolve('release', version)
const feed = load(readFileSync(join(dir, 'latest-mac.yml'), 'utf8'))
const { APPLE_ID: appleId, APPLE_APP_SPECIFIC_PASSWORD: appleIdPassword, APPLE_TEAM_ID: teamId } = process.env
const archivesOnly = process.argv[2] === '--archives-only'
if (!archivesOnly) {
  assert(appleId && appleIdPassword && teamId, 'Notarization credentials are missing')
  assert.match(teamId, /^[A-Z0-9]{10}$/)
}
assert.equal(feed.version, version)
assert.equal(feed.files.length, 2)

function run(command, ...args) {
  execFileSync(command, args, { stdio: 'inherit' })
}

function verifySignature(path) {
  // Check the Apple trust chain, certificate class and team together.
  const requirement = '=anchor apple generic and certificate leaf[subject.OU] = "' +
    teamId + '" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists'
  run('codesign', '--verify', '--strict', '-R', requirement, path)
}

for (const arch of ['arm64', 'x64']) {
  const base = `Piano-MIDI-${version}-${arch}`
  const name = base + '-mac.zip'
  const zip = join(dir, name)
  const dmg = join(dir, base + '.dmg')
  assert(statSync(dmg).size > 0)
  const entry = feed.files.find(file => file.url === name)
  assert(entry, 'Missing update for ' + arch)
  assert.equal(entry.size, statSync(zip).size)
  assert(statSync(zip + '.blockmap').size > 0)
  const hash = createHash('sha512')
  for await (const chunk of createReadStream(zip)) hash.update(chunk)
  assert.equal(entry.sha512, hash.digest('base64'))

  console.log('Verifying update and installer for ' + arch)
  const temp = mkdtempSync(join(tmpdir(), 'piano-update-'))
  try {
    run('ditto', '-x', '-k', zip, temp)
    const app = join(temp, 'Piano MIDI.app')
    run('lipo', join(app, 'Contents/MacOS/Piano MIDI'), '-verify_arch', arch === 'x64' ? 'x86_64' : arch)
    if (archivesOnly) continue
    verifySignature(app)
    run('codesign', '--verify', '--strict', '--deep', app)
    run('xcrun', 'stapler', 'validate', app)
    run('spctl', '--assess', '--type', 'execute', '--verbose=2', app)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }

  verifySignature(dmg)
  await notarize({ appPath: dmg, appleId, appleIdPassword, teamId })
  verifySignature(dmg)
  run('xcrun', 'stapler', 'validate', dmg)
  run('spctl', '--assess', '--type', 'open', '--context', 'context:primary-signature', '--verbose=2', dmg)
}
