import { neon } from '@neondatabase/serverless';

// Default connection string from Neon AWS ap-southeast-1 pooler
const connectionString = process.env.DATABASE_URL || "postgresql://neondb_owner:npg_mqu9prt4BvQx@ep-withered-cloud-bixp5dzi-pooler.c-5.ap-southeast-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require";

const sql = neon(connectionString);

async function initSchema() {
  console.log('[Neon] Initializing Multi-Tenant / Multi-Branch database schema...');

  // 1. Stores Table
  await sql`
    CREATE TABLE IF NOT EXISTS stores (
      id TEXT PRIMARY KEY,
      store_code TEXT UNIQUE,
      name TEXT NOT NULL,
      owner_name TEXT,
      phone TEXT,
      store_key TEXT UNIQUE NOT NULL,
      admin_user TEXT,
      admin_password TEXT,
      system_type TEXT DEFAULT 'lite',
      quota_devices INT DEFAULT 1,
      quota_branches INT DEFAULT 1,
      is_active BOOLEAN DEFAULT TRUE,
      gas_url TEXT,
      spreadsheet_id TEXT,
      settings JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;

  // 2. Branches Table (รองรับร้านค้าหลายสาขา)
  await sql`
    CREATE TABLE IF NOT EXISTS branches (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      branch_code TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT,
      address TEXT,
      branch_key TEXT,
      is_main BOOLEAN DEFAULT FALSE,
      is_active BOOLEAN DEFAULT TRUE,
      settings JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(store_id, branch_code)
    );
  `;

  // 3. Authorized Devices (ผูกอุปกรณ์ / จุด POS / MAC / Hardware ID ประจำสาขา)
  await sql`
    CREATE TABLE IF NOT EXISTS authorized_devices (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
      device_id TEXT NOT NULL,
      device_name TEXT NOT NULL,
      device_key TEXT UNIQUE,
      role TEXT DEFAULT 'cashier',
      is_primary BOOLEAN DEFAULT FALSE,
      status TEXT DEFAULT 'active',
      last_active TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(store_id, device_id)
    );
  `;

  // 4. Products / Menu Items (รองรับแยกรายร้าน และแยกรายสาขา)
  await sql`
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      branch_id TEXT REFERENCES branches(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      name TEXT NOT NULL,
      price NUMERIC(10, 2) NOT NULL DEFAULT 0,
      cost NUMERIC(10, 2) DEFAULT 0,
      image_url TEXT,
      is_available BOOLEAN DEFAULT TRUE,
      options JSONB DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;

  // 5. Customers (ลูกค้ารายร้าน / รายสาขา / ระบบสมาชิก)
  await sql`
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
      customer_code TEXT,
      name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      points INT DEFAULT 0,
      total_spent NUMERIC(12, 2) DEFAULT 0,
      social_id TEXT,
      social_provider TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;

  // 6. Orders (ออเดอร์ขาย บันทึกรายร้าน / สาขา / แคชเชียร์)
  await sql`
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
      order_number TEXT NOT NULL,
      device_id TEXT,
      cashier_name TEXT,
      customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
      total_amount NUMERIC(12, 2) NOT NULL,
      discount NUMERIC(10, 2) DEFAULT 0,
      net_amount NUMERIC(12, 2) NOT NULL,
      payment_method TEXT DEFAULT 'cash',
      status TEXT DEFAULT 'completed',
      items JSONB NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;

  console.log('[Neon] Schema creation verified successfully!');

  // Test query
  const res = await sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;`;
  console.log('[Neon] Current tables in Postgres:', res.map(r => r.table_name));
}

initSchema().catch(err => {
  console.error('[Neon] Schema init failed:', err);
  process.exit(1);
});
