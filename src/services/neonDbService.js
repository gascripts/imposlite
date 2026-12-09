import { neon } from '@neondatabase/serverless';

// Neon pooled connection URL (configured in .env via neon deploy)
const NEON_DATABASE_URL = 
  import.meta.env?.VITE_NEON_DATABASE_URL || 
  import.meta.env?.DATABASE_URL || 
  "postgresql://neondb_owner:npg_mqu9prt4BvQx@ep-withered-cloud-bixp5dzi-pooler.c-5.ap-southeast-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require";

// Safe client initializer
export const sql = neon(NEON_DATABASE_URL);

/**
 * -------------------------------------------------------------
 * 1. MULTI-TENANT STORES & BRANCHES
 * -------------------------------------------------------------
 */

export async function fetchStoreByStoreKey(storeKey) {
  try {
    const formatted = (storeKey || '').trim().toUpperCase();
    const rows = await sql`
      SELECT * FROM stores WHERE store_key = ${formatted} LIMIT 1;
    `;
    return rows[0] || null;
  } catch (err) {
    console.error('[Neon] fetchStoreByStoreKey failed:', err);
    return null;
  }
}

export async function syncStoreToNeon(storeData) {
  try {
    const {
      storeId,
      storeKey,
      storeName,
      ownerName = '',
      phone = '',
      adminUser = '',
      adminPass = '',
      systemType = 'lite',
      quotaDevices = 1,
      quotaBranches = 1,
      gasUrl = '',
      spreadsheetId = '',
      branches = []
    } = storeData;

    if (!storeId || !storeKey) return false;

    // Upsert store
    await sql`
      INSERT INTO stores (
        id, store_code, name, owner_name, phone, store_key, 
        admin_user, admin_password, system_type, quota_devices, 
        quota_branches, is_active, gas_url, spreadsheet_id, updated_at
      )
      VALUES (
        ${storeId}, ${storeId}, ${storeName}, ${ownerName}, ${phone}, ${storeKey.toUpperCase()},
        ${adminUser}, ${adminPass}, ${systemType}, ${quotaDevices},
        ${quotaBranches}, TRUE, ${gasUrl}, ${spreadsheetId}, NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        owner_name = EXCLUDED.owner_name,
        phone = EXCLUDED.phone,
        store_key = EXCLUDED.store_key,
        admin_user = EXCLUDED.admin_user,
        admin_password = EXCLUDED.admin_password,
        quota_devices = EXCLUDED.quota_devices,
        quota_branches = EXCLUDED.quota_branches,
        gas_url = EXCLUDED.gas_url,
        spreadsheet_id = EXCLUDED.spreadsheet_id,
        updated_at = NOW();
    `;

    // Upsert branches if provided
    if (Array.isArray(branches) && branches.length > 0) {
      for (const b of branches) {
        await sql`
          INSERT INTO branches (
            id, store_id, branch_code, name, phone, address, branch_key, is_main, is_active, updated_at
          )
          VALUES (
            ${b.id || `${storeId}-${b.branchCode || 'main'}`},
            ${storeId},
            ${b.branchCode || 'main'},
            ${b.name || 'สาขาหลัก'},
            ${b.phone || ''},
            ${b.address || ''},
            ${b.branchKey || ''},
            ${b.isMain ?? true},
            TRUE,
            NOW()
          )
          ON CONFLICT (store_id, branch_code) DO UPDATE SET
            name = EXCLUDED.name,
            phone = EXCLUDED.phone,
            address = EXCLUDED.address,
            branch_key = EXCLUDED.branch_key,
            updated_at = NOW();
        `;
      }
    }

    return true;
  } catch (err) {
    console.error('[Neon] syncStoreToNeon error:', err);
    return false;
  }
}

/**
 * -------------------------------------------------------------
 * 2. MULTI-DEVICE & HARDWARE IDENTIFICATION BINDING
 * -------------------------------------------------------------
 */

export async function registerDeviceInNeon({
  storeId,
  branchId = null,
  deviceId,
  deviceName,
  deviceKey,
  role = 'cashier',
  isPrimary = false
}) {
  try {
    const id = `${storeId}-${deviceId}`;
    const rows = await sql`
      INSERT INTO authorized_devices (
        id, store_id, branch_id, device_id, device_name, device_key, role, is_primary, last_active
      )
      VALUES (
        ${id}, ${storeId}, ${branchId}, ${deviceId}, ${deviceName}, ${deviceKey}, ${role}, ${isPrimary}, NOW()
      )
      ON CONFLICT (store_id, device_id) DO UPDATE SET
        device_name = EXCLUDED.device_name,
        device_key = COALESCE(EXCLUDED.device_key, authorized_devices.device_key),
        role = EXCLUDED.role,
        last_active = NOW()
      RETURNING *;
    `;
    return rows[0];
  } catch (err) {
    console.error('[Neon] registerDeviceInNeon error:', err);
    return null;
  }
}

export async function fetchStoreDevicesFromNeon(storeId) {
  try {
    return await sql`
      SELECT * FROM authorized_devices WHERE store_id = ${storeId} ORDER BY is_primary DESC, created_at ASC;
    `;
  } catch (err) {
    console.error('[Neon] fetchStoreDevicesFromNeon error:', err);
    return [];
  }
}

/**
 * -------------------------------------------------------------
 * 3. MULTI-BRANCH CUSTOMERS & MEMBERS
 * -------------------------------------------------------------
 */

export async function fetchCustomersFromNeon(storeId, branchId = null) {
  try {
    if (branchId) {
      return await sql`
        SELECT * FROM customers WHERE store_id = ${storeId} AND branch_id = ${branchId} ORDER BY created_at DESC;
      `;
    }
    return await sql`
      SELECT * FROM customers WHERE store_id = ${storeId} ORDER BY created_at DESC;
    `;
  } catch (err) {
    console.error('[Neon] fetchCustomersFromNeon error:', err);
    return [];
  }
}

export async function upsertCustomerInNeon(storeId, customer) {
  try {
    const id = customer.id || `cust_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const rows = await sql`
      INSERT INTO customers (
        id, store_id, branch_id, customer_code, name, phone, email, points, total_spent, updated_at
      )
      VALUES (
        ${id}, ${storeId}, ${customer.branchId || null}, ${customer.customerCode || null},
        ${customer.name}, ${customer.phone || null}, ${customer.email || null},
        ${customer.points || 0}, ${customer.totalSpent || 0}, NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        phone = EXCLUDED.phone,
        email = EXCLUDED.email,
        points = EXCLUDED.points,
        total_spent = EXCLUDED.total_spent,
        updated_at = NOW()
      RETURNING *;
    `;
    return rows[0];
  } catch (err) {
    console.error('[Neon] upsertCustomerInNeon error:', err);
    return null;
  }
}

/**
 * -------------------------------------------------------------
 * 4. MULTI-BRANCH PRODUCTS & MENU ITEMS
 * -------------------------------------------------------------
 */

export async function fetchProductsFromNeon(storeId, branchId = null) {
  try {
    if (branchId) {
      return await sql`
        SELECT * FROM products WHERE store_id = ${storeId} AND (branch_id = ${branchId} OR branch_id IS NULL) ORDER BY category, name;
      `;
    }
    return await sql`
      SELECT * FROM products WHERE store_id = ${storeId} ORDER BY category, name;
    `;
  } catch (err) {
    console.error('[Neon] fetchProductsFromNeon error:', err);
    return [];
  }
}

export async function saveProductToNeon(storeId, product) {
  try {
    const id = product.id || `prod_${Date.now()}`;
    const rows = await sql`
      INSERT INTO products (
        id, store_id, branch_id, category, name, price, cost, image_url, is_available, options, updated_at
      )
      VALUES (
        ${id}, ${storeId}, ${product.branchId || null}, ${product.category || 'เครื่องดื่ม'},
        ${product.name}, ${product.price || 0}, ${product.cost || 0}, ${product.imageUrl || ''},
        ${product.isAvailable ?? true}, ${JSON.stringify(product.options || [])}::jsonb, NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        category = EXCLUDED.category,
        name = EXCLUDED.name,
        price = EXCLUDED.price,
        cost = EXCLUDED.cost,
        image_url = EXCLUDED.image_url,
        is_available = EXCLUDED.is_available,
        options = EXCLUDED.options,
        updated_at = NOW()
      RETURNING *;
    `;
    return rows[0];
  } catch (err) {
    console.error('[Neon] saveProductToNeon error:', err);
    return null;
  }
}

/**
 * -------------------------------------------------------------
 * 5. MULTI-BRANCH ORDERS & TRANSACTIONS
 * -------------------------------------------------------------
 */

export async function recordOrderInNeon(storeId, order) {
  try {
    const id = order.id || `ord_${Date.now()}`;
    const rows = await sql`
      INSERT INTO orders (
        id, store_id, branch_id, order_number, device_id, cashier_name,
        customer_id, total_amount, discount, net_amount, payment_method, status, items
      )
      VALUES (
        ${id}, ${storeId}, ${order.branchId || null}, ${order.orderNumber || id},
        ${order.deviceId || null}, ${order.cashierName || 'Cashier'},
        ${order.customerId || null}, ${order.totalAmount || 0}, ${order.discount || 0},
        ${order.netAmount || 0}, ${order.paymentMethod || 'cash'},
        ${order.status || 'completed'}, ${JSON.stringify(order.items || [])}::jsonb
      )
      RETURNING *;
    `;
    return rows[0];
  } catch (err) {
    console.error('[Neon] recordOrderInNeon error:', err);
    return null;
  }
}
