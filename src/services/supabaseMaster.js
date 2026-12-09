import { createClient } from '@supabase/supabase-js';

// ค่า Environment Variables สำหรับ Master Licensing Database (Supabase Project: licensapp)
const MASTER_URL = import.meta.env.VITE_SUPABASE_MASTER_URL || 'https://pnhtcxumapthwzawplzd.supabase.co';
const MASTER_KEY = import.meta.env.VITE_SUPABASE_MASTER_ANON_KEY || 'sb_publishable_drd85mFJI26kn2hAnZf1Qw_QkRM2bdv';
const GAS_WEBHOOK_URL = import.meta.env.VITE_GAS_WEBHOOK_URL || '';
const APP_CODE = import.meta.env.VITE_APP_CODE || 'pos_drink';

// สร้าง Supabase Client สำหรับฐานข้อมูลแม่ของเจ้าของระบบ (Master Licensing DB: licensapp)
export const supabaseMaster = MASTER_URL && MASTER_KEY
  ? createClient(MASTER_URL, MASTER_KEY, {
      auth: { persistSession: false }
    })
  : null;

/**
 * 1. ตรวจสอบ License Key และโควต้าเครื่องกับ Master Licensing DB (licensapp)
 */
export async function verifyLicenseWithMaster(
  licenseKey,
  deviceId,
  currentDomain = typeof window !== 'undefined' ? window.location.origin : '',
  clientType = 'web'
) {
  if (GAS_WEBHOOK_URL) {
    try {
      const gasRes = await fetch(`${GAS_WEBHOOK_URL}?key=${encodeURIComponent(licenseKey)}&devId=${encodeURIComponent(deviceId)}&domain=${encodeURIComponent(currentDomain)}`);
      if (gasRes.ok) {
        return await gasRes.json();
      }
    } catch (e) {
      console.warn('[GAS Webhook] ตรวจสอบผ่าน GAS ไม่สำเร็จ กำลังตรวจตรงกับ Supabase Master...', e.message);
    }
  }

  if (!supabaseMaster) {
    console.info('[Master DB] กำลังทำงานใน Offline / Local Standalone Mode');
    return null;
  }

  try {
    const { data, error } = await supabaseMaster.rpc('verify_license_v2', {
      p_app_code: APP_CODE,
      p_license_key: licenseKey,
      p_device_id: deviceId,
      p_request_domain: currentDomain,
      p_client_type: clientType,
      p_device_name: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 50) : 'Browser Device'
    });

    if (error) throw error;
    return data;
  } catch (err) {
    console.warn('[Master DB] เรียก RPC verify_license_v2 ไม่สำเร็จ:', err.message);
    return null;
  }
}

/**
 * 2. ส่งข้อมูล Device ID ให้เจ้าของระบบเพื่อขออนุมัติที่ licensapp
 */
export async function submitDeviceIdForApproval(licenseKey, deviceId, deviceName = 'POS Lite Client') {
  if (!supabaseMaster) {
    return { success: true, mode: 'local' };
  }

  try {
    const { data, error } = await supabaseMaster.rpc('register_device_public', {
      p_license_key: licenseKey,
      p_device_id: deviceId,
      p_device_name: deviceName,
      p_registered_domain: typeof window !== 'undefined' ? window.location.origin : ''
    });

    if (error) throw error;
    if (data?.success === false) throw new Error(data.error || 'ไม่สามารถลงทะเบียนอุปกรณ์ได้');
    return { success: true, mode: 'supabase' };
  } catch (err) {
    console.warn('[Master DB] ขออนุมัติอุปกรณ์ไม่สำเร็จ:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 3. ส่งข้อมูลแจ้งเตือนไปยัง Google Apps Script Webhook
 */
export async function sendTelemetryToGas(payload) {
  if (!GAS_WEBHOOK_URL) return;

  try {
    await fetch(GAS_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        appCode: APP_CODE,
        timestamp: new Date().toISOString()
      }),
      mode: 'no-cors'
    });
  } catch (err) {
    console.warn('[GAS Telemetry] ส่งข้อมูลไปยัง Google Apps Script ไม่สำเร็จ:', err.message);
  }
}

/**
 * 4. ดึงข้อมูลร้านค้าและลิขสิทธิ์จาก Master Licensing DB (licensapp)
 */
export async function fetchStoresFromMaster(lookup = null) {
  if (!supabaseMaster || !lookup) return null;
  try {
    const { data, error } = await supabaseMaster.rpc('get_store_public', { p_lookup: lookup });
    if (error) throw error;
    if (!data) return null;

    const lic = typeof data === 'string' ? JSON.parse(data) : data;
    const feat = lic.features_json || {};
    const isDemo = feat.is_demo_store !== undefined
      ? feat.is_demo_store
      : (lic.store_id?.includes('DEMO') || lic.license_key?.includes('DEMO') || lic.store_slug?.includes('demo'));

    return [{
      storeId: lic.store_id,
      storeSlug: lic.store_slug || lic.store_id.toLowerCase().replace(/[^a-z0-9]/g, ''),
      storeName: lic.store_name,
      ownerKey: lic.license_key,
      adminUser: lic.admin_user || 'admin',
      adminPass: lic.admin_pass || '',
      adminEmail: lic.contact_email || lic.admin_email || '',
      contactPerson: lic.contact_name || lic.contact_person || '',
      phone: lic.contact_phone || '',
      spreadsheetId: feat.spreadsheetId || lic.spreadsheet_id || lic.branches_json?.[0]?.spreadsheetId || '',
      platform: 'imposlite',
      edition: 'lite',
      isDemoStore: Boolean(isDemo),
      expiry: lic.expiry_date || '2028-12-31T23:59:59Z',
      maxDevices: lic.max_devices || 3,
      themeColor: lic.theme_color || '#F59E0B',
      staffMembers: lic.staff_json || [],
      branches: lic.branches_json || [],
      authorizedDevices: (lic.authorized_devices || []).map((d) => ({
        id: d.device_id,
        name: d.device_name || 'อุปกรณ์',
        isApproved: d.is_approved !== false,
        deviceKey: d.device_key || ''
      }))
    }];
  } catch (err) {
    console.warn('[Master DB] ดึงข้อมูลร้านค้าจาก Supabase Master ไม่สำเร็จ:', err.message);
    return null;
  }
}

/**
 * 5. ซิงค์ร้านค้าขึ้น Master Licensing DB (licensapp) เท่านั้น (ไม่เชื่อมโยงไป iampos)
 */
export async function syncStoreToMaster(store) {
  if (!supabaseMaster || !store?.ownerKey) return;

  try {
    const branchesWithSpreadsheet = Array.isArray(store.branches)
      ? store.branches.map((b) => ({
          ...b,
          edition: 'lite',
          spreadsheetId: store.spreadsheetId || ''
        }))
      : [{ id: 'br-01', name: 'สาขาหลัก', edition: 'lite', spreadsheetId: store.spreadsheetId || '' }];

    const payload = {
      store_name: store.storeName,
      store_slug: store.storeSlug || (store.storeId || 'store').toLowerCase().replace(/[^a-z0-9]/g, ''),
      contact_name: store.contactPerson || '',
      contact_phone: store.phone || '',
      contact_email: store.adminEmail || '',
      theme_color: store.themeColor || '#F59E0B',
      max_devices: store.maxDevices || 3,
      features_json: {
        is_demo_store: !!store.isDemoStore,
        edition: 'lite',
        platform: 'imposlite',
        spreadsheetId: store.spreadsheetId || ''
      },
      staff_json: store.staffMembers || [],
      branches_json: branchesWithSpreadsheet,
      authorized_devices: (store.authorizedDevices || []).map((d) => ({
        device_id: d.id,
        device_name: d.name || 'อุปกรณ์',
        is_approved: d.isApproved !== false,
        device_key: d.deviceKey || '',
        role: d.role || 'cashier',
        branch_id: d.branchId || 'br-01',
        platform: 'web',
        registered_domain: typeof window !== 'undefined' ? window.location.origin : ''
      }))
    };

    const { data, error } = await supabaseMaster.rpc('sync_store_public', {
      p_license_key: store.ownerKey,
      p_payload: payload
    });

    if (error) throw error;
    if (data?.success === false) throw new Error(data.error || 'ไม่สามารถซิงค์ร้านค้าได้');
  } catch (err) {
    console.warn('[Master DB] ซิงค์ร้านค้าขึ้น Master DB ไม่สำเร็จ:', err.message);
  }
}

/**
 * 6. ดึงค่าคอนฟิก Social Login API กลางจาก LicensApp (อ่านอย่างเดียว)
 */
const SOCIAL_CONFIG_KEY = 'social_login';
const CENTRAL_SOCIAL_CACHE_KEY = 'iampos_central_social_login_config';

export const DEFAULT_SOCIAL_CONFIG = {
  lite: {
    domain: 'https://imposlite.web.app',
    lineChannelId: '2004819283',
    lineLiffId: '',
    googleClientId: '1071455706763-7n8l9j0k1m2o3p4q.apps.googleusercontent.com',
    facebookAppId: '1382947192564810',
    smsOtpSenderName: 'IAMPOS'
  }
};

function sanitizeSocialConfig(config = {}) {
  const clean = {};
  Object.entries(config || {}).forEach(([platform, value]) => {
    if (!value || typeof value !== 'object') return;
    const { smsOtpApiKey, lineChannelSecret, ...safe } = value;
    clean[platform] = safe;
  });
  return clean;
}

function mergeSocialConfig(remote) {
  return sanitizeSocialConfig({
    lite: {
      ...DEFAULT_SOCIAL_CONFIG.lite,
      ...((remote && remote.lite) || {})
    }
  });
}

export async function fetchCentralSocialConfigFromMaster() {
  if (!supabaseMaster) {
    try {
      const cached = localStorage.getItem(CENTRAL_SOCIAL_CACHE_KEY);
      return cached ? mergeSocialConfig(JSON.parse(cached)) : DEFAULT_SOCIAL_CONFIG;
    } catch {
      return DEFAULT_SOCIAL_CONFIG;
    }
  }

  try {
    const { data, error } = await supabaseMaster
      .from('app_configs')
      .select('value, updated_at')
      .eq('app_code', 'pos_drink')
      .eq('config_key', SOCIAL_CONFIG_KEY)
      .maybeSingle();

    if (!error && data?.value) {
      const merged = mergeSocialConfig(data.value);
      try {
        localStorage.setItem(CENTRAL_SOCIAL_CACHE_KEY, JSON.stringify(merged));
      } catch {}
      return merged;
    }
  } catch (err) {
    console.warn('[Master DB] ไม่สามารถดึง Central Social Config:', err.message);
  }

  try {
    const cached = localStorage.getItem(CENTRAL_SOCIAL_CACHE_KEY);
    return cached ? mergeSocialConfig(JSON.parse(cached)) : DEFAULT_SOCIAL_CONFIG;
  } catch {
    return DEFAULT_SOCIAL_CONFIG;
  }
}

export async function saveCentralSocialConfigToMaster() {
  console.warn('[Master DB] Social Login config is read-only. Manage it in LicensApp (owner only).');
  return {
    success: false,
    error: 'การตั้งค่า Social Login ถูกจัดการจากศูนย์กลาง LicensApp เท่านั้น (อ่านอย่างเดียว)'
  };
}

/**
 * 7. ซิงค์รายชื่อพนักงาน (User/Pass/Role) และสาขา จาก imposlite ขึ้น Master DB (licensapp)
 */
export async function syncStaffAndBranchesToMaster(licenseKey, staffMembers = null, branches = null) {
  if (!supabaseMaster) {
    return { success: false, error: 'ยังไม่ได้ตั้งค่า Supabase Master' };
  }
  if (!licenseKey || !String(licenseKey).trim()) {
    return { success: false, error: 'ไม่พบ Store Key ของร้าน' };
  }

  try {
    const formattedStaff = Array.isArray(staffMembers)
      ? staffMembers.map((s) => ({
          id: s.id || `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: String(s.name || '').trim(),
          username: String(s.username || '').trim(),
          password: String(s.password || ''),
          role: s.role || 'cashier',
          branchId: s.branchId || 'br-01',
          isActive: s.isActive !== false
        }))
      : null;

    const { data, error } = await supabaseMaster.rpc('update_store_staff_by_key', {
      p_license_key: String(licenseKey).trim(),
      p_staff_json: formattedStaff,
      p_branches_json: Array.isArray(branches) ? branches : null
    });

    if (error) throw error;
    if (data && data.success === false) {
      return { success: false, error: data.error || 'ซิงค์ไม่สำเร็จ' };
    }

    return { success: true, data };
  } catch (err) {
    console.warn('[Master DB] ซิงค์พนักงาน/สาขาไม่สำเร็จ:', err.message);
    return { success: false, error: err.message };
  }
}