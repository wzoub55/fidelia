// Test d’intégration sur la vraie base : tout se déroule dans une transaction annulée à la fin.
// npm run test:db
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { databaseConfig } from './config.mjs'

pg.types.setTypeParser(20, Number)
const db = new pg.Client(databaseConfig())
const q = async (text, params = []) => (await db.query(text, params)).rows
const one = async (text, params = []) => (await q(text, params))[0]
let step = 0
const ok = label => console.log('✓ ' + String(++step).padStart(2, '0') + ' ' + label)
async function rejects(text, params, expected) {
  await db.query('savepoint expect')
  try { await db.query(text, params); assert.fail('Erreur attendue : ' + expected) }
  catch (error) { assert.match(error.message, expected); await db.query('rollback to savepoint expect') }
}
const as = user => db.query("select set_config('fidelia.user_id',$1,true)", [user])
const operate = (shop, card, version, kind, extra = {}) => one('select fidelia.fidelia_operate(p_shop=>$1,p_card=>$2,p_key=>$3,p_version=>$4,p_kind=>$5,p_amount=>$6,p_reason=>$7,p_spend=>$8) as v',
  [shop, card, extra.key ?? randomUUID(), version, kind, extra.amount ?? null, extra.reason ?? null, extra.spend ?? null])
const card = id => one('select * from fidelia.cards where id=$1', [id])
async function enroll(shop, email, enrollment) {
  const hash = randomUUID()
  assert.equal((await one('select fidelia.fidelia_member_request($1,$2,$3,$4) as sent', [shop, email, hash, JSON.stringify(enrollment)])).sent, true)
  return (await one('select fidelia.fidelia_consume_member($1) as id', [hash])).id
}

try {
  await db.connect()
  await db.query('begin')
  const done = new Set((await q("select name from fidelia.schema_migrations").catch(async () => { await db.query('rollback'); await db.query('begin'); return [] })).map(row => row.name))
  const folder = new URL('../db/migrations/', import.meta.url)
  for (const file of (await readdir(folder)).filter(name => name.endsWith('.sql')).sort()) if (!done.has(file)) await db.query(await readFile(new URL(file, folder), 'utf8'))
  ok('Migrations appliquées dans la transaction de test')

  const manager = (await one("insert into fidelia.users(email,email_confirmed_at) values('gerant.test@example.invalid',now()) returning id")).id
  const seller = (await one("insert into fidelia.users(email,email_confirmed_at) values('vendeur.test@example.invalid',now()) returning id")).id
  const shop = (await one("select fidelia.create_fidelia_shop(p_actor=>$1,p_email=>'gerant.test@example.invalid',p_name=>'Salon Test',p_slug=>$2,p_zone=>'Europe/Paris',p_template=>'salon') as id", [manager, 'salon-test-' + Date.now()])).id
  await q("insert into fidelia.staff(shop_id,user_id,email,role) values($1,$2,'vendeur.test@example.invalid','seller')", [shop, seller])
  await q('update fidelia.shops set billing_required=false where id=$1', [shop])
  ok('Commerce créé (formule gratuite, bonus de bienvenue par défaut)')

  const lina = { first: 'Lina', last: '', phone: '', email: true, sms: false, month: '', day: '', ref: '' }
  const first = (await one('select fidelia.fidelia_enroll($1,$2,$3) as id', [shop, 'lina@example.invalid', JSON.stringify(lina)])).id
  assert.equal((await card(first)).count, 1)
  assert.equal((await card(first)).email_verified_at, null)
  assert.equal((await one('select fidelia.fidelia_enroll($1,$2,$3) as id', [shop, 'lina@example.invalid', JSON.stringify(lina)])).id, null)
  ok('Carte instantanée (prénom + e-mail), 1 tampon de bienvenue, adresse existante non révélée')

  const today = await one("select extract(month from now() at time zone 'Europe/Paris')::int as m, extract(day from now() at time zone 'Europe/Paris')::int as d")
  const referral = (await card(first)).referral_code
  const second = await enroll(shop, 'sacha@example.invalid', { first: 'Sacha', email: false, sms: false, month: String(today.m), day: String(today.d), ref: referral })
  assert.equal((await card(second)).referred_by, first)
  ok('Parrainage enregistré à l’inscription du filleul')

  await as(seller)
  const key = randomUUID()
  const v1 = (await operate(shop, second, 1, 'purchase', { key, spend: 1500 })).v
  assert.equal((await card(second)).count, 2)
  assert.equal((await card(first)).count, 2)
  ok('Premier achat du filleul (15,00 €) : le parrain reçoit son bonus')
  assert.equal((await operate(shop, second, 1, 'purchase', { key, spend: 1500 })).v, v1)
  assert.equal((await one('select count(*) as n from fidelia.movements where card_id=$1 and kind=$2', [second, 'purchase'])).n, 1)
  ok('Double appui : même clé, une seule opération')
  await rejects('select fidelia.fidelia_operate(p_shop=>$1,p_card=>$2,p_key=>$3,p_version=>0,p_kind=>$4)', [shop, second, randomUUID(), 'purchase'], /actualisée/)
  ok('Deux caisses sur une version périmée : refus « carte actualisée »')
  await rejects("select fidelia.fidelia_operate(p_shop=>$1,p_card=>$2,p_key=>$3,p_version=>$4,p_kind=>'reversal',p_reason=>'erreur')", [shop, second, randomUUID(), v1], /Accès refusé/)
  ok('Un vendeur ne peut pas corriger un mouvement')

  await as(manager)
  await q("select fidelia.fidelia_growth($1,$2,$3)", [manager, shop, JSON.stringify({ welcome_stamps: 1, referral_stamps: 1, birthday_stamps: 2, happy_hours: [{ days: [1, 2, 3, 4, 5, 6, 7], start: '00:00', end: '23:59', multiplier: 2 }], review_url: 'https://g.page/r/test', partner_offer: '-10 % sur présentation', latitude: 48.85, longitude: 2.35 })])
  await rejects('select fidelia.fidelia_growth($1,$2,$3)', [manager, shop, JSON.stringify({ welcome_stamps: 1, referral_stamps: 1, birthday_stamps: 1, happy_hours: [{ days: [9], start: '10:00', end: '09:00', multiplier: 5 }] })], /heures bonus/)
  ok('Réglages de croissance validés (heures bonus invalides refusées)')
  const c1 = await card(first)
  await operate(shop, first, c1.version, 'purchase', { spend: 2000 })
  assert.equal((await card(first)).count, 4)
  assert.match((await one('select reason from fidelia.movements where card_id=$1 order by version desc limit 1', [first])).reason, /Bonus x2/)
  ok('Heure bonus : un achat compte double')
  const emailTargets = async () => (await q("select * from fidelia.fidelia_targets($1,'email','absent',0::smallint)", [shop])).length
  assert.equal(await emailTargets(), 0)
  const verify = randomUUID()
  assert.equal((await one('select fidelia.fidelia_member_request($1,$2,$3,null) as sent', [shop, 'lina@example.invalid', verify])).sent, true)
  assert.equal((await one('select fidelia.fidelia_consume_member($1) as id', [verify])).id, first)
  assert.notEqual((await card(first)).email_verified_at, null)
  assert.equal(await emailTargets(), 1)
  ok('Double opt-in : offres e-mail seulement après confirmation de l’adresse')

  const queueEmail = "select fidelia.fidelia_queue($1,$2,$3,'email','absent',0::smallint,'Test','Test',$4) as queued"
  const recipients = JSON.stringify([{ id: randomUUID(), card: first, body: 'Test', credits: 0 }])
  await rejects(queueEmail, [randomUUID(), manager, shop, recipients], /validation du commerce/)
  await rejects('select fidelia.rudia_approve_marketing($1,$2,true)', [shop, seller], /Accès refusé/)
  await q('insert into fidelia.platform_admins(user_id) values($1)', [manager])
  await q('select fidelia.rudia_approve_marketing($1,$2,true)', [shop, manager])
  await q('update fidelia.shops set email_quota=1 where id=$1', [shop])
  const queued = randomUUID()
  assert.equal((await one(queueEmail, [queued, manager, shop, recipients])).queued, 1)
  assert.equal((await one(queueEmail, [queued, manager, shop, recipients])).queued, 1)
  await rejects(queueEmail, [randomUUID(), manager, shop, recipients], /Quota e-mail/)
  await q('select fidelia.rudia_approve_marketing($1,$2,false)', [shop, manager])
  ok('Marketing e-mail : validation par un administrateur et quota de réservation appliqué')

  const third = await enroll(shop, 'nora@example.invalid', { first: 'Nora', email: false, sms: false, month: '', day: '', ref: '' })
  let c3 = await card(third)
  await operate(shop, third, c3.version, 'paper', { amount: 3 })
  assert.equal((await card(third)).count, 4)
  c3 = await card(third)
  await operate(shop, third, c3.version, 'reversal', { reason: 'Mauvais carton' })
  assert.equal((await card(third)).count, 1)
  ok('Reprise papier après le bonus, puis correction par le gérant')

  let cFull = await card(first)
  while (cFull.reward_id === null) { await operate(shop, first, cFull.version, 'purchase'); cFull = await card(first) }
  assert.equal(cFull.count, 9)
  await rejects('select fidelia.fidelia_operate(p_shop=>$1,p_card=>$2,p_key=>$3,p_version=>$4,p_kind=>$5)', [shop, first, randomUUID(), cFull.version, 'purchase'], /cadeau est déjà disponible/)
  await operate(shop, first, cFull.version, 'reward')
  assert.equal((await card(first)).count, 0)
  ok('Carte pleine 9/9, cadeau remis, nouveau cycle à 0')

  await q('update fidelia.cards set wallet_added_at=now() where id=any($1::uuid[])', [[first, second, third]])
  const fourth = await enroll(shop, 'yanis@example.invalid', { first: 'Yanis', email: false, sms: false, month: String(today.m), day: String(today.d), ref: '' })
  await q("insert into fidelia.automations(shop_id,kind,enabled,channel,days,message) values($1,'birthday',true,'wallet',30,'Joyeux anniversaire !'),($1,'winback',true,'email',365,'Vous nous manquez')", [shop])
  await q('update fidelia.shops set automation_hour=23 where id=$1', [shop])
  const hour = (await one("select extract(hour from now() at time zone 'Europe/Paris')::int as h")).h
  if (hour < 23) assert.equal((await one("select fidelia.fidelia_run_automations('https://exemple.test') as n")).n, 0)
  await q('update fidelia.shops set automation_hour=0 where id=$1', [shop])
  const before = (await card(second)).count
  const beforeFourth = (await card(fourth)).count
  const ran = (await one("select fidelia.fidelia_run_automations('https://exemple.test') as n")).n
  assert.equal(ran, 2)
  assert.equal((await card(second)).count, before + 2)
  assert.equal((await card(second)).wallet_message, 'Joyeux anniversaire !')
  assert.equal((await card(fourth)).count, beforeFourth + 2)
  assert.equal((await card(fourth)).wallet_message, null)
  assert.equal((await one("select fidelia.fidelia_run_automations('https://exemple.test') as n")).n, 0)
  assert.equal((await one("select count(*) as n from fidelia.campaigns where shop_id=$1 and segment like 'auto-%'", [shop])).n, 0)
  ok('Relances : heure d’envoi respectée, bonus d’anniversaire même sans Wallet, aucune campagne vide')

  const sent = (await one("select fidelia.fidelia_wallet_broadcast($1,$2,$3,'all',30::smallint,'Test','Nouveautés cette semaine') as n", [randomUUID(), manager, shop])).n
  assert.equal(sent, 3)
  await rejects("select fidelia.fidelia_wallet_broadcast($1,$2,$3,'all',30::smallint,'Test','Encore')", [randomUUID(), manager, shop], /une notification Wallet par jour/)
  await q('select fidelia.fidelia_wallet_optout($1)', [third])
  assert.equal((await q("select * from fidelia.fidelia_wallet_targets($1,'all',30::smallint)", [shop])).length, 2)
  await q("select fidelia.fidelia_resubscribe($1,'wallet')", [third])
  assert.equal((await q("select * from fidelia.fidelia_wallet_targets($1,'all',30::smallint)", [shop])).length, 3)
  await q("select fidelia.fidelia_resubscribe($1,'email')", [third])
  assert.equal((await one("select allowed from fidelia.consent where card_id=$1 and channel='email'", [third])).allowed, true)
  ok('Notification Wallet gratuite : diffusion, limite quotidienne, désinscription et réactivation')

  const code = (await card(third)).code
  const posKey = randomUUID()
  const pos = (await one("select fidelia.fidelia_pos($1,$2,$3,$4,'purchase') as r", [shop, code, posKey, 990])).r
  assert.equal(pos.count, (await card(third)).count)
  assert.deepEqual((await one("select fidelia.fidelia_pos($1,$2,$3,$4,'purchase') as r", [shop, code, posKey, 990])).r.version, pos.version)
  ok('API caisse connectée : passage par code avec montant, rejouable sans doublon')

  const insights = (await one('select fidelia.fidelia_insights($1) as i', [shop])).i
  assert.equal(insights.revenue, 1500 + 2000 + 990)
  assert.equal(insights.referralsConverted, 1)
  ok('Indicateurs : chiffre d’affaires déclaré ' + insights.revenue / 100 + ' €, panier moyen, parrainages')

  const other = (await one("select fidelia.create_fidelia_shop(p_actor=>$1,p_email=>'gerant.test@example.invalid',p_name=>'Snack Test',p_slug=>$2,p_zone=>'Europe/Paris',p_template=>'food') as id", [manager, 'snack-test-' + Date.now()])).id
  await q('insert into fidelia.partnerships(requester,target,accepted_at) values($1,$2,now())', [shop, other])
  await as(seller)
  await rejects('select fidelia.fidelia_operate(p_shop=>$1,p_card=>$2,p_key=>$3,p_version=>0,p_kind=>$4)', [other, first, randomUUID(), 'purchase'], /Accès refusé/)
  ok('Cloisonnement : le vendeur du salon n’a aucun accès au snack partenaire')
  const removeStaff = async (location, actor, target) => (await one(
    'select fidelia.rudia_remove_staff($1,$2,$3) as conflict', [location, actor, target],
  )).conflict
  assert.match(await removeStaff(shop, seller, manager), /Accès refusé/)
  assert.match(await removeStaff(shop, manager, manager), /autre gérant/)
  assert.match(await removeStaff(other, seller, seller), /Accès refusé/)
  ok('Équipe : le dernier gérant est conservé et le retrait respecte le rôle et l’établissement')

  await as(manager)
  const zoe = await enroll(shop, 'zoe@example.invalid', { first: 'Zoé', email: false, sms: false, month: '', day: '', ref: (await card(second)).referral_code })
  const sponsorBefore = (await card(second)).count
  let cz = await card(zoe)
  await operate(shop, zoe, cz.version, 'purchase')
  assert.equal((await card(second)).count, Math.min(sponsorBefore + 1, 9))
  cz = await card(zoe)
  await operate(shop, zoe, cz.version, 'reversal', { reason: 'Erreur de caisse' })
  assert.equal((await card(second)).count, sponsorBefore)
  assert.equal((await card(zoe)).referral_rewarded, false)
  ok('Achat du filleul corrigé : le bonus du parrain est annulé')

  await q("update fidelia.cards set wallet_message='Ancien message',wallet_message_at=now()-interval '8 days' where id=$1", [second])
  assert.ok((await one('select fidelia.fidelia_expire_wallet_messages() as n')).n >= 1)
  assert.equal((await card(second)).wallet_message, null)
  const ghost = (await one('select fidelia.fidelia_enroll($1,$2,$3) as id', [shop, 'inconnu@example.invalid', JSON.stringify({ first: 'Inconnu', email: false, sms: false })])).id
  await q("update fidelia.cards set created_at=now()-interval '31 days' where id=$1", [ghost])
  assert.ok((await one('select fidelia.fidelia_purge_unverified() as n')).n >= 1)
  assert.notEqual((await card(ghost)).archived_at, null)
  ok('Message Wallet expiré sans notification, carte jamais confirmée purgée après 30 jours')

  const allowed = async action => (await one('select fidelia_private.billing_allows($1,$2) as allowed', [other, action])).allowed
  await q("update fidelia.shops set billing_required=true,free_members=0 where id=$1", [other])
  await q("update fidelia.settings set value='false'::jsonb where key='launch_free'")
  assert.equal(await allowed('campaign'), false)
  assert.equal(await allowed('member'), false)
  await q("update fidelia.settings set value='true'::jsonb where key='launch_free'")
  assert.equal(await allowed('campaign'), true)
  assert.equal(await allowed('member'), true)
  ok('Lancement gratuit : plafond de membres et verrou de campagne désactivés')

  assert.equal((await one('select fidelia.fidelia_privacy($1,null,null,null,true) as done', [third])).done, true)
  assert.equal((await card(third)).first_name, 'Membre')
  ok('Suppression RGPD : carte anonymisée')
  assert.equal((await one("select count(*) as n from fidelia.notices where shop_id=$1 and kind='reward'", [shop])).n, 1)
  ok('Notification de récompense enregistrée lors de la remise')

  await q('update fidelia.shops set min_interval_minutes=30 where id=$1', [shop])
  const active = await card(second)
  await rejects("select fidelia.fidelia_operate($1,$2,$3,$4,'purchase')", [shop, second, randomUUID(), active.version], /Passage déjà validé/)
  ok('Un deuxième passage avant le délai minimal est refusé')

  const change = randomUUID()
  const updateEmail = { change_card: second, previous_email: (await card(second)).email }
  const nextEmail = 'sacha.nouveau@example.invalid'
  assert.equal((await one('select fidelia.fidelia_member_request($1,$2,$3,$4) as sent', [shop, nextEmail, change, JSON.stringify(updateEmail)])).sent, true)
  assert.equal((await card(second)).email, updateEmail.previous_email)
  assert.equal((await one('select fidelia.fidelia_consume_member($1) as id', [change])).id, second)
  assert.equal((await card(second)).email, nextEmail)
  assert.equal((await one('select fidelia.fidelia_consume_member($1) as id', [change])).id, null)
  ok('Changement d’e-mail activé par un lien à usage unique')

  const closed = (await one('select fidelia.fidelia_close_shop($1,$2) as n', [manager, shop])).n
  assert.ok(closed > 0)
  assert.equal((await one('select suspended from fidelia.shops where id=$1', [shop])).suspended, true)
  assert.equal((await one('select count(*) as n from fidelia.staff where shop_id=$1', [shop])).n, 0)
  assert.ok((await card(second)).archived_at)
  assert.equal((await one('select suspended from fidelia.shops where id=$1', [other])).suspended, false)
  ok('Fermeture limitée à l’établissement sélectionné')

  console.log('\nTous les scénarios passent. Transaction annulée : aucune donnée conservée.')
} catch (error) {
  console.error('\n✗ Échec : ' + (error.message ?? error)); process.exitCode = 1
} finally {
  await db.query('rollback').catch(() => {})
  await db.end().catch(() => {})
}
