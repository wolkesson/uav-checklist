import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

/**
 * scripts/publish-release.sh against a stand-in for `gh` that keeps the release in a folder (ADR 0006).
 * The stand-in's attestation is a file that lists the checksums it is valid for.
 */
const FAKE_GH = `#!/usr/bin/env bash
set -eu
R="$FAKE/release"
echo "$*" >> "$FAKE/log"
case "$1 $2" in
  "release view")
    [ -z "\${FAKE_OFFLINE:-}" ] || { echo "error connecting to api.github.com" >&2; exit 1; }
    [ -d "$R" ] || { echo "release not found" >&2; exit 1; }
    case "$*" in
      *"--json assets"*) for f in "$R"/*; do [ ! -f "$f" ] || echo "$(basename "$f") uploaded"; done
        [ ! -f "$FAKE/starter" ] || echo "$(cat "$FAKE/starter") starter" ;;
      *"--json isDraft"*) echo "$(cat "$FAKE/draft") $(cat "$FAKE/author")" ;;
      *"--json isImmutable"*) cat "$FAKE/immutable" ;;
    esac ;;
  "release create") mkdir "$R"; echo true > "$FAKE/draft"; echo "github-actions[bot]" > "$FAKE/author" ;;
  "release edit") echo false > "$FAKE/draft" ;;
  "release delete-asset") rm -f "$R/$4"; [ "$(cat "$FAKE/starter" 2>/dev/null)" != "$4" ] || rm "$FAKE/starter" ;;
  "release upload")
    n=$(cat "$FAKE/uploads-left"); [ "$n" -gt 0 ] || { echo "interrupted" >&2; exit 1; }
    echo $((n - 1)) > "$FAKE/uploads-left"; cp "$4" "$R/" ;;
  "release download") while [ $# -gt 0 ]; do case $1 in --dir) d=$2 ;; --pattern) p=$2 ;; esac; shift; done; cp "$R/$p" "$d/" ;;
  "attestation verify") f=$3; while [ $# -gt 0 ]; do case $1 in --bundle) b=$2 ;; esac; shift; done
    grep -q "$(sha256sum < "$f" | cut -d' ' -f1)" "$b" ;;
  *) echo "unexpected: gh $*" >&2; exit 99 ;;
esac
`
const HTML = 'uav-checklist-1.2.3.html'
const ZIP = 'uav-checklist-offline-1.2.3.zip'
const BUNDLE = 'uav-checklist-1.2.3.sigstore.json'
const ALL = ['SHA256SUMS', BUNDLE, HTML, ZIP].sort()

describe.skipIf(process.platform !== 'linux')('publish-release.sh', () => {
  let dir: string
  const at = (...p: string[]) => join(dir, ...p)
  const set = (name: string, value: string) => writeFileSync(at(name), value)
  const get = (name: string) => readFileSync(at(name), 'utf8').trim()
  const published = () => (existsSync(at('release')) ? readdirSync(at('release')).sort() : [])
  const content = (name: string) => readFileSync(at('release', name), 'utf8')
  const changes = () => get('log').split('\n').filter((l) => /^release (create|edit|upload|delete-asset)/.test(l))

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'publish-release-'))
    mkdirSync(at('bin'))
    mkdirSync(at('repo', 'scripts'), { recursive: true })
    cpSync(join(import.meta.dirname, '../scripts/publish-release.sh'), at('repo/scripts/publish-release.sh'))
    writeFileSync(at('bin/gh'), FAKE_GH)
    chmodSync(at('bin/gh'), 0o755)
    set('uploads-left', '99')
    set('immutable', 'false')
    set('log', '')
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  /** A release the owner made on github.com. */
  const ownerRelease = (draft: boolean) => {
    mkdirSync(at('release'))
    set('draft', String(draft))
    set('author', 'owner')
  }

  /** One workflow run whose build gives files with this content. */
  function run(build: string, env: Record<string, string> = {}) {
    const local = at('repo/release')
    rmSync(local, { recursive: true, force: true })
    mkdirSync(local)
    writeFileSync(join(local, HTML), `html ${build}`)
    writeFileSync(join(local, ZIP), `zip ${build}`)
    writeFileSync(join(local, 'SHA256SUMS'), execFileSync('sha256sum', [HTML, ZIP], { cwd: local }))
    set('output', '')
    const script = (...args: string[]) => spawnSync('bash', [at('repo/scripts/publish-release.sh'), ...args], {
      encoding: 'utf8',
      env: {
        ...process.env, PATH: `${at('bin')}:${process.env.PATH}`, FAKE: dir, GITHUB_OUTPUT: at('output'),
        GITHUB_REF_NAME: 'v1.2.3', GITHUB_REPOSITORY: 'o/r', GITHUB_SHA: 'abc', ...env,
      },
    })
    const check = script('check')
    if (check.status !== 0 || get('output') === 'complete=true') return check
    cpSync(join(local, 'SHA256SUMS'), at('attestation.json')) // what actions/attest does
    return script('publish', at('attestation.json'))
  }

  it('creates a release, public only when every file is in place', () => {
    expect(run('A').status).toBe(0)
    expect(published()).toEqual(ALL)
    expect(changes()[0]).toContain('--draft')
    expect(changes().at(-1)).toContain('--draft=false')
    expect(get('draft')).toBe('false')
  })

  it('attaches the files to a release published on github.com', () => {
    ownerRelease(false)
    expect(run('A').status).toBe(0)
    expect(published()).toEqual(ALL)
  })

  it.each(['A', 'B'])('leaves a complete release alone on a second run (first build A, second %s)', (second) => {
    run('A')
    set('log', '')
    const r = run(second)
    expect(r.status).toBe(0)
    expect(r.stdout).toContain(second === 'A' ? 'identical files' : 'different files')
    expect(changes()).toEqual([])
    expect(content(HTML)).toBe('html A')
  })

  it.each([0, 1, 2, 3])('completes a release interrupted after %i files, and never mixes builds', (n) => {
    ownerRelease(false)
    set('uploads-left', String(n))
    expect(run('A').status).not.toBe(0)
    // Whatever app file is public already has its own checksums and attestation.
    for (const f of published().filter((f) => f === HTML || f === ZIP)) {
      expect(published()).toEqual(expect.arrayContaining([BUNDLE, 'SHA256SUMS']))
      expect(content('SHA256SUMS')).toContain(f)
    }
    set('uploads-left', '99')
    expect(run('B').status).toBe(0)
    expect(published()).toEqual(ALL)
    expect([content(HTML), content(ZIP)]).toEqual(['html B', 'zip B'])
    expect(content('SHA256SUMS')).toBe(content(BUNDLE))
  })

  it('finishes and publishes its own interrupted draft', () => {
    set('uploads-left', '2')
    expect(run('A').status).not.toBe(0)
    expect(get('draft')).toBe('true')
    set('uploads-left', '99')
    expect(run('A').status).toBe(0)
    expect(published()).toEqual(ALL)
    expect(get('draft')).toBe('false')
  })

  it('publishes its own complete draft if only that step was missing', () => {
    run('A')
    set('draft', 'true')
    expect(run('A').status).toBe(0)
    expect(get('draft')).toBe('false')
  })

  it('leaves publishing a draft the owner wrote to the owner', () => {
    ownerRelease(true)
    expect(run('A').status).toBe(0)
    expect(published()).toEqual(ALL)
    expect(get('draft')).toBe('true')
  })

  it('treats a half uploaded file as missing', () => {
    run('A')
    rmSync(at('release', ZIP))
    set('starter', ZIP)
    expect(run('A').status).toBe(0)
    expect(published()).toEqual(ALL)
  })

  it.each([HTML, 'SHA256SUMS', BUNDLE])('stops without changes if %s in a complete release was altered', (file) => {
    run('A')
    writeFileSync(at('release', file), 'altered')
    set('log', '')
    const r = run('A')
    expect(r.status).toBe(1)
    expect(r.stdout).toContain('::error::')
    expect(changes()).toEqual([])
  })

  it('stops without changes if GitHub cannot be reached', () => {
    const r = run('A', { FAKE_OFFLINE: '1' })
    expect(r.status).toBe(1)
    expect(changes()).toEqual([])
  })

  it('does not remove files from an immutable release', () => {
    ownerRelease(false)
    set('immutable', 'true')
    const r = run('A')
    expect(r.status).toBe(1)
    expect(r.stdout).toContain('immutable')
    expect(changes()).toEqual([])
  })
})
