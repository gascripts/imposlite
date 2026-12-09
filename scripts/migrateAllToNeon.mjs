import { neon } from '@neondatabase/serverless';
import { createClient } from '@supabase/supabase-js';

const NEON_URL = 'postgresql://neondb_owner:npg_mqu9prt4BvQx@ep-withered-cloud-bixp5dzi-pooler.c-5.ap-southeast-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require';
const sql = neon(NEON_URL);

const MASTER_URL = 'https://pnhtcxumapthwzawplzd.supabase.co';
const MASTER_KEY = 'sb_publishable_drd85mFJI26kn2hAnZf1Qw_QkRM2bdv';
const supabase = createClient(MASTER_URL, MASTER_KEY);

// รายการเมนูตัวอย่างมาตรฐานสำหรับร้านเครื่องดื่ม/คาเฟ่
const SAMPLE_MENU_ITEMS = [
  { id: 'm1', name: 'ชาไทยต้นตำรับ (Original Thai Tea)', category: 'ชาไทย & ชานม', price: 35, cost: 12, imageUrl: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=400&auto=format&fit=crop' },
  { id: 'm2', name: 'ชานมไต้หวันไข่มุก (Taiwan Milk Tea)', category: 'ชาไทย & ชานม', price: 40, cost: 15, imageUrl: 'https://images.unsplash.com/photo-1525385133512-2f3bdd039054?w=300&auto=format&fit=crop' },
  { id: 'm3', name: 'ชาเขียวนมมัทฉะ (Matcha Green Tea)', category: 'ชาไทย & ชานม', price: 45, cost: 18, imageUrl: 'https://images.unsplash.com/photo-1536256263959-770b48d82b0a?w=300&auto=format&fit=crop' },
  { id: 'm4', name: 'อเมริกาโน่เย็น (Iced Americano)', category: 'กาแฟสด', price: 40, cost: 10, imageUrl: 'https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?w=300&auto=format&fit=crop' },
  { id: 'm5', name: 'เอสเพรสโซ่เย็น (Iced Espresso)', category: 'กาแฟสด', price: 45, cost: 12, imageUrl: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=300&auto=format&fit=crop' },
  { id: 'm6', name: 'ลาเต้เย็นคั่วหอม (Iced Latte)', category: 'กาแฟสด', price: 50, cost: 16, imageUrl: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?w=300&auto=format&fit=crop' },
  { id: 'm7', name: 'ชาพีชน้ำผึ้งมะนาว (Peach Honey Lemon)', category: 'ชาผลไม้ & โซดา', price: 45, cost: 14, imageUrl: 'https://images.unsplash.com/photo-1556881286-fc6915169721?w=300&auto=format&fit=crop' },
  { id: 'm8', name: 'ชาลิ้นจี่ทับทิมโซดา (Lychee Ruby Soda)', category: 'ชาผลไม้ & โซดา', price: 40, cost: 12, imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=300&auto=format&fit=crop' },
  { id: 'm9', name: 'โกโก้เข้มข้นพรีเมียม (Dark Cocoa)', category: 'ช็อกโกแลต & โกโก้', price: 45, cost: 15, imageUrl: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=300&auto=format&fit=crop' },
  { id: 'm10', name: 'ครัวซองต์เนยสดฝรั่งเศส (Butter Croissant)', category: 'เบเกอรี่ & ของว่าง', price: 65, cost: 25, imageUrl: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=300&auto=format&fit=crop' }
];

async function seedDefaultProductsForStore(storeId, branchId = null) {
  for (const item of SAMPLE_MENU_ITEMS) {
    const prodId = `${storeId}_${item.id}`;
    await sql`
      INSERT INTO products (
        id, store_id, branch_id, category, name, price, cost, image_url, is_available, updated_at
      )
      VALUES (
        ${prodId}, ${storeId}, ${branchId}, ${item.category}, ${item.name}, ${item.price}, ${item.cost}, ${item.imageUrl}, TRUE, NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        price = EXCLUDED.price,
        cost = EXCLUDED.cost,
        category = EXCLUDED.category,
        image_url = EXCLUDED.image_url;
    `;
  }
}

async function migrateAll() {
  console.log('[Migration] Fetching all store licenses and devices from Supabase Master DB...');
  const { data: licenses } = await supabase.from('store_licenses').select('*');
  const { data: devices } = await supabase.from('authorized_devices').select('*');

  console.log(`[Migration] Found ${licenses?.length || 0} stores to migrate to Neon Postgres.`);

  for (const lic of (licenses || [])) {
    const isDemo = lic.features_json?.is_demo_store || lic.store_id.includes('DEMO');
    const systemType = lic.system_type || (lic.store_id.includes('LITE') ? 'lite' : 'pro');
    const branches = lic.branches_json || [
      { id: `${lic.store_id}-main`, branchCode: 'main', name: 'สำนักงานใหญ่ / สาขาหลัก', isMain: true }
    ];

    console.log(`[Neon] Migrating Store: [${lic.store_id}] ${lic.store_name}...`);

    await sql`
      INSERT INTO stores (
        id, store_code, name, owner_name, phone, store_key,
        admin_user, admin_password, system_type, quota_devices, quota_branches,
        is_active, gas_url, spreadsheet_id, settings, updated_at
      )
      VALUES (
        ${lic.store_id}, ${lic.store_id}, ${lic.store_name},
        ${lic.owner_name || 'เจ้าของร้าน'}, ${lic.phone || ''}, ${lic.license_key},
        ${lic.admin_username || 'admin'}, ${lic.admin_password_hash || '12345678'},
        ${systemType}, ${lic.max_devices || 3}, ${lic.max_branches || 1},
        ${lic.status === 'active'}, ${lic.gas_url || ''}, ${lic.spreadsheet_id || ''},
        ${JSON.stringify({ is_demo: isDemo, features: lic.features_json || {} })}::jsonb,
        NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        store_key = EXCLUDED.store_key,
        admin_user = EXCLUDED.admin_user,
        admin_password = EXCLUDED.admin_password,
        quota_devices = EXCLUDED.quota_devices,
        quota_branches = EXCLUDED.quota_branches,
        settings = EXCLUDED.settings,
        updated_at = NOW();
    `;

    // Branches
    for (const b of branches) {
      const bCode = b.branchCode || b.id || 'main';
      const bId = `${lic.store_id}-${bCode}`;
      await sql`
        INSERT INTO branches (
          id, store_id, branch_code, name, phone, address, branch_key, is_main, is_active, updated_at
        )
        VALUES (
          ${bId}, ${lic.store_id}, ${bCode}, ${b.name || 'สาขาหลัก'},
          ${b.phone || ''}, ${b.address || ''}, ${b.branchKey || ''}, ${b.isMain ?? true}, TRUE, NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          updated_at = NOW();
      `;

      // Seed default sample menu items for each store & branch so newly created stores have full sample menu & categories!
      await seedDefaultProductsForStore(lic.store_id, bId);
    }
  }

  // Migrate authorized devices
  console.log(`[Migration] Migrating ${devices?.length || 0} authorized devices...`);
  for (const dev of (devices || [])) {
    // Find store corresponding to this device
    const lic = (licenses || []).find(l => l.id === dev.license_id);
    if (!lic) continue;

    const devRecId = `${lic.store_id}-${dev.device_id}`;
    await sql`
      INSERT INTO authorized_devices (
        id, store_id, branch_id, device_id, device_name, device_key, role, is_primary, status, last_active
      )
      VALUES (
        ${devRecId}, ${lic.store_id}, NULL, ${dev.device_id}, ${dev.device_name || 'POS Terminal'},
        ${dev.device_key || null}, 'cashier', ${dev.device_name?.includes('Primary') || dev.device_name?.includes('หลัก')},
        'active', ${dev.last_active_at || new Date().toISOString()}
      )
      ON CONFLICT (store_id, device_id) DO UPDATE SET
        device_name = EXCLUDED.device_name,
        last_active = NOW();
    `;
  }

  console.log('\n--- VERIFICATION IN NEON ---');
  const countStores = await sql`SELECT count(*) FROM stores;`;
  const countBranches = await sql`SELECT count(*) FROM branches;`;
  const countDevices = await sql`SELECT count(*) FROM authorized_devices;`;
  const countProducts = await sql`SELECT count(*) FROM products;`;
  const demoStores = await sql`SELECT id, name, store_key FROM stores WHERE id LIKE '%DEMO%';`;

  console.log('Stores in Neon:', countStores[0].count);
  console.log('Branches in Neon:', countBranches[0].count);
  console.log('Devices in Neon:', countDevices[0].count);
  console.log('Sample Products in Neon:', countProducts[0].count);
  console.log('Demo Stores persistent in Neon:', demoStores);
}

migrateAll().catch(err => {
  console.error('[Migration failed]:', err);
  process.exit(1);
});
