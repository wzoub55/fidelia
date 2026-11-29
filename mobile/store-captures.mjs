import { chromium } from 'playwright'
import sharp from 'sharp'
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('./', import.meta.url))
const out = join(root,'artifacts','stores')
const browser = await chromium.launch()
const shop = { id:'boutique', name:'Café des Halles', timezone:'Europe/Paris', happy_hours:[] }
const access = [{shop,role:'seller'}]
const card = { id:'exemple',first_name:'Camille',last_name:'',count:4,version:1,code:'RUD482',program:{threshold:6,reward:'Un café offert'} }
const sizes = [['google-play',360,640,3], ['iphone-medium',402,874,3], ['iphone-large',440,956,3], ['ipad-13',1032,1376,2]]
try {
  for (const [device,width,height,scale] of sizes) {
    const dir = join(out,device)
    await mkdir(dir,{recursive:true})
    const context = await browser.newContext({viewport:{width,height},deviceScaleFactor:scale,hasTouch:true,isMobile:true,locale:'fr-FR',serviceWorkers:'block',reducedMotion:'reduce'})
    const page = await context.newPage()
    async function save(name) {
      await page.evaluate(() => document.fonts.ready)
      const data = await page.screenshot({animations:'disabled'})
      await sharp(data).removeAlpha().png().toFile(join(dir,name+'.png'))
    }
    await page.goto(new URL('./dist/index.html',import.meta.url).href)
    await page.locator('.photo').evaluate(img=>img.decode())
    await save('01-au-comptoir')
    await page.locator('#open-poster').click()
    await page.locator('#download').waitFor({state:'visible'})
    await save('04-mon-affiche')
    await context.route('**/api/staff',route=>{
      const action=route.request().postDataJSON()?.action
      const metrics={week:[],visits:18,members:24,newMembers:3,rewards:2,revenueToday:null}
      if (action==='bootstrap') return route.fulfill({json:{state:'ready',access,dashboard:{shop,access,members:[],movement:[],membersTotal:24,email:'caisse@example.invalid',plan:{pro:false},features:{launchFree:true},metrics}}})
      if (action==='card') return route.fulfill({json:{card,history:[]}})
      if (action==='pulse') return route.fulfill({json:{metrics,movement:[]}})
      return route.abort()
    })
    await page.goto('https://rudia.yuky.fr/')
    const scan=page.getByRole('button',{name:'Ouvrir le scanner'})
    await scan.waitFor()
    await save('02-caisse')
    await scan.click()
    await page.getByLabel('Code inscrit sur la carte').fill(card.code)
    await page.getByRole('button',{name:/Retrouver la carte/}).click()
    await page.getByRole('button',{name:'Valider le passage'}).waitFor()
    await save('03-carte')
    await context.close()
  }
} finally { await browser.close() }
const google=join(out,'google-play')
await sharp(join(root,'../branding/rudia/app/icon-512.png')).removeAlpha().png().toFile(join(google,'icone.png'))
const photo=await sharp(join(root,'../public/rudia-comptoir.webp')).resize(510,500,{fit:'cover'}).png().toBuffer()
const mark=await sharp(await readFile(join(root,'../branding/rudia/logos/horizontal/rudia-violet-transparent.svg'))).resize({width:360}).png().toBuffer()
await sharp({create:{width:1024,height:500,channels:3,background:'#f4edff'}}).composite([{input:photo,left:514,top:0},{input:mark,left:78,top:172}]).png().toFile(join(google,'banniere-1024x500.png'))
