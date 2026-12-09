import { neon } from '@neondatabase/serverless';
import { createClient } from '@supabase/supabase-js';

const sql = neon('postgresql://neondb_owner:npg_mqu9prt4BvQx@ep-withered-cloud-bixp5dzi-pooler.c-5.ap-southeast-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require');

const MASTER_URL = 'https://pnhtcxumapthwzawplzd.supabase.co';
const MASTER_KEY = 'sb_publishable_drd85mFJI26kn2hAnZf1Qw_QkRM2bdv';
const supabase = createClient(MASTER_URL, MASTER_KEY);

async function inspectAll() {
  console.log('--- 1. Checking Supabase Master DB (store_licenses) ---');
  const { data: supaLicenses, error: supaErr } = await supabase.from('store_licenses').select('*');
  console.log('Supabase store_licenses count:', supaLicenses?.length || 0);
  if (supaLicenses) {
    console.log(supaLicenses.map(l => ({
      store_id: l.store_id,
      store_name: l.store_name,
      license_key: l.license_key,
      is_demo: l.features_json?.is_demo_store,
      system_type: l.system_type
    })));
  }

  console.log('\n--- 2. Checking Supabase authorized_devices ---');
  const { data: supaDevs } = await supabase.from('authorized_devices').select('*');
  console.log('Supabase devices count:', supaDevs?.length || 0);
  if (supaDevs) {
    console.log(supaDevs);
  }

  console.log('\n--- 3. Checking Neon DB stores ---');
  const neonStores = await sql`SELECT id, name, store_key, system_type FROM stores;`;
  console.log('Neon stores:', neonStores);
}

inspectAll().catch(console.error);
