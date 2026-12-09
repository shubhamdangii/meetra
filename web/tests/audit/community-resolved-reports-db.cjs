const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();const read=p=>fs.readFileSync(path.resolve(__dirname,'../../..',p),'utf8');try{
  await db.exec(read('supabase/tests/community_resolved_reports.sql'));
  await db.exec(read('supabase/migrations/20261209141000_community_resolved_reports.sql'));
  assert.equal((await db.query("select has_function_privilege('anon','public.community_admin_resolved_reports()','execute') as allowed")).rows[0].allowed,false);
  await db.exec('set role authenticated');
  await assert.rejects(db.query('select public.community_admin_resolved_reports()'),/Main admins only/);
  await db.exec("set test.admin='true'");
  const rows=(await db.query('select public.community_admin_resolved_reports() as reports')).rows[0].reports;
  assert.deepEqual(rows.map(r=>r.id),[2]);
  console.log('PASS resolved reports only; anonymous and nonadmin access denied');
}finally{await db.close()}})().catch(e=>{console.error(e);process.exitCode=1});
