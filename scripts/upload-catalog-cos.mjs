/**
 * Upload one catalog directory to Tencent COS under COS_PREFIX.
 *
 * The directory is the pages `v1/` tree (index.json and the files it names).
 * Keys are `<COS_PREFIX>/<filename>`. Credentials come from the environment.
 */
import { createRequire } from 'node:module'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative } from 'node:path'

const require = createRequire('/tmp/cosup/package.json')
const COS = require('cos-nodejs-sdk-v5')

const dir = process.argv[2]
const secretId = process.env.COS_SECRET_ID ?? ''
const secretKey = process.env.COS_SECRET_KEY ?? ''
const region = process.env.COS_REGION ?? ''
const bucket = process.env.COS_BUCKET_NAME ?? ''
const prefix = (process.env.COS_PREFIX ?? 'software/v1').replace(/^\/+|\/+$/g, '')

for (const [name, value] of Object.entries({ COS_SECRET_ID: secretId, COS_SECRET_KEY: secretKey, COS_REGION: region, COS_BUCKET_NAME: bucket })) {
  if (value === '') throw new Error(`${name} is empty`)
}
if (dir === undefined || !statSync(dir).isDirectory()) throw new Error('pass the v1 directory')

function walk(root) {
  const files = []
  for (const name of readdirSync(root)) {
    const path = join(root, name)
    if (statSync(path).isDirectory()) files.push(...walk(path))
    else files.push(path)
  }
  return files
}

const types = {
  '.json': 'application/json',
  '.md': 'text/markdown; charset=utf-8',
}

const cos = new COS({ SecretId: secretId, SecretKey: secretKey })

function put(key, body, contentType, acl) {
  return new Promise((resolve, reject) => {
    const params = { Bucket: bucket, Region: region, Key: key, Body: body, ContentType: contentType }
    if (acl !== undefined) params.ACL = acl
    cos.putObject(params, (err, data) => (err ? reject(err) : resolve(data)))
  })
}

const files = walk(dir).sort()
if (!files.some(file => file.endsWith('index.json'))) throw new Error(`no index.json under ${dir}`)

for (const file of files) {
  const key = `${prefix}/${relative(dir, file).split('\\').join('/')}`
  const body = readFileSync(file)
  const contentType = types[extname(file).toLowerCase()] ?? 'application/octet-stream'
  try {
    await put(key, body, contentType, 'public-read')
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!/ACL|AccessControl/i.test(message)) throw error
    await put(key, body, contentType)
  }
  console.log(`${key} ${body.length}`)
}
