/**
 * Upload one catalog directory to Tencent COS under COS_PREFIX.
 *
 * The directory is the pages `v1/` tree (index.json and the files it names).
 * Keys are `<COS_PREFIX>/<filename>`. Credentials come from the environment.
 * Multipart upload: a single PUT of the icon file from an overseas runner
 * was rejected as UserNetworkTooSlow.
 */
import { createRequire } from 'node:module'
import { readdirSync, statSync } from 'node:fs'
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

function upload(key, file, contentType, acl) {
  return new Promise((resolve, reject) => {
    const params = {
      Bucket: bucket,
      Region: region,
      Key: key,
      FilePath: file,
      ContentType: contentType,
      ChunkSize: 1024 * 1024,
    }
    if (acl !== undefined) params.ACL = acl
    cos.sliceUploadFile(params, (err, data) => (err ? reject(err) : resolve(data)))
  })
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

const files = walk(dir).sort()
if (!files.some(file => file.endsWith('index.json'))) throw new Error(`no index.json under ${dir}`)

for (const file of files) {
  const key = `${prefix}/${relative(dir, file).split('\\').join('/')}`
  const size = statSync(file).size
  const contentType = types[extname(file).toLowerCase()] ?? 'application/octet-stream'
  let acl = 'public-read'
  for (let attempt = 1; ; attempt++) {
    try {
      await upload(key, file, contentType, acl)
      break
    } catch (error) {
      const message = messageOf(error)
      if (acl !== undefined && /ACL|AccessControl/i.test(message)) {
        acl = undefined
        continue
      }
      if (attempt >= 4 || !/UserNetworkTooSlow|timeout|ECONN|ETIMEDOUT|SlowDown/i.test(message)) throw error
      console.log(`retry ${attempt} ${key}`)
      await new Promise(resolve => setTimeout(resolve, attempt * 5000))
    }
  }
  console.log(`${key} ${size}`)
}
