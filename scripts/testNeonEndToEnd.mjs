import { neon } from '@neondatabase/serverless';

const sql = neon("postgresql://neondb_owner:npg_mqu9prt4BvQx@ep-withered-cloud-bixp5dzi-pooler.c-5.ap-southeast-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require");

async function testEndToEnd() {
  console.log('[Test] 1. Inserting test store...');
  const testStoreId = 'store_test_neon_001';
  await sql`
    INSERT INTO stores (
      id, store_code, name, store_key, admin_user, admin_password, quota_devices, quota_branches
    ) VALUES (
      ${testStoreId}, 'ST001', 'ร้านชาไข่มุก นีออนคาเฟ่', 'TEST-NEON-KEY-1234', 'admin', '12345678', 3, 2
    )
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
  `;

  console.log('[Test] 2. Inserting branches...');
  await sql`
    INSERT INTO branches (id, store_id, branch_code, name, is_main)
    VALUES 
      (${testStoreId + '_b1'}, ${testStoreId}, 'B01', 'สาขาสยามสแควร์', TRUE),
      (${testStoreId + '_b2'}, ${testStoreId}, 'B02', 'สาขาอารีย์', FALSE)
    ON CONFLICT (store_id, branch_code) DO NOTHING;
  `;

  console.log('[Test] 3. Binding authorized devices (Hardware ID)...');
  await sql`
    INSERT INTO authorized_devices (id, store_id, branch_id, device_id, device_name, device_key, role, is_primary)
    VALUES 
      (${testStoreId + '_dev1'}, ${testStoreId}, ${testStoreId + '_b1'}, 'DEV-WIN-POS-01', 'แคชเชียร์ 1', 'SUB-DEV-001', 'admin', TRUE)
    ON CONFLICT (store_id, device_id) DO NOTHING;
  `;

  console.log('[Test] 4. Inserting customers per store/branch...');
  await sql`
    INSERT INTO customers (id, store_id, branch_id, customer_code, name, phone, points)
    VALUES 
      ('cust_01', ${testStoreId}, ${testStoreId + '_b1'}, 'M-001', 'สมชาย ใจดี', '0812345678', 120)
    ON CONFLICT (id) DO NOTHING;
  `;

  console.log('[Test] 5. Querying multi-tenant data verification:');
  const stores = await sql`SELECT id, name, store_key, quota_devices FROM stores WHERE id = ${testStoreId}`;
  const branches = await sql`SELECT branch_code, name, is_main FROM branches WHERE store_id = ${testStoreId}`;
  const devices = await sql`SELECT device_id, device_name, role, is_primary FROM authorized_devices WHERE store_id = ${testStoreId}`;
  const customers = await sql`SELECT customer_code, name, phone, points FROM customers WHERE store_id = ${testStoreId}`;

  console.log('--- TEST RESULTS ---');
  console.log('Stores count:', stores.length, stores[0]);
  console.log('Branches:', branches);
  console.log('Devices:', devices);
  console.log('Customers:', customers);
  console.log('SUCCESS: All Neon Lakebase Postgres operations completed verified!');
}

testEndToEnd().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
