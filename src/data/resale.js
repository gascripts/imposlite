import { fetchStoresFromMaster } from '../services/supabaseMaster.js';
import { generateWindowsCdKey } from '../utils/cdkey';

export const DEVICE_STORAGE_KEY = 'neon_boba_device_id_v2';
export const STORE_ACTIVATION_STORAGE_KEY = 'neon_boba_store_activation_v2';
export const RESALE_DATABASE_STORAGE_KEY = 'neon_boba_resale_database_v2';
export const CUSTOMER_STORE_SELECTION_KEY = 'iampos_customer_store_id_v2';
export const DEMO_RESET_STORAGE_KEY = 'iampos_lite_demo_last_reset';

// Dedicated Lite Demo Key (Strictly locked to Demo Store, cannot be used on real stores)
export const DEMO_LITE_STORE_KEY = 'DEMOX-LITE-STORE-2026-TRIAL';
export const DEMO_LITE_STORE_ID = 'STORE-LITE-DEMO';
export const DEMO_STORE_KEY = DEMO_LITE_STORE_KEY;

// Mock orders for demo store simulation
export const DEMO_MOCK_CUSTOMER_ORDERS = [
  {
    orderId: 'ORD-DEMO-101',
    queueNumber: 1,
    tableNo: '02',
    channel: 'table',
    status: 'pending',
    createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    customerName: 'คุณกานดา (Demo ลูกค้า)',
    customerPhone: '089-111-2233',
    paymentMethod: 'promptpay',
    paymentSlipUrl: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop',
    items: [
      {
        cartItemId: 'item-demo-1',
        name: 'ชาไทยต้นตำรับ (Original Thai Tea)',
        size: 'M',
        serving: 'เย็น',
        sweetness: '50%',
        ice: 'ปกติ',
        toppings: [{ id: 't1', name: 'ไข่มุกบราวน์ชูการ์', price: 5 }],
        price: 40,
        qty: 2,
        note: 'หวานน้อย แก้วแรกไม่ใส่หลอด'
      },
      {
        cartItemId: 'item-demo-2',
        name: 'ชานมไต้หวันไข่มุก (Taiwan Milk Tea)',
        size: 'L',
        serving: 'เย็น',
        sweetness: '100%',
        ice: 'ปกติ',
        toppings: [{ id: 't2', name: 'บุกคริสตัลบราวน์', price: 10 }],
        price: 60,
        qty: 1,
        note: ''
      }
    ],
    totalCups: 3,
    subtotal: 140,
    discountAmount: 0,
    netTotal: 140,
    branchId: 'br-01'
  },
  {
    orderId: 'ORD-DEMO-102',
    queueNumber: 2,
    tableNo: 'Takeaway',
    channel: 'takeaway',
    status: 'brewing',
    createdAt: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
    customerName: 'คุณสมศักดิ์',
    customerPhone: '081-444-5566',
    paymentMethod: 'cash',
    items: [
      {
        cartItemId: 'item-demo-3',
        name: 'อเมริกาโน่เย็น (Iced Americano)',
        size: 'M',
        serving: 'เย็น',
        sweetness: '0%',
        ice: 'ปกติ',
        toppings: [],
        price: 40,
        qty: 1,
        note: 'ไม่หวานเลย คั่วกลาง'
      }
    ],
    totalCups: 1,
    subtotal: 40,
    discountAmount: 0,
    netTotal: 40,
    branchId: 'br-01'
  }
];

export const DEMO_MOCK_RECENT_HISTORY = [
  {
    orderId: 'ORD-DEMO-098',
    queueNumber: 98,
    timestamp: new Date(Date.now() - 40 * 60 * 1000).toISOString(),
    items: [
      { name: 'ชาเขียวนมมัทฉะ (Matcha Green Tea)', size: 'M', serving: 'เย็น', sweetness: '50%', ice: 'ปกติ', toppings: [], price: 45, qty: 1 }
    ],
    totalCups: 1,
    subtotal: 45,
    discount: 0,
    total: 45,
    netTotal: 45,
    paymentMethod: 'promptpay',
    cashReceived: 0,
    change: 0,
    status: 'completed',
    storeId: DEMO_LITE_STORE_ID,
    branchId: 'br-01'
  },
  {
    orderId: 'ORD-DEMO-099',
    queueNumber: 99,
    timestamp: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
    items: [
      { name: 'เอสเพรสโซ่เย็น (Iced Espresso)', size: 'L', serving: 'เย็น', sweetness: '100%', ice: 'ปกติ', toppings: [{ name: 'วิปชีสนุ่ม', price: 15 }], price: 70, qty: 1 }
    ],
    totalCups: 1,
    subtotal: 70,
    discount: 0,
    total: 70,
    netTotal: 70,
    paymentMethod: 'cash',
    cashReceived: 100,
    change: 30,
    status: 'completed',
    storeId: DEMO_LITE_STORE_ID,
    branchId: 'br-01'
  }
];

// 1. Generate or retrieve unique persistent Device ID (Fingerprint)
export function getDeviceId() {
  try {
    let devId = localStorage.getItem(DEVICE_STORAGE_KEY);
    if (!devId) {
      const randStr = Math.random().toString(36).substring(2, 7).toUpperCase();
      const num = Math.floor(1000 + Math.random() * 9000);
      devId = `DEV-${randStr}-${num}`;
      localStorage.setItem(DEVICE_STORAGE_KEY, devId);
    }
    return devId;
  } catch {
    return 'DEV-TERMINAL-01';
  }
}

// 2. Pre-configured Resale Registry (Owner Database)
export const DEFAULT_RESALE_STORES = [
  {
    storeId: DEMO_LITE_STORE_ID,
    storeSlug: 'chalite-demo',
    storeName: 'ร้านชาชงดี ชาไทย (Lite Edition Demo)',
    ownerKey: DEMO_LITE_STORE_KEY,
    adminUser: 'demo_admin',
    adminPass: 'demo1234',
    adminEmail: 'demo@iampos.com',
    contactPerson: 'คุณทดสอบ (Demo User)',
    phone: '081-234-5678',
    lineId: '@chalite_demo',
    edition: 'lite',
    isDemoStore: true,
    expiry: '2030-12-31T23:59:59Z',
    maxDevices: 10,
    themeColor: '#059669',
    authorizedDevices: [
      { id: getDeviceId(), name: 'เครื่องแคชเชียร์ Demo', addedAt: new Date().toISOString(), status: 'approved', branchId: 'br-01' }
    ],
    staffMembers: [
      { id: 'st-demo-1', name: 'มานี ชงดี (แคชเชียร์)', username: 'demo_cashier', password: 'demo1234', email: 'cashier@iampos.com', phone: '0812345678', role: 'cashier', branchId: 'br-01' },
      { id: 'st-demo-2', name: 'สมชาย ใจเย็น (บาริสต้า)', username: 'demo_barista', password: 'demo1234', email: 'barista@iampos.com', phone: '0813334444', role: 'barista', branchId: 'br-01' }
    ],
    branches: [
      {
        id: 'br-01',
        code: 'DEMO-01',
        name: 'สาขา 1: ตลาดรวมทรัพย์ อโศก (Demo Flagship)',
        address: 'ถ.อโศกมนตรี แขวงคลองเตยเหนือ เขตวัฒนา กทม.',
        phone: '02-777-8899',
        lineId: '@chalite-demo',
        manager: 'คุณมานี',
        managerPhone: '081-234-5678',
        openingHours: '07:00 - 18:00 น. (เปิดทุกวัน)',
        isUnlocked: true,
        branchKey: 'DEMO-BR01-ASOKE-LITE9',
        dailyTarget: 8000
      },
      {
        id: 'br-02',
        code: 'DEMO-02',
        name: 'สาขา 2: สีลมคอมเพล็กซ์ ชั้น B (Demo)',
        address: 'ชั้น B ศูนย์การค้าสีลมคอมเพล็กซ์ บางรัก กทม.',
        phone: '02-632-1122',
        lineId: '@chalite-silom',
        manager: 'คุณสมชาย',
        managerPhone: '081-333-4444',
        openingHours: '10:00 - 21:00 น. (ตามเวลาห้าง)',
        isUnlocked: true,
        branchKey: 'DEMO-BR02-SILOM-LITE8',
        dailyTarget: 12000
      }
    ]
  },
  {
    storeId: 'STORE-LITE-01',
    storeSlug: 'chalite',
    storeName: 'ร้านชาชงดี ชาไทย (Official)',
    ownerKey: 'LIT01-CHATH-AI99X-82KLP-9V3MT',
    adminUser: 'chalite_admin',
    adminPass: 'admin1234',
    adminEmail: 'chalite@iampos.com',
    contactPerson: 'คุณชาไทย เจ้าของร้าน',
    phone: '082-345-6789',
    lineId: '@chalite_official',
    edition: 'lite',
    spreadsheetId: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
    isDemoStore: false,
    expiry: '2028-12-31T23:59:59Z',
    maxDevices: 5,
    themeColor: '#059669',
    authorizedDevices: [
      { id: getDeviceId(), name: 'เครื่องแคชเชียร์ Lite หน้าร้าน', addedAt: new Date().toISOString(), status: 'approved', branchId: 'br-01' }
    ],
    staffMembers: [
      { id: 'st-lite-1', name: 'มานี แคชเชียร์', username: 'cashier', password: '1234', email: 'manee@iampos.com', phone: '0821113333', role: 'cashier', branchId: 'br-01' },
      { id: 'st-lite-2', name: 'ปิติ ผู้จัดการ', username: 'manager', password: '1234', email: 'piti@iampos.com', phone: '0824445555', role: 'admin', branchId: 'br-01' }
    ],
    branches: [
      {
        id: 'br-01',
        code: 'LITE-01',
        name: 'สาขาหลัก อโศกมนตรี',
        address: 'ถ.อโศกมนตรี แขวงคลองเตยเหนือ เขตวัฒนา กทม.',
        phone: '02-777-8899',
        lineId: '@chalite-asoke',
        manager: 'คุณมานี',
        managerPhone: '082-345-6789',
        openingHours: '07:00 - 17:00 น.',
        isUnlocked: true,
        branchKey: 'ASOKE-LITE9-9X82K-LP9V3-MT74C',
        dailyTarget: 8000
      },
      {
        id: 'br-02',
        code: 'LITE-02',
        name: 'สาขา 2 เซ็นทรัลพระราม 9',
        address: 'ชั้น G เซ็นทรัลพระราม 9 ถ.รัชดาภิเษก ห้วยขวาง กทม.',
        phone: '02-160-5544',
        lineId: '@chalite-rama9',
        manager: 'คุณปิติ',
        managerPhone: '082-444-5555',
        openingHours: '10:00 - 21:30 น.',
        isUnlocked: true,
        branchKey: 'RAMA9-LITE9-9X82K-LP9V3-MT74C',
        dailyTarget: 15000
      }
    ]
  },
  {
    storeId: 'STORE-ABC',
    storeSlug: 'ABC',
    storeName: 'ร้าน ABC Cafe & Bakery',
    ownerKey: 'KEY-ABC-STORE-2026',
    adminUser: 'abc_admin',
    adminPass: 'abc1234',
    adminEmail: 'owner@abc-cafe.com',
    contactPerson: 'คุณเจ้าของร้าน ABC',
    phone: '081-999-8888',
    lineId: '@abc_cafe',
    edition: 'lite',
    isDemoStore: false,
    expiry: '2030-12-31T23:59:59Z',
    maxDevices: 10,
    themeColor: '#0284c7',
    authorizedDevices: [
      { id: getDeviceId(), name: 'เครื่องแคชเชียร์ ABC สาขา 1', addedAt: new Date().toISOString(), status: 'approved', branchId: 'br-01' }
    ],
    staffMembers: [
      { id: 'st-abc-1', name: 'แคชเชียร์ ABC 1', username: 'cashier', password: '1234', email: 'cashier@abc-cafe.com', phone: '0819998888', role: 'cashier', branchId: 'br-01' },
      { id: 'st-abc-2', name: 'แคชเชียร์ ABC 2', username: 'cashier2', password: '1234', email: 'cashier2@abc-cafe.com', phone: '0819997777', role: 'cashier', branchId: 'br-02' }
    ],
    branches: [
      {
        id: 'br-01',
        code: 'ABC-1',
        name: 'สาขา 1: สยามสแควร์ (ABC-1)',
        address: 'สยามสแควร์ ซอย 1 ปทุมวัน กทม.',
        phone: '02-111-2222',
        lineId: '@abc-siam',
        manager: 'ผู้จัดการสาขา 1',
        managerPhone: '081-999-8888',
        openingHours: '08:00 - 21:00 น.',
        isUnlocked: true,
        branchKey: 'ABC01-KEY99-82KLP-9V3MT-74CRW',
        dailyTarget: 10000
      },
      {
        id: 'br-02',
        code: 'ABC-2',
        name: 'สาขา 2: เซ็นทรัลเวิลด์ (ABC-2)',
        address: 'ชั้น 3 เซ็นทรัลเวิลด์ ราชประสงค์ กทม.',
        phone: '02-333-4444',
        lineId: '@abc-ctw',
        manager: 'ผู้จัดการสาขา 2',
        managerPhone: '081-999-7777',
        openingHours: '10:00 - 22:00 น.',
        isUnlocked: true,
        branchKey: 'ABC02-KEY99-82KLP-9V3MT-74CRW',
        dailyTarget: 15000
      }
    ]
  }
];

export function getResaleDatabase() {
  try {
    const raw = localStorage.getItem(RESALE_DATABASE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {}
  return DEFAULT_RESALE_STORES;
}

export function saveResaleDatabase(data) {
  try {
    localStorage.setItem(RESALE_DATABASE_STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

export function findStoreBySlugOrId(slugOrId) {
  if (!slugOrId) return null;
  let clean = slugOrId.trim();
  if (clean.includes('_mode=')) {
    clean = clean.split('_mode=')[0].trim();
  }
  const cleanLower = clean.toLowerCase();

  if (cleanLower === 'demo' || cleanLower === 'chalite-demo' || cleanLower === 'demo-store') {
    const db = getResaleDatabase();
    return db.find((s) => s.isDemoStore || s.storeId === DEMO_LITE_STORE_ID) || DEFAULT_RESALE_STORES[0];
  }

  const db = getResaleDatabase();
  let found = db.find(
    (s) =>
      (s.storeSlug && s.storeSlug.toLowerCase() === cleanLower) ||
      (s.storeId && s.storeId.toLowerCase() === cleanLower)
  );
  if (found) return found;

  if (cleanLower.includes('-')) {
    const parts = cleanLower.split('-');
    const baseSlug = parts.slice(0, -1).join('-');
    const branchCandidate = db.find(
      (s) =>
        (s.storeSlug && s.storeSlug.toLowerCase() === baseSlug) ||
        (s.storeId && s.storeId.toLowerCase() === baseSlug)
    );
    if (branchCandidate) return branchCandidate;
  }

  found = db.find(
    (s) =>
      (s.ownerKey && s.ownerKey.toLowerCase() === cleanLower) ||
      (s.branches && s.branches.some((b) => b.code && b.code.toLowerCase() === cleanLower))
  );

  return found || null;
}

export function generateCustomerStoreUrl(store, origin = '', branchCodeOrId = '') {
  const domain = origin || (typeof window !== 'undefined' ? window.location.origin : 'https://imposlite.web.app');
  if (!store) return `${domain}/?store=demo_mode=customer`;

  let slug = store.storeSlug || store.storeId;
  if (store.isDemoStore) slug = 'demo';

  if (branchCodeOrId) {
    const branchStr = String(branchCodeOrId).trim();
    if (branchStr.startsWith(slug + '-')) {
      slug = branchStr;
    } else if (branchStr === 'br-02' || branchStr === '2') {
      slug = `${slug}-2`;
    } else if (branchStr === 'br-01' || branchStr === '1') {
      slug = `${slug}-1`;
    } else if (!slug.endsWith(`-${branchStr}`)) {
      slug = `${slug}-${branchStr}`;
    }
  }

  return `${domain}/?store=${encodeURIComponent(slug)}_mode=customer`;
}

export function generateStorePosUrl(store, origin = '', branchCodeOrId = '') {
  const domain = origin || (typeof window !== 'undefined' ? window.location.origin : 'https://imposlite.web.app');
  if (!store) return `${domain}/`;

  let slug = store.storeSlug || store.storeId;
  if (store.isDemoStore) slug = 'demo';

  if (branchCodeOrId) {
    const branchStr = String(branchCodeOrId).trim();
    if (branchStr.startsWith(slug + '-')) {
      slug = branchStr;
    } else if (branchStr === 'br-02' || branchStr === '2') {
      slug = `${slug}-2`;
    } else if (branchStr === 'br-01' || branchStr === '1') {
      slug = `${slug}-1`;
    } else if (!slug.endsWith(`-${branchStr}`)) {
      slug = `${slug}-${branchStr}`;
    }
  }

  return `${domain}/?store=${encodeURIComponent(slug)}`;
}

export function getStoreActivation() {
  try {
    const raw = localStorage.getItem(STORE_ACTIVATION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.isActivated) return parsed;
    }
  } catch {}
  return null;
}

export function saveStoreActivation(act) {
  try {
    localStorage.setItem(STORE_ACTIVATION_STORAGE_KEY, JSON.stringify(act));
  } catch {}
}

export function deactivateCurrentStore() {
  try {
    localStorage.removeItem(STORE_ACTIVATION_STORAGE_KEY);
    sessionStorage.removeItem('iampos_lite_staff_session');
  } catch {}
}

export function checkAndResetDemoStoreIfNeeded(force = false) {
  try {
    const todayStr = new Date().toLocaleDateString('en-CA');
    const lastReset = localStorage.getItem(DEMO_RESET_STORAGE_KEY);

    if (force || !lastReset || lastReset !== todayStr) {
      const demoKeysToClear = [
        'iampos_lite_cached_menu_STORE-LITE-DEMO',
        'iampos_lite_toppings_STORE-LITE-DEMO',
        'iampos_lite_customer_orders_STORE-LITE-DEMO',
        'iampos_lite_shift_STORE-LITE-DEMO_br-01',
        'iampos_lite_shift_STORE-LITE-DEMO_br-02',
        'iampos_lite_shift_STORE-LITE-DEMO',
        'iampos_lite_shift_history_STORE-LITE-DEMO',
        'iampos_lite_recent_history_STORE-LITE-DEMO',
        'iampos_lite_recent_history_STORE-LITE-DEMO_br-01',
        'iampos_lite_recent_history_STORE-LITE-DEMO_br-02',
        'iampos_lite_payment_config_STORE-LITE-DEMO'
      ];
      demoKeysToClear.forEach((k) => localStorage.removeItem(k));

      const act = getStoreActivation();
      if (!act || act.storeId === DEMO_LITE_STORE_ID || act.isDemoStore) {
        localStorage.removeItem('iampos_lite_customer_orders_v1');
        localStorage.removeItem('iampos_lite_recent_history_v1');
        localStorage.removeItem('iampos_lite_cached_menu_v1');
        localStorage.removeItem('iampos_lite_toppings');
        localStorage.removeItem('iampos_lite_shift');
        localStorage.removeItem('iampos_lite_shift_history');
      }

      try {
        localStorage.setItem('iampos_lite_customer_orders_STORE-LITE-DEMO', JSON.stringify(DEMO_MOCK_CUSTOMER_ORDERS));
        localStorage.setItem('iampos_lite_customer_orders_v1', JSON.stringify(DEMO_MOCK_CUSTOMER_ORDERS));
        localStorage.setItem('iampos_lite_recent_history_STORE-LITE-DEMO', JSON.stringify(DEMO_MOCK_RECENT_HISTORY));
        localStorage.setItem('iampos_lite_recent_history_v1', JSON.stringify(DEMO_MOCK_RECENT_HISTORY));
      } catch {}

      localStorage.setItem(DEMO_RESET_STORAGE_KEY, todayStr);
      return true;
    }
  } catch (e) {
    console.error('checkAndResetDemoStoreIfNeeded error:', e);
  }
  return false;
}

export function resetDemoStoreNow() {
  return checkAndResetDemoStoreIfNeeded(true);
}

export function verifyAndActivateStoreKey(inputStoreKey, deviceName = 'เครื่อง POS') {
  return verifyAndActivateStoreLogin(inputStoreKey, '', deviceName);
}

export function verifyAndActivateStoreLogin(userOrKey, password = '', deviceName = 'เครื่อง POS') {
  const cleanInput = (userOrKey || '').trim().toUpperCase();
  const rawInput = (userOrKey || '').trim();
  const db = getResaleDatabase();
  const currentDevId = getDeviceId();

  const isDemoKeyInput = cleanInput === DEMO_LITE_STORE_KEY.toUpperCase();
  if (isDemoKeyInput) {
    const demoStore = db.find((s) => s.storeId === DEMO_LITE_STORE_ID || s.ownerKey.toUpperCase() === DEMO_LITE_STORE_KEY.toUpperCase());
    if (!demoStore) {
      return { valid: false, error: 'ไม่พบข้อมูลร้านค้า Demo Sandbox ในระบบ' };
    }
    checkAndResetDemoStoreIfNeeded();

    const activation = {
      isActivated: true,
      storeId: demoStore.storeId,
      storeSlug: demoStore.storeSlug || 'chalite-demo',
      storeKey: demoStore.ownerKey,
      storeName: demoStore.storeName,
      isDemoStore: true,
      deviceId: currentDevId,
      activatedAt: new Date().toISOString()
    };
    saveStoreActivation(activation);

    return { valid: true, store: demoStore, activation, isDemoStore: true };
  }

  let store = db.find((s) => {
    if (s.ownerKey && s.ownerKey.toUpperCase() === cleanInput) return true;
    if (s.storeId && s.storeId.toUpperCase() === cleanInput) return true;
    if (s.adminUser && s.adminUser.toLowerCase() === rawInput.toLowerCase()) {
      return !password || s.adminPass === password.trim();
    }
    return false;
  });

  if (!store) {
    const isLicenseKeyFormat = cleanInput.length >= 10 && (
      cleanInput.startsWith('LIT') ||
      cleanInput.startsWith('NB-') ||
      cleanInput.includes('-')
    );

    if (isLicenseKeyFormat) {
      const newStoreId = `STORE-${cleanInput.slice(0, 8).replace(/[^A-Z0-9]/g, '')}`;
      const now = new Date();
      now.setFullYear(now.getFullYear() + 1);

      // Check if localStorage has registered store name
      const registeredName = typeof localStorage !== 'undefined' ? localStorage.getItem('iampos_lite_store_name') : null;
      const initialStoreName = (registeredName && registeredName !== 'ร้านค้าของฉัน' && registeredName !== 'IAM POS Cafe (Lite)') 
        ? registeredName 
        : `ร้านค้า (${cleanInput.slice(-5)})`;

      store = {
        storeId: newStoreId,
        storeSlug: newStoreId.toLowerCase(),
        storeName: initialStoreName,
        ownerKey: cleanInput,
        adminUser: 'admin',
        adminPass: password || 'admin1234',
        adminEmail: 'owner@iampos.com',
        edition: 'lite',
        isDemoStore: false,
        expiry: now.toISOString(),
        maxDevices: 5,
        themeColor: '#059669',
        authorizedDevices: [
          { id: currentDevId, name: deviceName, addedAt: new Date().toISOString(), status: 'approved', branchId: 'br-01' }
        ],
        staffMembers: [
          { id: 'st-01', name: 'แคชเชียร์ 1', username: 'cashier', password: '1234', role: 'cashier', branchId: 'br-01' }
        ],
        branches: [
          {
            id: 'br-01',
            code: 'BR-01',
            name: 'สาขาหลัก',
            address: 'ที่ตั้งสาขาหลัก',
            phone: '081-234-5678',
            openingHours: '08:00 - 20:00 น.',
            isUnlocked: true,
            branchKey: `${cleanInput.slice(0, 10)}-BR01`
          }
        ]
      };

      db.push(store);
      saveResaleDatabase(db);
    }
  }

  if (!store) {
    return { valid: false, error: 'ไม่พบร้านค้า: รหัส Store License Key หรือ Username/Password ไม่ถูกต้อง' };
  }

  if (store.isDemoStore && cleanInput !== DEMO_LITE_STORE_KEY.toUpperCase()) {
    return { valid: false, error: 'Key นี้ไม่สามารถใช้เปิดร้าน Demo ได้' };
  }

  if (new Date(store.expiry).getTime() < Date.now()) {
    return { valid: false, error: `ลิขสิทธิ์ของร้านนี้หมดอายุแล้วเมื่อ ${new Date(store.expiry).toLocaleDateString('th-TH')}` };
  }

  let deviceRecord = store.authorizedDevices?.find((d) => d.id === currentDevId);

  if (!deviceRecord) {
    if ((store.authorizedDevices?.length || 0) >= (store.maxDevices || 5)) {
      return {
        valid: false,
        deviceExceeded: true,
        deviceId: currentDevId,
        error: `จำนวนอุปกรณ์เกินโควต้าที่อนุญาต (${store.authorizedDevices.length}/${store.maxDevices} เครื่อง) กรุณาส่ง Device ID ให้เจ้าของระบบเพื่ออนุมัติเพิ่ม`
      };
    }

    deviceRecord = {
      id: currentDevId,
      name: deviceName,
      addedAt: new Date().toISOString(),
      status: 'approved',
      branchId: store.branches?.[0]?.id || 'br-01'
    };
    if (!store.authorizedDevices) store.authorizedDevices = [];
    store.authorizedDevices.push(deviceRecord);
    saveResaleDatabase(db);
  }

  if (deviceRecord.status !== 'approved') {
    return {
      valid: false,
      devicePending: true,
      deviceId: currentDevId,
      error: 'อุปกรณ์นี้ยังไม่ได้รับอนุมัติจากเจ้าของลิขสิทธิ์ กรุณากดส่ง Device ID ให้ผู้จำหน่าย'
    };
  }

  const activation = {
    isActivated: true,
    storeId: store.storeId,
    storeSlug: store.storeSlug || 'store',
    storeKey: store.ownerKey,
    storeName: store.storeName,
    gasUrl: store.gasUrl || '',
    spreadsheetId: store.spreadsheetId || '',
    driveImageFolderId: store.driveImageFolderId || '',
    driveReceiptFolderId: store.driveReceiptFolderId || '',
    isDemoStore: !!store.isDemoStore,
    deviceId: currentDevId,
    activatedAt: new Date().toISOString()
  };
  saveStoreActivation(activation);

  try {
    if (typeof localStorage !== 'undefined') {
      if (store.spreadsheetId) localStorage.setItem('iampos_lite_spreadsheet_id', store.spreadsheetId.trim());
      if (store.gasUrl) localStorage.setItem('iampos_lite_gas_url', store.gasUrl.trim());
      if (store.driveImageFolderId) localStorage.setItem('iampos_lite_drive_image_folder_id', store.driveImageFolderId.trim());
      if (store.driveReceiptFolderId) localStorage.setItem('iampos_lite_drive_receipt_folder_id', store.driveReceiptFolderId.trim());
      if (store.storeName) localStorage.setItem('iampos_lite_store_name', store.storeName.trim());
      if (store.ownerKey) localStorage.setItem('iampos_lite_store_key', store.ownerKey.trim());
    }
  } catch (e) {}

  return { valid: true, store, activation, isDemoStore: !!store.isDemoStore };
}

export function silentCheckStoreLicense() {
  const activation = getStoreActivation();
  if (!activation || !activation.isActivated) return { status: 'unactivated' };

  const db = getResaleDatabase();
  const store = db.find((s) => s.ownerKey.toUpperCase() === activation.storeKey.toUpperCase());
  if (!store) return { status: 'revoked' };

  if (new Date(store.expiry).getTime() < Date.now()) {
    return { status: 'expired' };
  }

  const dev = store.authorizedDevices?.find((d) => d.id === activation.deviceId);
  if (!dev || dev.status !== 'approved') {
    return { status: 'device_unauthorized' };
  }

  return { status: 'ok', store };
}

export function updateStoreAdminCredentials(storeId, adminUser, adminPass) {
  const db = getResaleDatabase();
  const updated = db.map((s) => (s.storeId === storeId ? { ...s, adminUser, adminPass } : s));
  saveResaleDatabase(updated);
  return updated;
}

export function addStoreStaff(storeId, staffMember) {
  const db = getResaleDatabase();
  const updated = db.map((s) => {
    if (s.storeId === storeId) {
      const staffList = s.staffMembers || [];
      return { ...s, staffMembers: [...staffList, staffMember] };
    }
    return s;
  });
  saveResaleDatabase(updated);
  return updated;
}

export function updateStoreStaff(storeId, staffId, updatedData) {
  const db = getResaleDatabase();
  const updated = db.map((s) => {
    if (s.storeId === storeId) {
      const staffList = (s.staffMembers || []).map((st) => (st.id === staffId ? { ...st, ...updatedData } : st));
      return { ...s, staffMembers: staffList };
    }
    return s;
  });
  saveResaleDatabase(updated);
  return updated;
}

export function deleteStoreStaff(storeId, staffId) {
  const db = getResaleDatabase();
  const updated = db.map((s) => {
    if (s.storeId === storeId) {
      const staffList = (s.staffMembers || []).filter((st) => st.id !== staffId);
      return { ...s, staffMembers: staffList };
    }
    return s;
  });
  saveResaleDatabase(updated);
  return updated;
}

export async function getStoreBySlugOrKeyAsync(slugOrKey) {
  if (!slugOrKey) return null;
  const clean = String(slugOrKey).trim().toUpperCase();
  const rawClean = String(slugOrKey).trim().toLowerCase();

  const db = getResaleDatabase();
  const localFound = db.find(
    (s) =>
      s.ownerKey?.toUpperCase() === clean ||
      s.storeId?.toUpperCase() === clean ||
      s.storeSlug?.toLowerCase() === rawClean
  );
  if (localFound) return localFound;

  try {
    if (typeof fetchStoresFromMaster === 'function') {
      const remoteStores = await fetchStoresFromMaster(slugOrKey);
      if (Array.isArray(remoteStores) && remoteStores.length > 0) {
        saveResaleDatabase(remoteStores);
        const remoteFound = remoteStores.find(
          (s) =>
            s.ownerKey?.toUpperCase() === clean ||
            s.storeId?.toUpperCase() === clean ||
            s.storeSlug?.toLowerCase() === rawClean
        );
        if (remoteFound) return remoteFound;
      }
    }
  } catch (err) {
    console.warn('[Resale DB] Querying Master DB failed:', err.message);
  }

  return null;
}

export { generateWindowsCdKey };