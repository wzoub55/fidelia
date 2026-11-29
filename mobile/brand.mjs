import sharp from 'sharp'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, basename } from 'node:path'

const logo = await readFile('../branding/rudia/app/icon-1024.png')
const mask = await readFile('../branding/rudia/app/icon-maskable-512.png')
async function paint(file, splash = false) {
  const { width, height } = await sharp(file).metadata()
  let result
  if (splash) {
    const size = Math.round(Math.min(width, height) * 0.23)
    const symbol = await sharp(logo).resize(size, size).png().toBuffer()
    result = sharp({create:{width,height,channels:3,background:'#fbf8ff'}}).composite([{input:symbol,gravity:'center'}])
  } else {
    result = sharp(basename(file).includes('foreground') ? mask : logo).resize(width,height).flatten({background:'#6335d8'})
  }
  await writeFile(file, await result.png().toBuffer())
}
async function walk(dir) {
  for (const entry of await readdir(dir,{withFileTypes:true})) {
    const file = join(dir,entry.name)
    if (entry.isDirectory()) await walk(file)
    else if (entry.name.endsWith('.png')) await paint(file,/splash/i.test(file))
  }
}
await walk('android/app/src/main/res')
await walk('ios/App/App/Assets.xcassets')
