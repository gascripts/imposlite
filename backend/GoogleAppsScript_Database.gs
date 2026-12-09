/**
 * ============================================================================
 * IAM POS LITE - GOOGLE APPS SCRIPT DATABASE & DRIVE ENGINE
 * ============================================================================
 * ระบบฐานข้อมูล, API Webhook และระบบจัดเก็บไฟล์ Google Drive สำหรับ IAM POS Lite
 * รองรับการทำงานออนไลน์และออฟไลน์ (Offline-First Sync)
 * 
 * คุณสมบัติเด่น:
 * 1. ระบบแยกตารางขายรายเดือนอัตโนมัติ (Sales_YYYY_MM) เมื่อขึ้นเดือนใหม่หรือปีใหม่
 * 2. ตารางสรุปภาพรวมรายเดือนและรายปี (Monthly_Summary)
 * 3. ตารางเมนูเครื่องดื่ม (Menu) ซิงค์กับหน้าขาย รองรับ เพิ่ม/แก้ไข/ลบ (CRUD)
 * 4. ระบบอัปโหลดรูปภาพสินค้าและบันทึกใบเสร็จเข้า Google Drive ตาม Folder ID
 * 5. ตารางสะสมแต้มสมาชิกผ่านเบอร์โทรศัพท์ (Customers)
 * 6. รองรับ Multi-Store Isolation (แยกฐานข้อมูลระหว่างร้าน ไม่ปะปนกัน)
 * 7. ระบบซิงค์ข้อมูลย้อนหลังแบบชุด (Batch Offline Sync) เมื่อเน็ตกลับมา
 * ============================================================================
 * การจัดการฐานข้อมูลสำหรับหลายร้าน (Multi-Store Separation):
 * [แบบที่ 1 - แนะนำ]: ร้านละ 1 ไฟล์ Google Sheets
 *   - แยกข้อมูลเด็ดขาด 100% เจ้าของร้านแต่ละคนเป็นเจ้าของไฟล์ของตนเอง
 *   - ผูกกับ Store License Key ใน https://licensapp.web.app/
 * [แบบที่ 2 - รวมศูนย์]: สคริปต์กลาง 1 ตัว แยกชีตตาม spreadsheetId
 *   - เพียงส่งพารามิเตอร์ `spreadsheetId` มาใน Request สคริปต์จะบันทึกลงชีตของร้านนั้นๆ
 * ============================================================================
 */

// โครงสร้างชื่อชีตมาตรฐาน
const SHEET_NAMES = {
  SUMMARY: 'Monthly_Summary',
  MENU: 'Menu',
  CUSTOMERS: 'Customers'
};

/**
 * Helper: ดึง Spreadsheet ที่ต้องการทำงานด้วย
 * รองรับทั้ง Active Spreadsheet ปัจจุบัน หรือระบุ spreadsheetId สำหรับระบบหลายร้าน
 */
function getTargetSpreadsheet(params) {
  if (params && params.spreadsheetId) {
    try {
      return SpreadsheetApp.openById(params.spreadsheetId);
    } catch (err) {
      console.warn('Cannot open spreadsheet by ID, falling back to active:', err);
    }
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * 1. GET Request Handler
 */
function doGet(e) {
  try {
    const params = e ? e.parameter : {};
    const rawAction = (params.action || 'ping').toString().trim();
    const action = rawAction.toLowerCase();
    const ss = getTargetSpreadsheet(params);

    // 1.1 Ping Connection Test
    if (action === 'ping') {
      return createJsonResponse({
        status: 'success',
        message: 'IAM POS Lite Google Apps Script Database is Online & Ready!',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId(),
        timestamp: new Date().toISOString()
      });
    }

    // 1.2 Get Menu Items
    if (action === 'getmenu' || action === 'menu') {
      const menuSheet = ss.getSheetByName(SHEET_NAMES.MENU) || createMenuSheet(ss);
      const data = menuSheet.getDataRange().getValues();
      const items = [];
      if (data.length > 1) {
        for (let i = 1; i < data.length; i++) {
          const row = data[i];
          if (row[0]) {
            items.push({
              id: String(row[0]),
              name: String(row[1]),
              nameEn: String(row[2] || ''),
              category: String(row[3] || 'milktea'),
              price: Number(row[4] || 0),
              priceL: Number(row[5] || Number(row[4] || 0) + 10),
              imageUrl: String(row[6] || ''),
              badge: String(row[7] || ''),
              isActive: row[8] !== false && row[8] !== 'FALSE' && String(row[8]).toLowerCase() !== 'false',
              allowSizes: row[9] === undefined || row[9] === '' || (row[9] !== false && row[9] !== 'FALSE' && String(row[9]).toLowerCase() !== 'false'),
              allowSweetness: row[10] === undefined || row[10] === '' || (row[10] !== false && row[10] !== 'FALSE' && String(row[10]).toLowerCase() !== 'false'),
              allowIce: row[11] === undefined || row[11] === '' || (row[11] !== false && row[11] !== 'FALSE' && String(row[11]).toLowerCase() !== 'false'),
              allowToppings: row[12] === undefined || row[12] === '' || (row[12] !== false && row[12] !== 'FALSE' && String(row[12]).toLowerCase() !== 'false'),
              priceS: Number(row[13] || Math.max(0, Number(row[4] || 0) - 5))
            });
          }
        }
      }
      return createJsonResponse({ status: 'success', menu: items });
    }

    // 1.3 Get Customer Stamps by Phone
    if (action === 'getstamps' || action === 'stamps' || action === 'getcustomer') {
      const phone = (params.phone || '').trim();
      const customer = getCustomerByPhone(ss, phone);
      return createJsonResponse({ status: 'success', customer: customer });
    }

    // 1.4 Get All Customers List (For Owner Portal)
    if (action === 'getallcustomers' || action === 'customers') {
      const sheet = ss.getSheetByName(SHEET_NAMES.CUSTOMERS) || createCustomerSheet(ss);
      const data = sheet.getDataRange().getValues();
      const customers = [];
      for (let i = 1; i < data.length; i++) {
        if (data[i][0]) {
          customers.push({
            phone: String(data[i][0]),
            totalCups: Number(data[i][1] || 0),
            stamps: Number(data[i][2] || 0),
            freeCupsEarned: Number(data[i][3] || 0),
            lastVisit: String(data[i][4] || '-')
          });
        }
      }
      return createJsonResponse({ status: 'success', customers: customers });
    }

    // 1.5 Get Monthly Sales Summary
    if (action === 'getsummary' || action === 'summary') {
      const summarySheet = ss.getSheetByName(SHEET_NAMES.SUMMARY) || createSummarySheet(ss);
      const data = summarySheet.getDataRange().getValues();
      const summaries = [];
      for (let i = 1; i < data.length; i++) {
        if (data[i][0]) {
          summaries.push({
            monthKey: String(data[i][0]),
            totalOrders: Number(data[i][1] || 0),
            totalCups: Number(data[i][2] || 0),
            totalSales: Number(data[i][3] || 0),
            lastUpdated: String(data[i][4] || '')
          });
        }
      }
      return createJsonResponse({ status: 'success', summaries: summaries });
    }

    // 1.6 Get Orders List for a Specific Month (For Owner Order History)
    if (action === 'getorders' || action === 'orders') {
      const now = new Date();
      const defaultMonthKey = `${now.getFullYear()}_${String(now.getMonth() + 1).padStart(2, '0')}`;
      const monthKey = params.monthKey || defaultMonthKey;
      const sheetName = `Sales_${monthKey}`;
      const sheet = ss.getSheetByName(sheetName);
      if (!sheet) {
        return createJsonResponse({ status: 'success', orders: [], sheet: sheetName });
      }

      const data = sheet.getDataRange().getValues();
      const orders = [];
      for (let i = 1; i < data.length; i++) {
        const row = data[i];
        if (row[1]) {
          orders.push({
            timestamp: String(row[0]),
            orderNo: String(row[1]),
            storeKey: String(row[2]),
            itemsSummary: String(row[3]),
            totalCups: Number(row[4] || 0),
            subtotal: Number(row[5] || 0),
            discount: Number(row[6] || 0),
            netTotal: Number(row[7] || 0),
            paymentMethod: String(row[8]),
            customerPhone: String(row[9]),
            deviceId: String(row[10]),
            note: String(row[11] || ''),
            receiptDriveUrl: String(row[12] || '')
          });
        }
      }
      return createJsonResponse({ status: 'success', orders: orders, sheet: sheetName });
    }

    // 1.7 Check Google Drive Folder access
    if (action === 'checkdrivefolder' || action === 'verifyfolder') {
      const folderId = (params.folderId || '').trim();
      const checkRes = verifyDriveFolder(folderId);
      return createJsonResponse(checkRes);
    }

    return createJsonResponse({ status: 'error', message: 'Unknown action: ' + action });
  } catch (error) {
    return createJsonResponse({ status: 'error', error: error.toString() });
  }
}

/**
 * 2. POST Request Handler
 */
function doPost(e) {
  try {
    let payload = {};
    if (e && e.postData && e.postData.contents) {
      payload = JSON.parse(e.postData.contents);
    } else if (e && e.parameter) {
      payload = e.parameter;
    }

    const rawAction = (payload.action || 'saveOrder').toString().trim();
    const action = rawAction.toLowerCase();
    const ss = getTargetSpreadsheet(payload);

    // 2.1 บันทึกรายการขาย 1 ออเดอร์ (Save Single Order)
    if (action === 'saveorder') {
      const order = payload.order || payload;
      const receiptFolderId = payload.receiptFolderId || '';
      const result = recordSingleOrder(ss, order, receiptFolderId);
      return createJsonResponse(result);
    }

    // 2.2 ซิงค์รายการขายย้อนหลังแบบชุดเมื่อเน็ตกลับมา (Batch Offline Sync)
    if (action === 'syncbatchorders' || action === 'syncbatch') {
      const orders = payload.orders || [];
      const syncedCount = [];
      const errors = [];

      for (let i = 0; i < orders.length; i++) {
        try {
          const res = recordSingleOrder(ss, orders[i]);
          if (res.status === 'success') {
            syncedCount.push(orders[i].orderNo);
          } else {
            errors.push({ orderNo: orders[i].orderNo, error: res.message });
          }
        } catch (err) {
          errors.push({ orderNo: orders[i].orderNo, error: err.toString() });
        }
      }

      return createJsonResponse({
        status: 'success',
        message: 'Batch sync complete',
        syncedCount: syncedCount.length,
        syncedOrderNos: syncedCount,
        errors: errors
      });
    }

    // 2.3 บันทึก/แก้ไข รายการเมนูเดี่ยว (Save Single Menu Item)
    if (action === 'savemenuitem' || action === 'editmenuitem' || action === 'addmenuitem') {
      const item = payload.item || {};
      const result = saveOrUpdateMenuItem(ss, item);
      return createJsonResponse(result);
    }

    // 2.4 ลบรายการเมนู (Delete Menu Item)
    if (action === 'deletemenuitem' || action === 'removemenuitem') {
      const itemId = payload.itemId || '';
      const result = removeMenuItem(ss, itemId);
      return createJsonResponse(result);
    }

    // 2.5 บันทึกทั้งเมนู (Batch Save Menu Catalog)
    if (action === 'savemenu' || action === 'updatemenu') {
      const menuItems = payload.menu || [];
      const result = updateMenuSheet(ss, menuItems);
      return createJsonResponse(result);
    }

    // 2.6 อัปโหลดรูปภาพสินค้าไปยัง Google Drive (รองรับทุกการสะกด uploadimagetodrive, uploadimgagetodrive, uploadimage)
    if (
      action === 'uploadimagetodrive' ||
      action === 'uploadimgagetodrive' ||
      action === 'uploadimage' ||
      action === 'uploadfile'
    ) {
      const folderId = (payload.folderId || '').trim();
      const base64Data = payload.base64Data || '';
      const fileName = payload.fileName || `drink_${Date.now()}.jpg`;
      const mimeType = payload.mimeType || 'image/jpeg';

      const uploadResult = saveFileToGoogleDrive(folderId, base64Data, fileName, mimeType);
      return createJsonResponse(uploadResult);
    }

    // 2.7 บันทึกใบเสร็จไปยัง Google Drive
    if (action === 'uploadreceipttodrive' || action === 'uploadreceipt') {
      const folderId = (payload.folderId || '').trim();
      const receiptContent = payload.receiptContent || '';
      const orderNo = payload.orderNo || `LITE-${Date.now()}`;

      const uploadResult = saveReceiptFileToGoogleDrive(folderId, receiptContent, orderNo);
      return createJsonResponse(uploadResult);
    }

    // 2.8 บันทึกสะสมแต้มลูกค้า (Update Customer Stamps)
    if (action === 'addcustomerstamp' || action === 'addstamp') {
      const phone = (payload.phone || '').trim();
      const cups = Number(payload.cups || 1);
      const result = addStampsToCustomer(ss, phone, cups);
      return createJsonResponse(result);
    }

    // 2.9 แก้ไขแต้มลูกค้าด้วยตนเอง (Manual Update Customer Stamps by Owner)
    if (action === 'updatecustomerstampsmanual' || action === 'setstamp') {
      const phone = (payload.phone || '').trim();
      const stamps = Number(payload.stamps || 0);
      const freeCups = Number(payload.freeCups || 0);
      const result = setCustomerStampsManual(ss, phone, stamps, freeCups);
      return createJsonResponse(result);
    }

    // 2.10 สั่งรีเซ็ตและสร้างโครงสร้างชีตใหม่ (Initialize Setup)
    if (action === 'setupdatabase' || action === 'initialsetup') {
      initialDatabaseSetup(ss);
      return createJsonResponse({ status: 'success', message: 'Database initialized successfully!' });
    }

    return createJsonResponse({ status: 'error', message: 'Unknown post action: ' + rawAction });
  } catch (error) {
    return createJsonResponse({ status: 'error', error: error.toString() });
  }
}

/**
 * 3. บันทึกรายการขายลงตารางประจำเดือนอัตโนมัติ (Sales_YYYY_MM)
 */
function recordSingleOrder(ss, order, receiptFolderId) {
  if (!order) return { status: 'error', message: 'No order data provided' };

  // คำนวณปีและเดือนจาก Timestamp ของออเดอร์
  const dateObj = order.timestamp ? new Date(order.timestamp) : new Date();
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const monthKey = `${year}_${month}`; // e.g. "2026_11"
  const sheetName = `Sales_${monthKey}`;

  // ดึงหรือสร้างชีตประจำเดือนอัตโนมัติ
  let salesSheet = ss.getSheetByName(sheetName);
  if (!salesSheet) {
    salesSheet = createMonthlySalesSheet(ss, sheetName, year, month);
  }

  // เตรียมข้อความสรุปรายการเครื่องดื่ม
  let itemsSummary = '';
  let totalCups = 0;
  if (Array.isArray(order.items)) {
    itemsSummary = order.items
      .map((item) => {
        const qty = item.quantity || 1;
        totalCups += qty;
        let modStr = '';
        if (item.sweetness !== undefined && item.sweetness !== null) modStr += `หวาน ${item.sweetness}`;
        if (item.ice) modStr += ` ${item.ice}`;
        if (item.size) modStr += ` [${item.size}]`;
        if (item.toppings) modStr += ` +${item.toppings}`;
        return `${item.name || 'เครื่องดื่ม'} (${modStr.trim()}) x${qty}`;
      })
      .join('; ');
  } else if (order.itemsSummary) {
    itemsSummary = order.itemsSummary;
    totalCups = Number(order.totalCups || 1);
  }

  // บันทึกสำเนาใบเสร็จลง Google Drive (ถ้ามีการระบุ receiptFolderId)
  let receiptDriveUrl = order.receiptDriveUrl || '';
  if (receiptFolderId && !receiptDriveUrl) {
    try {
      const receiptRes = saveReceiptFileToGoogleDrive(receiptFolderId, JSON.stringify(order, null, 2), order.orderNo);
      if (receiptRes.status === 'success') {
        receiptDriveUrl = receiptRes.fileUrl;
      }
    } catch (e) {
      console.warn('Auto receipt upload skipped:', e);
    }
  }

  // ฟอร์แมตวันที่ให้อ่านง่ายใน Excel/Sheets
  const dateStr = Utilities.formatDate(dateObj, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');

  // เพิ่มแถวรายการขาย
  salesSheet.appendRow([
    dateStr,
    order.orderNo || `LITE-${Date.now().toString().slice(-6)}`,
    order.storeKey || 'LITE-STORE',
    itemsSummary,
    totalCups,
    Number(order.subtotal || order.totalAmount || 0),
    Number(order.discount || 0),
    Number(order.netTotal || order.totalAmount || 0),
    order.paymentMethod || 'PromptPay',
    order.customerPhone || '-',
    order.deviceId || 'DEV-MOBILE-01',
    order.note || '',
    receiptDriveUrl || ''
  ]);

  // อัปเดตตารางสรุปยอดขายรายเดือน (Monthly_Summary)
  updateMonthlySummary(ss, monthKey, 1, totalCups, Number(order.netTotal || order.totalAmount || 0));

  // หากมีเบอร์โทรลูกค้า ให้สะสมแต้มให้อัตโนมัติ
  if (order.customerPhone && order.customerPhone.trim() && order.customerPhone !== '-') {
    addStampsToCustomer(ss, order.customerPhone.trim(), totalCups);
  }

  return {
    status: 'success',
    sheet: sheetName,
    orderNo: order.orderNo,
    totalAmount: order.netTotal || order.totalAmount,
    receiptDriveUrl: receiptDriveUrl,
    timestamp: dateStr
  };
}

/**
 * 4. ฟังก์ชันสร้างตารางขายรายเดือนใหม่ (Create Monthly Sales Sheet)
 */
function createMonthlySalesSheet(ss, sheetName, year, month) {
  const sheet = ss.insertSheet(sheetName);

  // ส่วนหัวคอลัมน์มาตรฐาน
  const headers = [
    'วัน-เวลา (Date-Time)',
    'เลขที่บิล (Order No)',
    'รหัสร้าน (Store Key)',
    'รายการสินค้า & ระดับความหวาน (Items Detail)',
    'จำนวนแก้ว (Cups)',
    'ยอดรวม (Subtotal)',
    'ส่วนลด (Discount)',
    'ยอดสุทธิ (Net Total)',
    'วิธีชำระ (Payment)',
    'เบอร์โทรสะสมแต้ม (Phone)',
    'รหัสเครื่อง (Device ID)',
    'หมายเหตุ (Notes)',
    'ลิงก์ใบเสร็จ Drive (Receipt URL)'
  ];

  sheet.appendRow(headers);

  // จัดสไตล์ส่วนหัวตารางให้สวยงาม อ่านง่าย
  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setBackground('#0F172A'); // Slate 900
  headerRange.setFontColor('#F8FAFC'); // White text
  headerRange.setFontWeight('bold');
  headerRange.setFontSize(10);
  headerRange.setHorizontalAlignment('center');
  sheet.setRowHeight(1, 35);
  sheet.setFrozenRows(1);

  // ตั้งค่ารูปแบบตัวเลขของคอลัมน์เงิน
  sheet.getRange('E:E').setNumberFormat('#,##0');
  sheet.getRange('F:H').setNumberFormat('#,##0.00 ฿');

  // ปรับความกว้างคอลัมน์อัตโนมัติ
  sheet.setColumnWidth(1, 150); // วันเวลา
  sheet.setColumnWidth(2, 120); // บิล
  sheet.setColumnWidth(3, 160); // Store Key
  sheet.setColumnWidth(4, 320); // รายการเครื่องดื่ม
  sheet.setColumnWidth(5, 90);  // จำนวนแก้ว
  sheet.setColumnWidth(6, 110); // รวม
  sheet.setColumnWidth(7, 90);  // ส่วนลด
  sheet.setColumnWidth(8, 120); // สุทธิ
  sheet.setColumnWidth(9, 100); // ช่องทางชำระ
  sheet.setColumnWidth(10, 130); // เบอร์โทร
  sheet.setColumnWidth(13, 220); // ลิงก์ Drive

  return sheet;
}

/**
 * 5. อัปเดตตารางสรุปยอดขายรายเดือน (Update Monthly Summary)
 */
function updateMonthlySummary(ss, monthKey, addOrders, addCups, addSales) {
  let summarySheet = ss.getSheetByName(SHEET_NAMES.SUMMARY);
  if (!summarySheet) {
    summarySheet = createSummarySheet(ss);
  }

  const data = summarySheet.getDataRange().getValues();
  let foundRow = -1;

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(monthKey)) {
      foundRow = i + 1;
      break;
    }
  }

  const nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');

  if (foundRow > 0) {
    const curOrders = Number(data[foundRow - 1][1] || 0) + addOrders;
    const curCups = Number(data[foundRow - 1][2] || 0) + addCups;
    const curSales = Number(data[foundRow - 1][3] || 0) + addSales;

    summarySheet.getRange(foundRow, 2).setValue(curOrders);
    summarySheet.getRange(foundRow, 3).setValue(curCups);
    summarySheet.getRange(foundRow, 4).setValue(curSales);
    summarySheet.getRange(foundRow, 5).setValue(nowStr);
  } else {
    summarySheet.appendRow([monthKey, addOrders, addCups, addSales, nowStr]);
  }
}

/**
 * 6. สร้างชีตสรุปภาพรวมรายเดือน (Create Summary Sheet)
 */
function createSummarySheet(ss) {
  const sheet = ss.insertSheet(SHEET_NAMES.SUMMARY, 0);
  const headers = [
    'เดือน/ปี (Month Key)',
    'จำนวนออเดอร์ (Total Orders)',
    'จำนวนแก้วรวม (Total Cups)',
    'ยอดขายสุทธิ (Gross Sales ฿)',
    'อัปเดตล่าสุด (Last Synced)'
  ];
  sheet.appendRow(headers);

  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setBackground('#F59E0B'); // Amber Gold
  headerRange.setFontColor('#0B0D13');
  headerRange.setFontWeight('bold');
  headerRange.setFontSize(10);
  sheet.setRowHeight(1, 35);
  sheet.setFrozenRows(1);

  sheet.getRange('B:C').setNumberFormat('#,##0');
  sheet.getRange('D:D').setNumberFormat('#,##0.00 ฿');

  sheet.setColumnWidth(1, 130);
  sheet.setColumnWidth(2, 140);
  sheet.setColumnWidth(3, 140);
  sheet.setColumnWidth(4, 160);
  sheet.setColumnWidth(5, 160);

  return sheet;
}

/**
 * 7. จัดการสะสมแต้มลูกค้า (Customer Loyalty Stamps)
 */
function getCustomerByPhone(ss, phone) {
  if (!phone) return null;
  const sheet = ss.getSheetByName(SHEET_NAMES.CUSTOMERS) || createCustomerSheet(ss);
  const data = sheet.getDataRange().getValues();
  const cleanPhone = String(phone).replace(/[^0-9]/g, '');

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).replace(/[^0-9]/g, '') === cleanPhone) {
      return {
        phone: String(data[i][0]),
        totalCups: Number(data[i][1] || 0),
        currentStamps: Number(data[i][2] || 0),
        freeCupsEarned: Number(data[i][3] || 0),
        lastVisit: String(data[i][4] || '-')
      };
    }
  }

  return {
    phone: phone,
    totalCups: 0,
    currentStamps: 0,
    freeCupsEarned: 0,
    lastVisit: '-'
  };
}

function addStampsToCustomer(ss, phone, addedCups) {
  const sheet = ss.getSheetByName(SHEET_NAMES.CUSTOMERS) || createCustomerSheet(ss);
  const data = sheet.getDataRange().getValues();
  const cleanPhone = String(phone).replace(/[^0-9]/g, '');
  let foundRow = -1;

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).replace(/[^0-9]/g, '') === cleanPhone) {
      foundRow = i + 1;
      break;
    }
  }

  const nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');

  if (foundRow > 0) {
    const curTotalCups = Number(data[foundRow - 1][1] || 0) + addedCups;
    let curStamps = Number(data[foundRow - 1][2] || 0) + addedCups;
    let freeCups = Number(data[foundRow - 1][3] || 0);

    // กฎ: สะสมครบ 10 ดวง ได้ฟรี 1 แก้ว
    while (curStamps >= 10) {
      freeCups += 1;
      curStamps -= 10;
    }

    sheet.getRange(foundRow, 2).setValue(curTotalCups);
    sheet.getRange(foundRow, 3).setValue(curStamps);
    sheet.getRange(foundRow, 4).setValue(freeCups);
    sheet.getRange(foundRow, 5).setValue(nowStr);

    return {
      status: 'success',
      phone: phone,
      totalCups: curTotalCups,
      currentStamps: curStamps,
      freeCupsEarned: freeCups
    };
  } else {
    let curStamps = addedCups;
    let freeCups = 0;
    while (curStamps >= 10) {
      freeCups += 1;
      curStamps -= 10;
    }

    sheet.appendRow([phone, addedCups, curStamps, freeCups, nowStr]);
    return {
      status: 'success',
      phone: phone,
      totalCups: addedCups,
      currentStamps: curStamps,
      freeCupsEarned: freeCups
    };
  }
}

function setCustomerStampsManual(ss, phone, stamps, freeCups) {
  const sheet = ss.getSheetByName(SHEET_NAMES.CUSTOMERS) || createCustomerSheet(ss);
  const data = sheet.getDataRange().getValues();
  const cleanPhone = String(phone).replace(/[^0-9]/g, '');
  let foundRow = -1;

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).replace(/[^0-9]/g, '') === cleanPhone) {
      foundRow = i + 1;
      break;
    }
  }

  const nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');

  if (foundRow > 0) {
    sheet.getRange(foundRow, 3).setValue(stamps);
    sheet.getRange(foundRow, 4).setValue(freeCups);
    sheet.getRange(foundRow, 5).setValue(nowStr);
  } else {
    sheet.appendRow([phone, stamps, stamps, freeCups, nowStr]);
  }

  return { status: 'success', phone: phone, stamps: stamps, freeCups: freeCups };
}

function createCustomerSheet(ss) {
  const sheet = ss.insertSheet(SHEET_NAMES.CUSTOMERS);
  const headers = [
    'เบอร์โทรลูกค้า (Phone Number)',
    'สะสมแก้วรวมทั้งหมด (Total Cups)',
    'แต้มปัจจุบัน (Current Stamps: 0-9)',
    'สิทธิ์แก้วฟรีที่ได้ (Free Drinks Earned)',
    'วันที่มาใช้บริการล่าสุด (Last Visit)'
  ];
  sheet.appendRow(headers);

  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setBackground('#8B5CF6'); // Purple
  headerRange.setFontColor('#FFFFFF');
  headerRange.setFontWeight('bold');
  sheet.setRowHeight(1, 35);
  sheet.setFrozenRows(1);

  sheet.setColumnWidth(1, 160);
  sheet.setColumnWidth(2, 150);
  sheet.setColumnWidth(3, 150);
  sheet.setColumnWidth(4, 160);
  sheet.setColumnWidth(5, 160);

  return sheet;
}

/**
 * 8. เมนูเครื่องดื่ม และระบบ CRUD (Menu Catalog CRUD)
 */
function createMenuSheet(ss) {
  const sheet = ss.insertSheet(SHEET_NAMES.MENU);
  const headers = [
    'รหัสสินค้า (Item ID)',
    'ชื่อเมนู (Thai Name)',
    'ชื่อภาษาอังกฤษ (English Name)',
    'หมวดหมู่ (Category)',
    'ราคาแก้ว M (Price M)',
    'ราคาแก้ว L (Price L)',
    'รูปภาพ (Image URL)',
    'ป้ายโปรโมชั่น (Badge)',
    'สถานะเปิดขาย (Is Active)'
  ];
  sheet.appendRow(headers);

  const defaultItems = [
    ['mt-01', 'ชานมไต้หวันบราวน์ชูการ์', 'Taiwan Brown Sugar Milk Tea', 'milktea', 45, 55, 'https://images.unsplash.com/photo-1558857563-b37cf5a8e0f9?w=400', 'ขายดี 🔥', true],
    ['mt-02', 'ชาไทยพรีเมียม', 'Royal Thai Tea', 'milktea', 40, 50, 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=400', 'ซิกเนเจอร์ 👑', true],
    ['mt-03', 'ชานมเผือกหอม', 'Taro Cream Milk Tea', 'milktea', 45, 55, 'https://images.unsplash.com/photo-1579954115545-a95591f28bfc?w=400', '', true],
    ['mt-04', 'มัทฉะลาเต้แท้เกียวโต', 'Kyoto Uji Matcha Latte', 'milktea', 55, 65, 'https://images.unsplash.com/photo-1536256263959-770b48d82b0a?w=400', 'พรีเมียม 🍃', true],
    ['ft-01', 'ชาเสาวรสผลไม้สด', 'Passion Fruit Real Pulp Tea', 'fruittea', 45, 55, 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=400', '', true],
    ['ft-02', 'ชาเขียวมะนาวน้ำผึ้ง', 'Honey Lemon Green Tea', 'fruittea', 40, 50, 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=400', '', true],
    ['cf-01', 'เอสเพรสโซ่เย็นโบราณ', 'Traditional Thai Iced Coffee', 'coffee', 45, 55, 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?w=400', '', true],
    ['cf-02', 'อเมริกาโน่ส้มยูซุ', 'Yuzu Cold Brew Americano', 'coffee', 55, 65, 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=400', 'ฮิตในวัยรุ่น 💜', true],
    ['ck-01', 'โกโก้เข้มข้นดาร์กช็อก', 'Rich Dark Cocoa', 'cocoa', 45, 55, 'https://images.unsplash.com/photo-1542990253-0d0f5be5f0ed?w=400', '', true],
    ['sd-01', 'บลูฮาวายอิตาเลียนโซดา', 'Blue Hawaii Sparkling Soda', 'soda', 35, 45, 'https://images.unsplash.com/photo-1536935338788-846bb9981813?w=400', '', true]
  ];

  for (let i = 0; i < defaultItems.length; i++) {
    sheet.appendRow(defaultItems[i]);
  }

  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setBackground('#0284C7'); // Sky Blue
  headerRange.setFontColor('#FFFFFF');
  headerRange.setFontWeight('bold');
  sheet.setRowHeight(1, 35);
  sheet.setFrozenRows(1);

  sheet.setColumnWidth(1, 90);
  sheet.setColumnWidth(2, 180);
  sheet.setColumnWidth(3, 200);
  sheet.setColumnWidth(4, 110);
  sheet.setColumnWidth(5, 100);
  sheet.setColumnWidth(6, 100);
  sheet.setColumnWidth(7, 240);

  return sheet;
}

/**
 * เพิ่มหรืออัปเดตเมนูเดี่ยว (Add / Edit Menu Item)
 */
function saveOrUpdateMenuItem(ss, item) {
  if (!item || !item.name) return { status: 'error', message: 'Item name is required' };
  const sheet = ss.getSheetByName(SHEET_NAMES.MENU) || createMenuSheet(ss);
  const data = sheet.getDataRange().getValues();
  const itemId = item.id || `m_${Date.now()}`;
  let foundRow = -1;

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(itemId)) {
      foundRow = i + 1;
      break;
    }
  }

  const rowValues = [
    itemId,
    item.name,
    item.nameEn || '',
    item.category || 'milktea',
    Number(item.price || 0),
    Number(item.priceL || item.price || 0),
    item.imageUrl || '',
    item.badge || '',
    item.isActive !== false,
    item.allowSizes !== false,
    item.allowSweetness !== false,
    item.allowIce !== false,
    item.allowToppings !== false,
    Number(item.priceS || Math.max(0, Number(item.price || 0) - 5))
  ];

  if (foundRow > 0) {
    sheet.getRange(foundRow, 1, 1, rowValues.length).setValues([rowValues]);
    return { status: 'success', action: 'updated', item: item };
  } else {
    sheet.appendRow(rowValues);
    return { status: 'success', action: 'inserted', item: { ...item, id: itemId } };
  }
}

/**
 * ลบเมนูสินค้า (Delete Menu Item)
 */
function removeMenuItem(ss, itemId) {
  if (!itemId) return { status: 'error', message: 'Item ID is required' };
  const sheet = ss.getSheetByName(SHEET_NAMES.MENU) || createMenuSheet(ss);
  const data = sheet.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(itemId)) {
      sheet.deleteRow(i + 1);
      return { status: 'success', message: 'Menu item deleted', itemId: itemId };
    }
  }

  return { status: 'error', message: 'Menu item not found' };
}

function updateMenuSheet(ss, menuItems) {
  let sheet = ss.getSheetByName(SHEET_NAMES.MENU) || createMenuSheet(ss);
  sheet.clearContents();

  const headers = [
    'รหัสสินค้า (Item ID)',
    'ชื่อเมนู (Thai Name)',
    'ชื่อภาษาอังกฤษ (English Name)',
    'หมวดหมู่ (Category)',
    'ราคาแก้ว M (Price M)',
    'ราคาแก้ว L (Price L)',
    'รูปภาพ (Image URL)',
    'ป้ายโปรโมชั่น (Badge)',
    'สถานะเปิดขาย (Is Active)'
  ];
  sheet.appendRow(headers);

  for (let i = 0; i < menuItems.length; i++) {
    const item = menuItems[i];
    sheet.appendRow([
      item.id,
      item.name,
      item.nameEn || '',
      item.category || 'milktea',
      Number(item.price || 0),
      Number(item.priceL || item.price || 0),
      item.imageUrl || '',
      item.badge || '',
      item.isActive !== false
    ]);
  }

  return { status: 'success', count: menuItems.length };
}

/**
 * 9. ระบบจัดเก็บไฟล์เข้า Google Drive (Google Drive Storage Engine)
 */

// ตรวจสอบความถูกต้องของ Google Drive Folder ID
function verifyDriveFolder(folderId) {
  if (!folderId) return { status: 'error', message: 'Folder ID is required' };
  try {
    const folder = DriveApp.getFolderById(folderId);
    return {
      status: 'success',
      folderName: folder.getName(),
      folderUrl: folder.getUrl(),
      message: 'เชื่อมต่อ Google Drive Folder สำเร็จ'
    };
  } catch (err) {
    return {
      status: 'error',
      message: 'ไม่พบโฟลเดอร์ หรือสิทธิ์การเข้าถึงไม่เพียงพอ: ' + err.toString()
    };
  }
}

// อัปโหลดรูปภาพไปยัง Google Drive Folder และสร้าง Direct Link
function saveFileToGoogleDrive(folderId, base64Data, fileName, mimeType) {
  if (!folderId) return { status: 'error', message: 'กรุณาระบุ Google Drive Folder ID' };
  if (!base64Data) return { status: 'error', message: 'ไม่มีข้อมูลรูปภาพ' };

  try {
    const folder = DriveApp.getFolderById(folderId);

    // ถอดรหัส Base64 (ตัด data:image/jpeg;base64, ออกหากมี)
    let cleanBase64 = base64Data;
    if (cleanBase64.indexOf(',') > -1) {
      cleanBase64 = cleanBase64.split(',')[1];
    }

    const decoded = Utilities.base64Decode(cleanBase64);
    const blob = Utilities.newBlob(decoded, mimeType, fileName);
    const file = folder.createFile(blob);

    // กำหนดสิทธิ์ให้ทุกคนที่มีลิงก์สามารถดูรูปภาพได้ (Public View)
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    const fileId = file.getId();
    // Direct link สำหรับแสดงผลบน Web App ได้ทันทีโดยไม่ติด Permission Prompt
    const directImageUrl = `https://lh3.googleusercontent.com/d/${fileId}`;

    return {
      status: 'success',
      fileId: fileId,
      fileName: fileName,
      fileUrl: file.getUrl(),
      imageUrl: directImageUrl,
      message: 'อัปโหลดรูปภาพเข้า Google Drive สำเร็จ'
    };
  } catch (err) {
    return {
      status: 'error',
      message: 'ข้อผิดพลาดในการบันทึกเข้า Drive: ' + err.toString()
    };
  }
}

// บันทึกไฟล์ใบเสร็จ (Receipt Log) ไปยัง Google Drive Folder
function saveReceiptFileToGoogleDrive(folderId, receiptContent, orderNo) {
  if (!folderId) return { status: 'error', message: 'กรุณาระบุ Receipt Folder ID' };

  try {
    const folder = DriveApp.getFolderById(folderId);
    const fileName = `Receipt_${orderNo}_${Date.now()}.json`;
    const file = folder.createFile(fileName, receiptContent, MimeType.PLAIN_TEXT);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    return {
      status: 'success',
      fileId: file.getId(),
      fileName: fileName,
      fileUrl: file.getUrl()
    };
  } catch (err) {
    return {
      status: 'error',
      message: 'บันทึกใบเสร็จไม่สำเร็จ: ' + err.toString()
    };
  }
}

/**
 * 10. ฟังก์ชันเริ่มต้นสร้างฐานข้อมูลทั้งหมด (Run Once Setup)
 */
function initialDatabaseSetup(ssInput) {
  const ss = ssInput || SpreadsheetApp.getActiveSpreadsheet();

  // สร้างชีตภาพรวม
  if (!ss.getSheetByName(SHEET_NAMES.SUMMARY)) {
    createSummarySheet(ss);
  }

  // สร้างชีตเมนู
  if (!ss.getSheetByName(SHEET_NAMES.MENU)) {
    createMenuSheet(ss);
  }

  // สร้างชีตสะสมแต้มลูกค้า
  if (!ss.getSheetByName(SHEET_NAMES.CUSTOMERS)) {
    createCustomerSheet(ss);
  }

  // สร้างชีตรายการขายเดือนปัจจุบันตัวอย่าง
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const curMonthSheetName = `Sales_${year}_${month}`;

  if (!ss.getSheetByName(curMonthSheetName)) {
    createMonthlySalesSheet(ss, curMonthSheetName, year, month);
  }

  // ลบชีตตั้งต้น "Sheet1" หรือ "แผ่นงาน1" ถ้ามี
  const defaultSheet = ss.getSheetByName('Sheet1') || ss.getSheetByName('แผ่นงาน1');
  if (defaultSheet && ss.getSheets().length > 1) {
    ss.deleteSheet(defaultSheet);
  }
}

/**
 * Helper แปลงผลลัพธ์เป็น JSON ตอบกลับ Web App
 */
function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(
    ContentService.MimeType.JSON
  );
}
