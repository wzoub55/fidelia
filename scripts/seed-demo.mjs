// Crée les deux commerces fictifs « Atelier Coupe » et « Le Plat du Jour » et invite leur gérant.
// npm run seed:demo -- --apply-demo
import pg from 'pg'
import { databaseConfig, required } from './config.mjs'

const client = new pg.Client(databaseConfig())
try {
  if (!process.argv.includes('--apply-demo')) throw new Error('Indiquez --apply-demo pour créer explicitement les deux commerces fictifs.')
  const email = required('RUDIA_DEMO_MANAGER_EMAIL', 'FIDELIA_DEMO_MANAGER_EMAIL').toLowerCase()
  const adminEmail = required('RUDIA_DEMO_ADMIN_EMAIL', 'FIDELIA_DEMO_ADMIN_EMAIL').toLowerCase()
  await client.connect()
  // L’administrateur dispose d’un compte même avant sa première connexion.
  const admin = (await client.query(`insert into fidelia.users(email,email_confirmed_at) values($1,now())
    on conflict(email) do update set email=excluded.email returning id`, [adminEmail])).rows[0].id
  await client.query('insert into fidelia.platform_admins(user_id) values($1) on conflict do nothing', [admin])
  for (const sample of [{ slug: 'atelier-coupe-demo', name: 'Atelier Coupe', type: 'salon' }, { slug: 'le-plat-du-jour-demo', name: 'Le Plat du Jour', type: 'food' }]) {
    const current = (await client.query('select id,is_demo from fidelia.shops where slug=$1', [sample.slug])).rows[0]
    if (current && !current.is_demo) throw new Error('Le nom court ' + sample.slug + ' correspond à un établissement actif.')
    if (!current) {
      await client.query('select fidelia.create_fidelia_shop(p_actor => $1, p_email => $2, p_name => $3, p_slug => $4, p_zone => $5, p_template => $6, p_manager_email => $7, p_demo => true)',
        [admin, adminEmail, sample.name, sample.slug, 'Europe/Paris', sample.type, email])
      console.log(sample.name + ' créé. Invitation enregistrée pour ' + email + '.')
    } else console.log(sample.name + ' existe déjà.')
    console.log(required('APP_ORIGIN').replace(/\/$/, '') + '/affiche/' + sample.slug)
  }
} catch (error) { console.error(error.message); process.exitCode = 1 } finally { await client.end().catch(() => {}) }
